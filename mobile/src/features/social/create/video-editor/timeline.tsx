import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Music2, Plus, Type, Volume2, type LucideIcon } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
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

import { placedClips, trimFromHandle, type Montage, type Trim } from './montage';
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
  /** Position de la tête de lecture, relative à la fenêtre de découpe. */
  timeMs: number;
  onScrubStart: () => void;
  onScrub: (ms: number) => void;
  onScrubEnd: () => void;
  /** Nouvelle fenêtre de découpe, à la fin du geste sur une poignée. */
  onTrimChange: (trim: Trim) => void;
  onAddClip: () => void;
}

/** Rayon d'accroche d'une poignée, en points de part et d'autre du trait. */
const HANDLE_REACH = 26;

type DragMode = 'scrub' | 'start' | 'end';

/**
 * Timeline de l'éditeur : règle du temps, rushes, poignées de découpe, pistes
 * et tête de lecture, dans une seule surface gestuelle.
 *
 * Les rushes représentent le **rush entier** ; la fenêtre choisie est le
 * rectangle clair entre les deux poignées, le reste est assombri — comme
 * Instagram. Un seul geste sert à tout : près d'une poignée il découpe, ailleurs
 * il déplace la tête de lecture. La découpe n'est remontée à React qu'au
 * relâchement, pour ne pas reconstruire les vignettes à chaque image du geste.
 */
