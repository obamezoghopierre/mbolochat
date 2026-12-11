import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Music2, Plus, Type, Volume2, X, type LucideIcon } from 'lucide-react-native';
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
  /** Titre de la piste musicale choisie ; null = rangée d'appel au repos. */
  soundLabel: string | null;
  /** Rangée musique touchée : ouvrir la bibliothèque musicale. */
  onPressMusic: () => void;
  /** Rangée texte touchée : ouvrir la feuille de texte. */
  onPressText: () => void;
  /** Retirer la piste choisie ; null quand aucune piste n'est posée. */
  onRemoveSound: (() => void) | null;
}

/** Rayon d'accroche d'une poignée, en points de part et d'autre du trait. */
const HANDLE_REACH = 26;
/** Part de la largeur où la tête de lecture reste centrée quand on zoome. */
const FOCUS_EDGE = 0.5;

type DragMode = 'scrub' | 'start' | 'end';

/**
 * Timeline de l'éditeur : règle du temps, rushes, poignées de découpe, pistes
 * et tête de lecture.
 *
 * Les rushes représentent le **rush entier** ; la fenêtre choisie est le
 * rectangle clair entre les deux poignées, le reste est assombri — comme
 * Instagram. Un seul geste sert à tout : près d'une poignée il découpe, ailleurs
 * il déplace la tête de lecture. Le pincement zoome ; la vue suit alors ce
 * qu'on manipule (tête de lecture ou poignée), sans geste de défilement
 * séparé — c'est ce qui évite le conflit entre glisser et faire défiler.
 *
 * La découpe n'est remontée à React qu'au relâchement, pour ne pas reconstruire
 * les vignettes à chaque image du geste.
 */
