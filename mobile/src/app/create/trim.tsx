import { useEventListener } from 'expo';
import { router, Stack } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  EditorMetrics,
  FeedSurface,
  Gutter,
  MediaSurface,
  PressOpacity,
  Spacing,
} from '@/constants/theme';
import { VideoTrimTrack } from '@/features/social/create/video-trim-track';
import {
  clampTrimRange,
  formatTrimTime,
  initialTrimRange,
  isFullTrimRange,
  type VideoTrimRange,
} from '@/features/social/create/video-trim';
import { fr } from '@/i18n/fr';
import {
  peekFreshPendingCreation,
  setPendingCreation,
} from '@/lib/pending-creation';

const TRIM_TIME_UPDATE_INTERVAL_S = 0.1;

/**
 * Découpe d'une vidéo sélectionnée seule dans la galerie, avant l'éditeur.
 *
 * Le résultat est une fenêtre de lecture, jamais un retraitement du fichier :
 * la vidéo part entière vers l'éditeur et la fenêtre la rejoint via
 * pending-creation.
 *
 * À l'ouverture, la fenêtre est :
 * - les trois premières minutes si la vidéo dépasse cette durée ;
 * - toute la vidéo sinon.
 * Si une fenêtre a déjà été choisie (creation.videoTrim), l'écran rouvre
 * sur cette fenêtre et non sur la valeur initiale.
 *
 * Écart connu avec le flux complet d'Instagram : une vidéo filmée par
 * camera.tsx va directement à l'éditeur, car sa durée est mesurée à
 * l'horloge. L'accès à cet écran depuis l'éditeur sera ajouté avec l'outil
 * « Découper » prévu à l'étape 1.1.
 */
export default function CreateTrimScreen() {
  const insets = useSafeAreaInsets();
  // Lu sans consommer le lot ni reprendre lastConsumed : `edit.tsx` consomme
  // ce même lot lors de son propre montage, ce qui reste possible parce que
  // peekFreshPendingCreation ne touche jamais à pending.
  const [creation] = useState(() => peekFreshPendingCreation());
  const asset =
    creation?.assets.length === 1 &&
    creation.assets[0]?.kind === 'video' &&
    (creation.assets[0]?.durationMs ?? 0) > 0
      ? creation.assets[0]
      : null;
  const durationMs = asset?.durationMs ?? 0;

  const [range, setRange] = useState<VideoTrimRange>(() => {
    if (creation?.videoTrim && durationMs > 0) {
      return clampTrimRange(creation.videoTrim, durationMs);
    }
    return initialTrimRange(durationMs);
  });

  const player = useVideoPlayer(asset?.uri ?? null, (instance) => {
    instance.muted = true;
    instance.timeUpdateEventInterval = TRIM_TIME_UPDATE_INTERVAL_S;
    instance.play();
  });

  // Boucle sur la seule fenêtre choisie : la relecture montre exactement ce
  // qui sera publié, pas la vidéo entière.
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (currentTime * 1000 >= range.endMs) {
      // eslint-disable-next-line react-hooks/immutability
      player.currentTime = range.startMs / 1000;
    }
  });

  // Pendant le glissement d'une poignée, l'image suit le doigt : la lecture
  // reprend seule au relâchement (`onChange`).
  const scrub = useCallback(
    (atMs: number) => {
      player.pause();
      // eslint-disable-next-line react-hooks/immutability
      player.currentTime = atMs / 1000;
    },
    [player],
  );
  const onChange = useCallback(
    (next: VideoTrimRange) => {
      setRange(next);
      // eslint-disable-next-line react-hooks/immutability
      player.currentTime = next.startMs / 1000;
      player.play();
    },
    [player],
  );

  const finish = useCallback(() => {
    if (creation) {
      setPendingCreation({
        ...creation,
        // Explicite dans les deux cas : un retour à la vidéo entière doit
        // effacer un `videoTrim` déjà posé par un aller-retour précédent,
        // pas seulement omettre de le réécrire.
        videoTrim: isFullTrimRange(range, durationMs) ? undefined : range,
      });
    }
    router.push('/create/edit');
  }, [creation, durationMs, range]);

  // Écran atteint hors de son cas d'usage (navigation directe, lot invalide) :
  // on repart sur l'éditeur avec ce qu'il y a. Hors du rendu, dans un effet :
  // appeler `router.replace` pendant le rendu peut déclencher l'appel deux
  // fois en Strict Mode.
  useEffect(() => {
    if (!asset) {
      router.replace('/create/edit');
    }
  }, [asset]);

  if (!asset) {
    return null;
  }

  return (
    <View style={[styles.screen, { backgroundColor: FeedSurface.background }]}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />
      <View style={[styles.topBar, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={Spacing.two}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editBack}
          style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
          <Icon icon={ArrowLeft} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
        </Pressable>
        <ThemedText
          type="smallBold"
          style={styles.topTitle}
          numberOfLines={1}>
          {fr.social.trimScreenTitle}
        </ThemedText>
        <Pressable
          onPress={finish}
          hitSlop={Spacing.two}
          accessibilityRole="button"
          accessibilityLabel={fr.social.trimNext}
          style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
          <ThemedText type="smallBold" style={{ color: FeedSurface.onMedia }}>
            {fr.social.trimNext}
          </ThemedText>
        </Pressable>
      </View>

      <View style={styles.previewArea}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls={false}
        />
      </View>

      <View style={[styles.trimArea, { paddingBottom: insets.bottom + Spacing.two }]}>
        <View style={styles.timesRow}>
          <ThemedText type="small" style={styles.timeLabel}>
            {fr.social.trimStart(formatTrimTime(range.startMs))}
          </ThemedText>
          <ThemedText type="small" style={styles.timeLabel}>
            {fr.social.trimEnd(formatTrimTime(range.endMs))}
          </ThemedText>
        </View>
        <View style={styles.trackRow}>
          <VideoTrimTrack
            range={range}
            durationMs={durationMs}
            onChange={onChange}
            onScrub={scrub}
          />
        </View>
        <ThemedText type="caption" style={styles.hint}>
          {fr.social.trimHint}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Gutter,
    paddingBottom: Spacing.two,
  },
  topButton: {
    minWidth: EditorMetrics.touchTarget,
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { color: FeedSurface.onMedia, flexShrink: 1 },
  previewArea: {
    flex: 1,
    backgroundColor: MediaSurface.background,
  },
  trimArea: {
    paddingHorizontal: Gutter,
    paddingTop: Spacing.three,
  },
  timesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.two,
  },
  timeLabel: { color: FeedSurface.onMediaSoft },
  trackRow: { paddingHorizontal: Spacing.one },
  hint: {
    marginTop: Spacing.two,
    color: FeedSurface.onMediaFaint,
    textAlign: 'center',
  },
  pressed: { opacity: PressOpacity },
});
