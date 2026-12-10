import { useCallback, useEffect } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { FeedSurface, Radii, Spacing } from '@/constants/theme';
import { fr } from '@/i18n/fr';

import {
  formatTrimTime,
  MIN_TRIM_DURATION_MS,
  moveTrimEnd,
  moveTrimStart,
  type VideoTrimRange,
} from './video-trim';

interface VideoTrimTrackProps {
  range: VideoTrimRange;
  durationMs: number;
  onChange: (range: VideoTrimRange) => void;
  /** Appelé en continu pendant le glissement d'une poignée, pour l'aperçu. */
  onScrub?: (atMs: number) => void;
}

/** Bornage 0..1. */
function clamp01(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/**
 * Piste de découpe à deux poignées : le segment entre elles reste clair, le
 * reste s'assombrit.
 *
 * Un seul geste sur TOUTE la piste, comme `SoundTrimSheet` : à `onBegin`, on
 * attrape la poignée la plus proche du point de contact (chaque poignée ne
 * mesure que quelques pixels, une zone de geste qui leur serait propre
 * serait sous le minimum tactile). Pendant le glissement, la géométrie vit
 * dans des valeurs partagées Reanimated et `onScrub` peut suivre en continu
 * pour l'aperçu ; `onChange` — qui déclenche un rendu React — n'est appelé
 * qu'au relâchement, comme `CropFrame`/`SoundTrimSheet`.
 */
export function VideoTrimTrack({
  range,
  durationMs,
  onChange,
  onScrub,
}: VideoTrimTrackProps) {
  const total = durationMs > 0 ? durationMs : 0;

  const width = useSharedValue(0);
  const startPosition = useSharedValue(total > 0 ? range.startMs / total : 0);
  const endPosition = useSharedValue(total > 0 ? range.endMs / total : 1);
  // Poignée actuellement tenue : 'start', 'end', ou aucune entre deux gestes.
  const activeHandle = useSharedValue<'start' | 'end' | null>(null);

  useEffect(() => {
    startPosition.value = total > 0 ? range.startMs / total : 0;
    endPosition.value = total > 0 ? range.endMs / total : 1;
  }, [endPosition, range.endMs, range.startMs, startPosition, total]);

  const scrub = useCallback(
    (ratio: number) => {
      onScrub?.(Math.round(clamp01(ratio) * total));
    },
    [onScrub, total],
  );

  const commitStart = useCallback(
    (ratio: number) => {
      const atMs = Math.round(clamp01(ratio) * total);
      onChange(moveTrimStart(range, atMs, total));
    },
    [onChange, range, total],
  );
  const commitEnd = useCallback(
    (ratio: number) => {
      const atMs = Math.round(clamp01(ratio) * total);
      onChange(moveTrimEnd(range, atMs, total));
    },
    [onChange, range, total],
  );

  const adjustStart = useCallback(
    (increment: boolean) => {
      const next = moveTrimStart(
        range,
        range.startMs + (increment ? MIN_TRIM_DURATION_MS : -MIN_TRIM_DURATION_MS),
        total,
      );
      onChange(next);
    },
    [onChange, range, total],
  );

  const adjustEnd = useCallback(
    (increment: boolean) => {
      const next = moveTrimEnd(
        range,
        range.endMs + (increment ? MIN_TRIM_DURATION_MS : -MIN_TRIM_DURATION_MS),
        total,
      );
      onChange(next);
    },
    [onChange, range, total],
  );

  const pan = Gesture.Pan()
    .onBegin((event) => {
      const ratio = clamp01(event.x / Math.max(1, width.value));
      // La poignée la plus proche du point de contact est celle qu'on tient
      // pour tout le geste — pas de bascule en cours de route.
      activeHandle.value =
        Math.abs(ratio - startPosition.value) <= Math.abs(ratio - endPosition.value)
          ? 'start'
          : 'end';
    })
    .onUpdate((event) => {
      const ratio = clamp01(event.x / Math.max(1, width.value));
      if (activeHandle.value === 'start') {
        // eslint-disable-next-line react-hooks/immutability
        startPosition.value = Math.min(ratio, endPosition.value);
      } else if (activeHandle.value === 'end') {
        // eslint-disable-next-line react-hooks/immutability
        endPosition.value = Math.max(ratio, startPosition.value);
      }
      runOnJS(scrub)(ratio);
    })
    .onEnd((event) => {
      const ratio = clamp01(event.x / Math.max(1, width.value));
      if (activeHandle.value === 'start') {
        runOnJS(commitStart)(ratio);
      } else if (activeHandle.value === 'end') {
        runOnJS(commitEnd)(ratio);
      }
      activeHandle.value = null;
    });

  const dimmedLeftStyle = useAnimatedStyle(() => ({
    width: startPosition.value * width.value,
  }));
  const selectedStyle = useAnimatedStyle(() => ({
    left: startPosition.value * width.value,
    width: Math.max(0, (endPosition.value - startPosition.value) * width.value),
  }));
  const dimmedRightStyle = useAnimatedStyle(() => ({
    left: endPosition.value * width.value,
    width: Math.max(0, (1 - endPosition.value) * width.value),
  }));
  // Zone tactile large (pas la barre visible), centrée sur la poignée réelle.
  const startHandleStyle = useAnimatedStyle(() => ({
    left: startPosition.value * width.value - Spacing.videoTrimHandleTouchSize / 2,
  }));
  const endHandleStyle = useAnimatedStyle(() => ({
    left: endPosition.value * width.value - Spacing.videoTrimHandleTouchSize / 2,
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.track}
        onLayout={(event: LayoutChangeEvent) => {
          width.value = event.nativeEvent.layout.width;
        }}>
        <View style={styles.base} />
        <Animated.View style={[styles.dimmed, styles.dimmedLeft, dimmedLeftStyle]} />
        <Animated.View style={[styles.selected, selectedStyle]} />
        <Animated.View style={[styles.dimmed, dimmedRightStyle]} />
        {/* Zones tactiles larges, visuellement neutres : la barre fine à
            l'intérieur est ce que l'œil voit, le `View` qui la porte est ce
            que le doigt touche. */}
        <Animated.View
          style={[styles.handleTouch, startHandleStyle]}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={fr.social.trimStart(formatTrimTime(range.startMs))}
          accessibilityValue={{ min: 0, max: total, now: range.startMs }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'increment') {
              adjustStart(true);
            } else if (event.nativeEvent.actionName === 'decrement') {
              adjustStart(false);
            }
          }}>
          <View style={styles.handleBar} />
        </Animated.View>
        <Animated.View
          style={[styles.handleTouch, endHandleStyle]}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={fr.social.trimEnd(formatTrimTime(range.endMs))}
          accessibilityValue={{ min: 0, max: total, now: range.endMs }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'increment') {
              adjustEnd(true);
            } else if (event.nativeEvent.actionName === 'decrement') {
              adjustEnd(false);
            }
          }}>
          <View style={styles.handleBar} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  track: {
    height: Spacing.videoTrimTrack,
    justifyContent: 'center',
  },
  base: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: Spacing.videoTrimTrack,
    borderRadius: Radii.sm,
    backgroundColor: FeedSurface.videoTrimTrack,
  },
  dimmed: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: Radii.sm,
    backgroundColor: FeedSurface.videoTrimDimmed,
  },
  dimmedLeft: { left: 0 },
  selected: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: FeedSurface.videoTrimSelected,
  },
  // Zone tactile : large, mais seule la barre intérieure se voit.
  handleTouch: {
    position: 'absolute',
    top: -Spacing.videoTrimHandleOverhang,
    bottom: -Spacing.videoTrimHandleOverhang,
    width: Spacing.videoTrimHandleTouchSize,
    alignItems: 'center',
  },
  handleBar: {
    flex: 1,
    width: Spacing.videoTrimHandle,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.videoTrimHandle,
  },
});