export function Timeline({
  montage,
  timeMs,
  onScrubStart,
  onScrub,
  onScrubEnd,
  onTrimChange,
  onAddClip,
}: TimelineProps) {
  const [width, setWidth] = useState(0);
  /** Fenêtre en cours de geste : l'affichage la suit, le montage l'ignore. */
  const [draft, setDraft] = useState<Trim | null>(null);
  const draftRef = useRef<Trim | null>(null);
  const baseTrim = useRef<Trim>({ startMs: 0, endMs: 0 });
  const mode = useRef<DragMode>('scrub');

  const placed = placedClips(montage)[0] ?? null;
  const clip = placed?.clip ?? null;
  const trackWidth = Math.max(0, width - VideoEditorMetrics.addButton - Spacing.two);

  // Échelle : le rush entier tient dans la largeur, comme la timeline
  // d'Instagram à son zoom par défaut. Le zoom viendra à l'étape suivante.
  const fullDurationMs = Math.max(clip?.durationMs ?? 0, placed?.trim.endMs ?? 0);
  const pxPerSecond = fullDurationMs > 0 ? trackWidth / (fullDurationMs / 1000) : 0;
  const ticks = timelineTicks(fullDurationMs, pxPerSecond, VideoEditorMetrics.rulerLabelGap);

  const window = draft ?? placed?.trim ?? { startMs: 0, endMs: fullDurationMs };
  const windowDurationMs = Math.max(0, window.endMs - window.startMs);
  const startX = msToPx(window.startMs, pxPerSecond);
  const endX = msToPx(window.endMs, pxPerSecond);
  const windowWidth = Math.max(0, endX - startX);

  const thumbCount = Math.max(3, Math.min(16, Math.round(trackWidth / 40)));
  const thumbs = useClipThumbnails(clip?.uri ?? null, fullDurationMs, thumbCount);

  const playheadX = clampMs(
    msToPx(window.startMs + Math.min(timeMs, windowDurationMs), pxPerSecond),
    trackWidth,
  );

  const beginAt = useCallback(
    (x: number) => {
      baseTrim.current = placed?.trim ?? { startMs: 0, endMs: fullDurationMs };
      if (pxPerSecond > 0) {
        const handleStartX = msToPx(baseTrim.current.startMs, pxPerSecond);
        const handleEndX = msToPx(baseTrim.current.endMs, pxPerSecond);
        if (Math.abs(x - handleStartX) <= HANDLE_REACH) {
          mode.current = 'start';
        } else if (Math.abs(x - handleEndX) <= HANDLE_REACH) {
          mode.current = 'end';
        } else {
          mode.current = 'scrub';
        }
      } else {
        mode.current = 'scrub';
      }
      onScrubStart();
      if (mode.current !== 'scrub') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
    },
    [fullDurationMs, onScrubStart, placed, pxPerSecond],
  );

  const updateAt = useCallback(
    (x: number) => {
      const target = clampMs(pxToMs(x, pxPerSecond), fullDurationMs);
      if (mode.current === 'scrub') {
        const base = baseTrim.current;
        onScrub(Math.min(Math.max(target - base.startMs, 0), base.endMs - base.startMs));
        return;
      }
      const next = trimFromHandle(baseTrim.current, mode.current, target, fullDurationMs);
      draftRef.current = next;
      setDraft(next);
    },
    [fullDurationMs, onScrub, pxPerSecond],
  );

  const endAt = useCallback(() => {
    const next = draftRef.current;
    if (next && mode.current !== 'scrub') {
      draftRef.current = null;
      setDraft(null);
      // La découpe reprend la lecture elle-même, au début du nouvel extrait.
      onTrimChange(next);
      return;
    }
    onScrubEnd();
  }, [onScrubEnd, onTrimChange]);

  const gesture = Gesture.Pan()
    .minDistance(0)
    .onBegin((event) => {
      runOnJS(beginAt)(event.x);
    })
    .onUpdate((event) => {
      runOnJS(updateAt)(event.x);
    })
    .onEnd(() => {
      runOnJS(endAt)();
    });

  return (
    <View
      style={styles.timeline}
      accessibilityLabel={fr.social.editsTimeline}
      onLayout={(event) => {
        const measured = event.nativeEvent.layout.width - VideoEditorMetrics.timelinePaddingH * 2;
        setWidth((previous) => (previous === measured ? previous : measured));
      }}>
      {/* En-tête : la durée de l'extrait choisi, comme le « 5s » d'Instagram. */}
      <View style={styles.summary}>
        <View style={styles.summaryDot} />
        <ThemedText type="micro" style={styles.summaryValue}>
          {formatSecondsShort(windowDurationMs)}
        </ThemedText>
      </View>

      <View style={styles.body}>
        <GestureDetector gesture={gesture}>
          <View style={[styles.area, { width: trackWidth }]} accessibilityLabel={fr.social.editsTrimHint}>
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

            {/* Bande de rushes : le rush entier, la fenêtre choisie en clair. */}
            <View style={styles.clip}>
              {thumbs.length === 0 ? <View style={styles.clipEmpty} /> : null}
              {thumbs.map((uri, index) => (
                <View key={`${index}-${uri}`} style={styles.thumbCell}>
                  <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                </View>
              ))}

              {/* Hors fenêtre : assombri, pour montrer ce qui ne sera pas publié. */}
              <View pointerEvents="none" style={[styles.shade, { left: 0, width: startX }]} />
              <View pointerEvents="none" style={[styles.shade, { left: endX, right: 0 }]} />

              {/* Fenêtre : liseré blanc et deux poignées. */}
              <View
                pointerEvents="none"
                style={[styles.selection, { left: startX, width: windowWidth }]}
              />
              <View
                pointerEvents="none"
                style={[styles.handle, { left: startX - VideoEditorMetrics.trimHandleWidth / 2 }]}
              />
              <View
                pointerEvents="none"
                style={[styles.handle, { left: endX - VideoEditorMetrics.trimHandleWidth / 2 }]}
              />
            </View>

            <TrackRow icon={Volume2} label={fr.social.editsTrackOriginal} width={trackWidth} />
            <TrackRow icon={Music2} label={fr.social.editsTrackMusic} width={trackWidth} />
            <TrackRow icon={Type} label={fr.social.editsTrackText} width={trackWidth} />

            {/* Tête de lecture : le trait descend jusqu'à la dernière piste. */}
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
  shade: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: FeedSurface.editorCropShade,
  },
  selection: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderWidth: VideoEditorMetrics.cropBorderWidth,
    borderColor: FeedSurface.videoEditorPlayhead,
    borderRadius: Radii.xs,
  },
  handle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: VideoEditorMetrics.trimHandleWidth,
    borderRadius: Radii.xs,
    backgroundColor: FeedSurface.videoEditorPlayhead,
  },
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