export function Timeline({
  montage,
  timeMs,
  onScrubStart,
  onScrub,
  onScrubEnd,
  onTrimChange,
  onAddClip,
  soundLabel,
  onPressMusic,
  onPressText,
  onRemoveSound,
}: TimelineProps) {
  const [width, setWidth] = useState(0);
  /** Zoom relatif à « tout le rush tient dans la largeur » (1 → 8). */
  const [zoom, setZoom] = useState(1);
  /** Fenêtre en cours de geste : l'affichage la suit, le montage l'ignore. */
  const [draft, setDraft] = useState<Trim | null>(null);
  const draftRef = useRef<Trim | null>(null);
  const baseTrim = useRef<Trim>({ startMs: 0, endMs: 0 });
  const mode = useRef<DragMode>('scrub');
  const zoomBase = useRef(1);
  const zoomLast = useRef(1);
  /** Poignée en cours : la vue la suit pendant la découpe. */
  const [activeHandle, setActiveHandle] = useState<'start' | 'end' | null>(null);
  /**
   * Vue figée pendant un glissement de la tête de lecture : sans cela, la vue
   * se recentre sous le doigt et la lecture « court » après le geste.
   */
  const [frozenView, setFrozenView] = useState<number | null>(null);

  const placed = placedClips(montage)[0] ?? null;
  const clip = placed?.clip ?? null;
  const trackWidth = Math.max(0, width);

  const fullDurationMs = Math.max(clip?.durationMs ?? 0, placed?.trim.endMs ?? 0);
  const viewDurationMs = fullDurationMs > 0 ? fullDurationMs / zoom : 0;
  const pxPerSecond = viewDurationMs > 0 ? trackWidth / (viewDurationMs / 1000) : 0;
  const ticks = timelineTicks(fullDurationMs, pxPerSecond, VideoEditorMetrics.rulerLabelGap);

  const window = draft ?? placed?.trim ?? { startMs: 0, endMs: fullDurationMs };
  const windowDurationMs = Math.max(0, window.endMs - window.startMs);
  const playheadMs = window.startMs + Math.min(timeMs, windowDurationMs);

  // La vue suit la poignée en cours, sinon la tête de lecture : on reste
  // toujours sur ce qu'on est en train de régler.
  const focusMs =
    activeHandle === 'start' && draft
      ? draft.startMs
      : activeHandle === 'end' && draft
        ? draft.endMs
        : playheadMs;
  const maxViewStartMs = Math.max(0, fullDurationMs - viewDurationMs);
  const viewStartMs = Math.min(
    Math.max(focusMs - viewDurationMs * FOCUS_EDGE, 0),
    maxViewStartMs,
  );
  const shownViewStartMs = frozenView ?? viewStartMs;
  const offsetPx = msToPx(shownViewStartMs, pxPerSecond);
  const contentWidth = Math.max(trackWidth, msToPx(fullDurationMs, pxPerSecond));

  const startX = msToPx(window.startMs, pxPerSecond);
  const endX = msToPx(window.endMs, pxPerSecond);
  const windowWidth = Math.max(0, endX - startX);
  const playheadX = msToPx(playheadMs, pxPerSecond);

  // Vignettes : un nombre fixe pour la largeur de la vue, étirées avec le zoom,
  // afin de ne pas les redécoder à chaque pincement.
  const thumbCount = Math.max(3, Math.min(16, Math.round(trackWidth / 40)));
  const thumbs = useClipThumbnails(clip?.uri ?? null, fullDurationMs, thumbCount);

  const beginAt = useCallback(
    (x: number) => {
      baseTrim.current = placed?.trim ?? { startMs: 0, endMs: fullDurationMs };
      if (pxPerSecond > 0) {
        const handleStartX = msToPx(baseTrim.current.startMs, pxPerSecond) - offsetPx;
        const handleEndX = msToPx(baseTrim.current.endMs, pxPerSecond) - offsetPx;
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
      setActiveHandle(mode.current === 'scrub' ? null : mode.current);
      setFrozenView(mode.current === 'scrub' ? viewStartMs : null);
      onScrubStart();
      if (mode.current !== 'scrub') {
        void Haptics.selectionAsync().catch(() => undefined);
      }
    },
    [fullDurationMs, offsetPx, onScrubStart, placed, pxPerSecond, viewStartMs],
  );

  const updateAt = useCallback(
    (x: number) => {
      const target = clampMs(shownViewStartMs + pxToMs(x, pxPerSecond), fullDurationMs);
      if (mode.current === 'scrub') {
        const base = baseTrim.current;
        onScrub(Math.min(Math.max(target - base.startMs, 0), base.endMs - base.startMs));
        return;
      }
      const next = trimFromHandle(baseTrim.current, mode.current, target, fullDurationMs);
      draftRef.current = next;
      setDraft(next);
    },
    [fullDurationMs, onScrub, pxPerSecond, shownViewStartMs],
  );

  const endAt = useCallback(() => {
    const next = draftRef.current;
    setActiveHandle(null);
    setFrozenView(null);
    if (next && mode.current !== 'scrub') {
      draftRef.current = null;
      setDraft(null);
      // La découpe reprend la lecture elle-même, au début du nouvel extrait.
      onTrimChange(next);
      return;
    }
    onScrubEnd();
  }, [onScrubEnd, onTrimChange]);

  const beginZoom = useCallback(() => {
    zoomBase.current = zoom;
  }, [zoom]);

  const updateZoom = useCallback((scale: number) => {
    const next = Math.min(
      VideoEditorMetrics.timelineMaxZoom,
      Math.max(1, zoomBase.current * scale),
    );
    // Un pincement émet des dizaines d'événements : on ne rend qu'au-delà d'un
    // vingtième de zoom, ce qui reste fluide sans reconstruire la vue.
    if (Math.abs(next - zoomLast.current) < 0.05) {
      return;
    }
    zoomLast.current = next;
    setZoom(next);
  }, []);

  // Les callbacks RNGH passent par runOnJS : construits pendant le rendu, ils
  // ne lisent les refs de geste qu'au moment de l'événement — même patron que
  // seekExactly dans editor-screen.tsx, d'où les désactivations ciblées.
  const pan = Gesture.Pan()
    .minDistance(0)
    // eslint-disable-next-line react-hooks/refs
    .onBegin((event) => {
      runOnJS(beginAt)(event.x);
    })
    // eslint-disable-next-line react-hooks/refs
    .onUpdate((event) => {
      runOnJS(updateAt)(event.x);
    })
    // eslint-disable-next-line react-hooks/refs
    .onEnd(() => {
      runOnJS(endAt)();
    });

  const pinch = Gesture.Pinch()
    // eslint-disable-next-line react-hooks/refs
    .onBegin(() => {
      runOnJS(beginZoom)();
    })
    // eslint-disable-next-line react-hooks/refs
    .onUpdate((event) => {
      runOnJS(updateZoom)(event.scale);
    });

  // Le pincement a la priorité : à un doigt il échoue aussitôt et le glissement
  // prend le relais, à deux doigts il zoome sans déplacer la tête de lecture.
  const gesture = Gesture.Exclusive(pinch, pan);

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
        <View
          style={[styles.viewport, { width: trackWidth }]}
          accessibilityLabel={fr.social.editsTrimHint}>
          <View style={{ width: contentWidth, transform: [{ translateX: -offsetPx }] }}>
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
              {/* Son d'origine : l'icône vit dans la bande, comme la capture. */}
              <View pointerEvents="none" style={styles.soundChip}>
                <Icon
                  icon={Volume2}
                  size={VideoEditorMetrics.trackIcon}
                  color={FeedSurface.onMedia}
                />
              </View>
            </View>

            <TrackRow
              icon={Music2}
              label={soundLabel ?? fr.social.editsTrackMusic}
              width={contentWidth}
              onPress={onPressMusic}
              onRemove={onRemoveSound}
            />
            <TrackRow
              icon={Type}
              label={
                montage.text?.text.trim() ? montage.text.text.trim() : fr.social.editsTrackText
              }
              width={contentWidth}
              onPress={onPressText}
              onRemove={null}
            />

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

          {/* Surface de geste : toute la vue, au-dessus du contenu défilant. */}
          <GestureDetector gesture={gesture}>
            <View style={StyleSheet.absoluteFill} />
          </GestureDetector>
        </View>

        <Pressable
          onPress={onAddClip}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsAddClip}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <Icon
            icon={Plus}
            size={VideoEditorMetrics.trackIcon + 3}
            color={FeedSurface.editorBackground}
          />
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Une piste temporisée, tactile comme la capture : icône à gauche, libellé
 * d'appel au repos — ou l'état choisi (titre de la piste, texte posé) — et
 * retrait quand il y a une piste à retirer.
 */
function TrackRow({
  icon,
  label,
  width,
  onPress,
  onRemove,
}: {
  icon: LucideIcon;
  label: string;
  width: number;
  onPress: () => void;
  onRemove: (() => void) | null;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.track, { width }, pressed && styles.pressed]}>
      <Icon icon={icon} size={VideoEditorMetrics.trackIcon} color={FeedSurface.onMediaFaint} />
      <ThemedText type="micro" numberOfLines={1} style={styles.trackLabel}>
        {label}
      </ThemedText>
      {onRemove ? (
        <Pressable
          onPress={onRemove}
          hitSlop={Spacing.one}
          accessibilityRole="button"
          accessibilityLabel={fr.sound.remove}
          style={({ pressed }) => pressed && styles.pressed}>
          <Icon icon={X} size={VideoEditorMetrics.trackIcon} color={FeedSurface.onMediaFaint} />
        </Pressable>
      ) : null}
    </Pressable>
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
  // Fenêtre visible de la timeline : le contenu est plus large quand on zoome.
  viewport: {
    overflow: 'hidden',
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
    borderWidth: VideoEditorMetrics.selectionBorder,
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
  soundChip: {
    position: 'absolute',
    left: Spacing.one,
    top:
      (VideoEditorMetrics.clipHeight - VideoEditorMetrics.trackIcon) / 2 - Spacing.half,
    padding: Spacing.half,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.thumbBadge,
  },
  playheadHandle: {
    position: 'absolute',
    // Poignée posée sur la bande de rushes, comme la capture (pas sur la règle).
    top:
      VideoEditorMetrics.rulerHeight +
      (VideoEditorMetrics.clipHeight - VideoEditorMetrics.playheadHandleHeight) / 2,
    left: -(VideoEditorMetrics.playheadHandleWidth - VideoEditorMetrics.playheadWidth) / 2,
    width: VideoEditorMetrics.playheadHandleWidth,
    height: VideoEditorMetrics.playheadHandleHeight,
    borderRadius: Radii.xs,
    backgroundColor: FeedSurface.videoEditorPlayhead,
  },
  add: {
    position: 'absolute',
    right: Spacing.one,
    // Centré sur la bande de rushes, en surimpression comme la capture.
    top:
      VideoEditorMetrics.rulerHeight +
      (VideoEditorMetrics.clipHeight - VideoEditorMetrics.addButton) / 2,
    width: VideoEditorMetrics.addButton,
    height: VideoEditorMetrics.addButton,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.videoEditorAdd,
  },
  pressed: { opacity: PressOpacity },
});