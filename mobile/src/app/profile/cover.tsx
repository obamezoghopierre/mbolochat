import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'expo-image';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image as RNImage,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CoverEdgeFades } from '@/components/profile-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FeedSurface, ProfileMetrics, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

/**
 * Ajusteur de photo de couverture, façon Facebook : la photo est montrée dans
 * le cadre exact où elle s'affichera sur le profil (largeur d'écran ×
 * `ProfileMetrics.coverHeight`, partie sous la barre du haut incluse), puis
 * glissée/pincée pour choisir le cadrage.
 *
 * À l'enregistrement, la zone visible est recadrée dans l'image source aux
 * dimensions d'affichage réelles (`coverExportScale` pour les écrans denses)
 * et envoyée telle quelle : plus aucun recadrage automatique à l'affichage.
 */
export default function CoverAdjustScreen() {
  const { uri } = useLocalSearchParams<{ uri: string }>();
  const router = useRouter();
  const { token, setUser } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: frameW } = useWindowDimensions();
  const frameH = ProfileMetrics.coverHeight;

  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Dimensions de la photo source : nécessaires au calcul du recadrage.
  useEffect(() => {
    if (!uri) {
      router.back();
      return;
    }
    let cancelled = false;
    RNImage.getSize(
      uri,
      (width, height) => {
        if (!cancelled) {
          setSize({ width, height });
        }
      },
      () => {
        if (!cancelled) {
          router.back();
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [uri, router]);

  // Échelle de base : la photo couvre le cadre au plus juste (comme
  // `contentFit="cover"`), le débordement est rogné par le cadre.
  const baseScale = size ? Math.max(frameW / size.width, frameH / size.height) : 1;
  const baseW = size ? size.width * baseScale : 0;
  const baseH = size ? size.height * baseScale : 0;

  const zoom = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const savedZoom = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onStart(() => {
      savedZoom.value = zoom.value;
    })
    .onUpdate((event) => {
      const next = Math.min(
        ProfileMetrics.coverMaxZoom,
        Math.max(1, savedZoom.value * event.scale),
      );
      zoom.value = next;
      // Le zoom élargit la zone visible autorisée : on recentre les bornes.
      const limitX = Math.max(0, (baseW * next - frameW) / 2);
      const limitY = Math.max(0, (baseH * next - frameH) / 2);
      panX.value = Math.min(limitX, Math.max(-limitX, panX.value));
      panY.value = Math.min(limitY, Math.max(-limitY, panY.value));
    });

  const pan = Gesture.Pan()
    .onStart(() => {
      startX.value = panX.value;
      startY.value = panY.value;
    })
    .onUpdate((event) => {
      const limitX = Math.max(0, (baseW * zoom.value - frameW) / 2);
      const limitY = Math.max(0, (baseH * zoom.value - frameH) / 2);
      panX.value = Math.min(limitX, Math.max(-limitX, startX.value + event.translationX));
      panY.value = Math.min(limitY, Math.max(-limitY, startY.value + event.translationY));
    });

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: panX.value },
      { translateY: panY.value },
      { scale: zoom.value },
    ],
  }));

  const save = async () => {
    if (!token || !uri || !size || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Zone visible du cadre, ramenée aux pixels de la photo source.
      const scaleTotal = baseScale * zoom.value;
      const displayedW = size.width * scaleTotal;
      const displayedH = size.height * scaleTotal;
      const centerX = frameW / 2 + panX.value;
      const centerY = frameH / 2 + panY.value;
      const left = centerX - displayedW / 2;
      const top = centerY - displayedH / 2;

      const cropW = Math.min(size.width, Math.round(frameW / scaleTotal));
      const cropH = Math.min(size.height, Math.round(frameH / scaleTotal));
      const maxX = Math.max(0, size.width - cropW);
      const maxY = Math.max(0, size.height - cropH);
      const cropX = Math.min(maxX, Math.max(0, Math.round(-left / scaleTotal)));
      const cropY = Math.min(maxY, Math.max(0, Math.round(-top / scaleTotal)));

      const context = ImageManipulator.manipulate(uri)
        .crop({ originX: cropX, originY: cropY, width: cropW, height: cropH })
        .resize({ width: Math.round(frameW * ProfileMetrics.coverExportScale) });
      const rendered = await context.renderAsync();
      const saved = await rendered.saveAsync({
        compress: 0.85,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!saved.base64) {
        throw new Error('empty image');
      }
      const updated = await api.uploadCover(token, saved.base64, 'image/jpeg');
      setUser(updated);
      router.back();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : fr.profile.coverAdjustError,
      );
      setSaving(false);
    }
  };

  if (!token) {
    return <Redirect href="/login" />;
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: fr.profile.coverAdjustTitle,
          headerRight: () => (
            <Pressable onPress={() => void save()} disabled={saving || !size} hitSlop={8}>
              {saving ? (
                <ActivityIndicator size="small" color={theme.accentStrong} />
              ) : (
                <ThemedText style={[styles.save, { color: theme.accentStrong }]}>
                  {fr.common.save}
                </ThemedText>
              )}
            </Pressable>
          ),
        }}
      />
      <View style={styles.body}>
        {size && uri ? (
          <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
            <View style={styles.frameWrap}>
              <View
                style={[
                  styles.frame,
                  {
                    width: frameW,
                    height: frameH,
                    borderColor: theme.border,
                  },
                ]}>
                <Animated.View
                  style={[
                    styles.image,
                    {
                      width: baseW,
                      height: baseH,
                      left: (frameW - baseW) / 2,
                      top: (frameH - baseH) / 2,
                    },
                    imageStyle,
                  ]}>
                  <Image
                    source={{ uri }}
                    style={StyleSheet.absoluteFill}
                    contentFit="fill"
                  />
                </Animated.View>
                {/* Le fondu haut/bas du profil, pour un cadrage fidèle. */}
                <CoverEdgeFades color={theme.background} />
              </View>
            </View>
          </GestureDetector>
        ) : (
          <ActivityIndicator color={theme.accentStrong} style={styles.loading} />
        )}

        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          {fr.profile.coverAdjustHint}
        </ThemedText>
        {error ? (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        ) : null}
      </View>
      <View style={{ height: insets.bottom }} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: {
    flex: 1,
    alignItems: 'center',
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  frameWrap: {
    width: '100%',
    alignItems: 'center',
  },
  frame: {
    overflow: 'hidden',
    backgroundColor: FeedSurface.background,
    borderWidth: StyleSheet.hairlineWidth,
  },
  image: {
    position: 'absolute',
  },
  loading: {
    marginTop: Spacing.six,
  },
  hint: {
    textAlign: 'center',
    paddingHorizontal: Spacing.four,
  },
  save: {
    fontWeight: '700',
    fontSize: 16,
  },
});
