import { Image } from 'expo-image';
import { Music2, Plus, Type, Volume2, type LucideIcon } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedSurface,
  PressOpacity,
  Radii,
  Spacing,
  VideoEditorMetrics,
} from '@/constants/theme';
import { fr } from '@/i18n/fr';

import { montageDurationMs, placedClips, type Montage } from './montage';
import {
  clampMs,
  formatSecondsShort,
  formatTimecode,
  msToPx,
  pxToMs,
  timelineTicks,
} from './montage-time';
import { useClipThumbnails } from './use-clip-thumbnails';

interface TimelineProps {
  montage: Montage;
  /** Position de la tête de lecture, en millisecondes. */
  timeMs: number;
  onScrubStart: () => void;
  onScrub: (ms: number) => void;
  onScrubEnd: () => void;
  onAddClip: () => void;
}

/**
 * Timeline de l'éditeur : règle du temps, bande de rushes, pistes et tête de
 * lecture, dans une seule surface gestuelle.
 *
 * Un seul `Pan` couvre tout : un appui place la tête de lecture, un glissement
 * la promène. Il n'y a pas de défilement horizontal à cette étape — le montage
 * entier tient dans la largeur, comme la timeline d'Instagram avant le zoom.
 */
export function Timeline({
  montage,
  timeMs,
  onScrubStart,
  onScrub,
  onScrubEnd,
  onAddClip,
}: TimelineProps) {
  const [width, setWidth] = useState(0);

  const totalMs = montageDurationMs(montage);
  const trackWidth = Math.max(0, width - VideoEditorMetrics.addButton - Spacing.two);
  const pxPerSecond = totalMs > 0 ? trackWidth / (totalMs / 1000) : 0;
  const ticks = timelineTicks(totalMs, pxPerSecond, VideoEditorMetrics.rulerLabelGap);

  const first = placedClips(montage)[0] ?? null;
  const clipDurationMs = first ? first.trim.endMs - first.trim.startMs : 0;
  // Une vignette par ~40 pt : assez pour lire le contenu, assez peu pour que le
  // décodage reste instantané quand on ouvre l'éditeur.
  const thumbCount = Math.max(3, Math.min(12, Math.round(trackWidth / 40)));
  const thumbs = useClipThumbnails(first?.clip.uri ?? null, clipDurationMs, thumbCount);

  const playheadX = clampMs(msToPx(timeMs, pxPerSecond), trackWidth);

  const seek = useCallback(
    (x: number) => {
      onScrub(clampMs(pxToMs(x, pxPerSecond), totalMs));
    },
    [onScrub, pxPerSecond, totalMs],
  );

  const gesture = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      runOnJS(onScrubStart)();
    })
    .onUpdate((event) => {
      runOnJS(seek)(event.x);
    })
    .onEnd(() => {
      runOnJS(onScrubEnd)();
    });

  return (
    <View
      style={styles.timeline}
      accessibilityLabel={fr.social.editsTimeline}
      onLayout={(event) => {
        const measured = event.nativeEvent.layout.width - VideoEditorMetrics.timelinePaddingH * 2;
        setWidth((previous) => (previous === measured ? previous : measured));
      }}>
      {/* En-tête : la durée de l'extrait sélectionné, comme le « 5s » d'Instagram. */}
      <View style={styles.summary}>
        <View style={styles.summaryDot} />
        <ThemedText type="micro" style={styles.summaryValue}>
          {formatSecondsShort(clipDurationMs)}
        </ThemedText>
      </View>

      <View style={styles.body}>
        <GestureDetector gesture={gesture}>
          <View style={[styles.area, { width: trackWidth }]}>
            <View pointerEvents="none" style={styles.ruler} accessibilityLabel={fr.social.editsRuler}>
              {ticks.map((tick) => (
                <View
                  key={`tick-${tick.ms}`}
                  style={[styles.tick, tick.major ? styles.tickMajor : null, { left: tick.x }]}
                />
              ))}
              {ticks
                .filter((tick) => tick.major)
                .map((tick) => (
                  <ThemedText
                    key={`label-${tick.ms}`}
                    type="micro"
                    style={[styles.tickLabel, { left: tick.x + Spacing.half }]}>
                    {formatTimecode(tick.ms)}
                  </ThemedText>
                ))}
            </View>

            {/* Bande de rushes : une vignette par case, poignées de découpe aux bords. */}
            <View style={styles.clip}>
              {thumbs.length === 0 ? <View style={styles.clipEmpty} /> : null}
              {thumbs.map((uri, index) => (
                <View key={`${index}-${uri}`} style={styles.thumbCell}>
                  <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                </View>
              ))}
              <View style={[styles.handle, styles.handleStart]} pointerEvents="none" />
              <View style={[styles.handle, styles.handleEnd]} pointerEvents="none" />
            </View>

            <TrackRow icon={Volume2} label={fr.social.editsTrackOriginal} width={trackWidth} />
            <TrackRow icon={Music2} label={fr.social.editsTrackMusic} width={trackWidth} />
            <TrackRow icon={Type} label={fr.social.editsTrackText} width={trackWidth} />

            {/* Tête de lecture : le trait descend jusqu'à la dernière piste, la
                poignée déborde au-dessus de la règle. */}
            <View
              pointerEvents="none"
              style={[
                styles.playhead,
                { left: playheadX - VideoEditorMetrics.playheadWidth / 2 },
              ]}>
              <View style={styles.playheadHandle} />
            </View>
          </View>
        </GestureDetector>

        <Pressable
          onPress={onAddClip}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsAddClip}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <Icon icon={Plus} size={VideoEditorMetrics.trackIcon + 3} color={FeedSurface.onMedia} />
        </Pressable>
      </View>
    </View>
  );
}

