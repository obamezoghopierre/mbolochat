import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, Stack, useRouter } from 'expo-router';
import { ImagePlus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontWeight, ProfileMetrics, Radii, Scrim, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { cache } from '@/lib/cache';
import { resolveMediaUrl } from '@/lib/media-url';

/** Grand côté envoyé pour la photo de profil, sous le plafond serveur. */
const AVATAR_MAX_EDGE = 1080;
const JPEG_QUALITY = 0.85;

/** Photo en cours d'envoi : une seule opération média à la fois. */
type PhotoTarget = 'avatar' | 'cover';

/**
 * « Photos du profil » : la couverture et la photo de profil se changent ici,
 * sans passer par la modification du profil. Deux formats différents, un seul
 * écran — la couverture garde son ajusteur dédié (`/profile/cover-edit`),
 * puisqu'elle se recadre dans le cadre exact du profil.
 */
export default function ProfilePhotosScreen() {
  const { token, user, setUser } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<PhotoTarget | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Envoi de la seule photo qui se recadre ici : la photo de profil. */
  const sendAvatar = useCallback(
    async (uri: string) => {
      if (!token || !user) {
        return;
      }
      setBusy('avatar');
      setError(null);
      try {
        const context = ImageManipulator.manipulate(uri, { maxWidth: AVATAR_MAX_EDGE });
        const rendered = await context.renderAsync();
        const reduced = await rendered.saveAsync({
          compress: JPEG_QUALITY,
          format: SaveFormat.JPEG,
          base64: true,
        });
        if (!reduced.base64) {
          throw new Error('Image vide');
        }
        const updated = await api.uploadAvatar(token, reduced.base64, 'image/jpeg');
        setUser(updated);
        // Le cache du profil suit : l'onglet Profil affiche la nouvelle photo
        // sans repasser par l'ancienne au retour.
        cache.patchProfile(updated.id, { avatarUrl: updated.avatarUrl });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : fr.profile.uploadError);
      } finally {
        setBusy(null);
      }
    },
    [setUser, token, user],
  );

  const pickAvatar = useCallback(async () => {
    if (!token || busy) {
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(fr.profile.photoPermission);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    const asset = result.canceled ? null : result.assets?.[0];
    if (asset) {
      await sendAvatar(asset.uri);
    }
  }, [busy, sendAvatar, token]);

  const removeCover = useCallback(async () => {
    if (!token || !user || busy) {
      return;
    }
    setBusy('cover');
    setError(null);
    try {
      const updated = await api.deleteCover(token);
      setUser(updated);
      cache.patchProfile(updated.id, { coverUrl: updated.coverUrl });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.coverRemoveError);
    } finally {
      setBusy(null);
    }
  }, [busy, setUser, token, user]);

  const removeAvatar = useCallback(async () => {
    if (!token || !user || busy) {
      return;
    }
    setBusy('avatar');
    setError(null);
    try {
      const updated = await api.deleteAvatar(token);
      setUser(updated);
      cache.patchProfile(updated.id, { avatarUrl: updated.avatarUrl });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.removePhotoError);
    } finally {
      setBusy(null);
    }
  }, [busy, setUser, token, user]);

  const confirmRemoveCover = useCallback(() => {
    if (busy) {
      return;
    }
    Alert.alert(fr.profile.coverRemoveTitle, fr.profile.coverRemoveBody, [
      { text: fr.common.cancel, style: 'cancel' },
      { text: fr.profile.coverRemove, style: 'destructive', onPress: () => void removeCover() },
    ]);
  }, [busy, removeCover]);

  const confirmRemoveAvatar = useCallback(() => {
    if (busy) {
      return;
    }
    Alert.alert(fr.profile.removePhotoTitle, fr.profile.removePhotoBody, [
      { text: fr.common.cancel, style: 'cancel' },
      { text: fr.profile.removePhoto, style: 'destructive', onPress: () => void removeAvatar() },
    ]);
  }, [busy, removeAvatar]);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const cover = resolveMediaUrl(user.coverUrl);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.profile.photosTitle }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}>
        <ThemedText type="small" themeColor="textSecondary">
          {fr.profile.photosIntro}
        </ThemedText>

        <View style={styles.slot}>
          <ThemedText style={styles.slotLabel}>{fr.profile.coverLabel}</ThemedText>
          {/* Aperçu du bandeau tel qu'il apparaît sur le profil ; il ouvre
              l'ajusteur qui recadre dans ce cadre exact. */}
          <Pressable
            onPress={() => router.push('/profile/cover-edit')}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel={cover ? fr.profile.coverChange : fr.profile.coverAdd}
            accessibilityState={{ disabled: busy !== null, busy: busy === 'cover' }}
            style={({ pressed }) => [
              styles.coverBox,
              { backgroundColor: theme.backgroundSelected, borderColor: theme.border },
              (pressed || busy !== null) && styles.pressed,
            ]}>
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={140}
                recyclingKey={cover}
              />
            ) : null}
            {busy === 'cover' ? (
              <View style={styles.coverBusy}>
                <ActivityIndicator color={theme.accentStrong} />
              </View>
            ) : (
              <View style={[styles.coverBadge, { backgroundColor: theme.backgroundElement }]}>
                <Icon icon={ImagePlus} size={18} color={theme.text} />
              </View>
            )}
          </Pressable>
          <ThemedText type="small" themeColor="textSecondary">
            {fr.profile.coverRatioHint}
          </ThemedText>
          <View style={styles.actions}>
            <Pressable
              onPress={() => router.push('/profile/cover-edit')}
              disabled={busy !== null}
              accessibilityRole="button"
              hitSlop={6}
              style={({ pressed }) => [(pressed || busy !== null) && styles.pressed]}>
              <ThemedText style={[styles.action, { color: theme.accentStrong }]}>
                {cover ? fr.profile.coverChange : fr.profile.coverAdd}
              </ThemedText>
            </Pressable>
            {cover ? (
              <Pressable
                onPress={confirmRemoveCover}
                disabled={busy !== null}
                accessibilityRole="button"
                hitSlop={6}
                style={({ pressed }) => [(pressed || busy !== null) && styles.pressed]}>
                <ThemedText type="small" style={{ color: theme.danger }}>
                  {fr.profile.coverRemove}
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.slot}>
          <ThemedText style={styles.slotLabel}>{fr.profile.avatarLabel}</ThemedText>
          <View style={styles.avatarRow}>
            <Pressable
              onPress={() => void pickAvatar()}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityLabel={user.avatarUrl ? fr.profile.changePhoto : fr.profile.avatarAdd}
              accessibilityState={{ disabled: busy !== null, busy: busy === 'avatar' }}
              style={({ pressed }) => [(pressed || busy !== null) && styles.pressed]}>
              <View>
                <Avatar
                  name={user.displayName}
                  uri={user.avatarUrl}
                  size={ProfileMetrics.avatarSize}
                  gender={user.gender}
                />
                {busy === 'avatar' ? (
                  <View style={[styles.avatarOverlay, { borderRadius: Radii.md }]}>
                    <ActivityIndicator color={theme.onAccent} />
                  </View>
                ) : null}
              </View>
            </Pressable>
            <View style={styles.avatarActions}>
              <Pressable
                onPress={() => void pickAvatar()}
                disabled={busy !== null}
                accessibilityRole="button"
                hitSlop={6}
                style={({ pressed }) => [(pressed || busy !== null) && styles.pressed]}>
                <ThemedText style={[styles.action, { color: theme.accentStrong }]}>
                  {busy === 'avatar'
                    ? fr.profile.uploadingPhoto
                    : user.avatarUrl
                      ? fr.profile.changePhoto
                      : fr.profile.avatarAdd}
                </ThemedText>
              </Pressable>
              {user.avatarUrl ? (
                <Pressable
                  onPress={confirmRemoveAvatar}
                  disabled={busy !== null}
                  accessibilityRole="button"
                  hitSlop={6}
                  style={({ pressed }) => [(pressed || busy !== null) && styles.pressed]}>
                  <ThemedText type="small" style={{ color: theme.danger }}>
                    {fr.profile.removePhoto}
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        {error ? (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.four,
  },
  slot: { gap: Spacing.two },
  slotLabel: { ...Type.sectionTitle },
  coverBox: {
    width: '100%',
    aspectRatio: ProfileMetrics.coverRatio,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverBadge: {
    width: Spacing.five,
    height: Spacing.five,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverBusy: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four },
  action: { ...Type.body, fontWeight: FontWeight.semibold },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  avatarActions: { flex: 1, gap: Spacing.two },
  avatarOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Scrim,
  },
  pressed: { opacity: 0.7 },
});