/** Une piste temporisée : icône à gauche, libellé au repos, fond translucide. */
function TrackRow({
  icon,
  label,
  width,
}: {
  icon: LucideIcon;
  label: string;
  width: number;
}) {
  return (
    <View style={[styles.track, { width }]}>
      <Icon icon={icon} size={VideoEditorMetrics.trackIcon} color={FeedSurface.onMediaFaint} />
      <ThemedText type="micro" numberOfLines={1} style={styles.trackLabel}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  timeline: {
    flex: 1,
    paddingHorizontal: VideoEditorMetrics.timelinePaddingH,
    gap: Spacing.one,
  },
  summary: {
    height: VideoEditorMetrics.summaryHeight,
    justifyContent: 'center',
  },
  summaryDot: {
    alignSelf: 'center',
    width: 3,
    height: 3,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMediaFaint,
  },
  summaryValue: {
    position: 'absolute',
    right: 0,
    color: FeedSurface.onMediaSoft,
    fontVariant: ['tabular-nums'],
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  area: {
    position: 'relative',
    gap: VideoEditorMetrics.trackGap,
  },
  ruler: {
    height: VideoEditorMetrics.rulerHeight,
    justifyContent: 'flex-end',
  },
  tick: {
    position: 'absolute',
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    height: 4,
    backgroundColor: FeedSurface.videoEditorTick,
  },
  tickMajor: {
    height: 8,
    backgroundColor: FeedSurface.videoEditorTickLabel,
    width: 1,
  },
  tickLabel: {
    position: 'absolute',
    top: 0,
    fontSize: VideoEditorMetrics.rulerLabelSize,
    color: FeedSurface.videoEditorTickLabel,
  },
  clip: {
    height: VideoEditorMetrics.clipHeight,
    flexDirection: 'row',
    borderRadius: Radii.sm,
    overflow: 'hidden',
    backgroundColor: FeedSurface.thumbPending,
  },
  clipEmpty: { flex: 1 },
  thumbCell: { flex: 1, overflow: 'hidden' },
  handle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: VideoEditorMetrics.trimHandleWidth,
    borderRadius: Radii.xs,
    backgroundColor: FeedSurface.videoEditorPlayhead,
  },
  handleStart: { left: 0 },
  handleEnd: { right: 0 },
  track: {
    height: VideoEditorMetrics.trackHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.one,
    borderRadius: Radii.xs,
    overflow: 'hidden',
    backgroundColor: FeedSurface.videoEditorTrack,
  },
  trackLabel: {
    flexShrink: 1,
    fontSize: VideoEditorMetrics.trackLabelSize,
    color: FeedSurface.videoEditorToolLabel,
  },
  playhead: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: VideoEditorMetrics.playheadWidth,
    backgroundColor: FeedSurface.videoEditorPlayhead,
  },
  playheadHandle: {
    position: 'absolute',
    top: 0,
    left: -(VideoEditorMetrics.playheadHandleWidth - VideoEditorMetrics.playheadWidth) / 2,
    width: VideoEditorMetrics.playheadHandleWidth,
    height: VideoEditorMetrics.playheadHandleHeight,
    borderRadius: Radii.xs,
    backgroundColor: FeedSurface.videoEditorPlayhead,
  },
  add: {
    width: VideoEditorMetrics.addButton,
    height: VideoEditorMetrics.addButton,
    // Aligné sur la bande de rushes, pas sur la règle.
    marginTop: VideoEditorMetrics.rulerHeight + VideoEditorMetrics.trackGap,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.videoEditorAdd,
  },
  pressed: { opacity: PressOpacity },
});
