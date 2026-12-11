import { useEventListener } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import {
  FeedSurface,
  PressOpacity,
  Radii,
  Spacing,
  Type,
  VideoEditorMetrics,
} from '@/constants/theme';
import { usePlayerStatus } from '@/features/social/feed/pager/use-player-status';
import { MAX_OVERLAY_TEXT } from '@/features/social/create/edit-text';
import { fr } from '@/i18n/fr';
import { consumePendingCreation, setPendingCreation } from '@/lib/pending-creation';
import type { PendingCreation } from '@/lib/pending-creation';

import { loadDemoClipUri } from './demo-clip';
import { EditorTopBar } from './editor-top-bar';
import {
  clipAspect,
  clipFromAttachment,
  createMontage,
  demoClip,
  placedClips,
  playbackWindow,
  setClipDuration,
  setMontageText,
  setTrim,
  toMediaTextEdit,
  toMediaTrimEdit,
  trimOf,
  type Montage,
  type Trim,
  type VideoClip,
} from './montage';
import { PreviewStage } from './preview-stage';
import { Timeline } from './timeline';
import { ToolDock, type ToolKey } from './tool-dock';
import { TransportBar } from './transport-bar';

/** Feuille ouverte en bas de l'éditeur : un outil branché, ou l'annonce d'un autre. */
type EditorSheet = { kind: 'text' } | { kind: 'soon'; title: string };

/**
 * Éditeur vidéo façon « Edits » d'Instagram (étapes 0-1 du plan
 * `docs/PLAN-EDITEUR-VIDEO.md`).
 *
 * La vidéo choisie occupe la scène, la timeline la suit au millimètre et les
 * outils attendent leur étape. La lecture est déjà bornée à la fenêtre de
 * découpe (`trimStartMs`/`trimEndMs`, le contrat du serveur) : une image hors
 * de la fenêtre ne s'affiche jamais, même quand la découpe devient réglable.
 */
export function VideoEditorScreen({ demo = false }: { demo?: boolean }) {
  // La création en attente est relue une seule fois, comme dans l'éditeur photo.
  const [creation] = useState<PendingCreation | null>(() =>
    demo ? null : consumePendingCreation(),
  );
  const [demoUri, setDemoUri] = useState<string | null>(null);
  const [demoFailed, setDemoFailed] = useState(false);

  useEffect(() => {
    if (!demo || demoUri) {
      return;
    }
    void loadDemoClipUri().then((uri) => {
      if (uri) {
        setDemoUri(uri);
      } else {
        setDemoFailed(true);
      }
    });
  }, [demo, demoUri]);

  const clip = useMemo<VideoClip | null>(() => {
    if (demo) {
      return demoUri ? demoClip(demoUri) : null;
    }
    const asset = creation?.assets.find((entry) => entry.kind === 'video');
    return asset ? clipFromAttachment(asset) : null;
  }, [creation, demo, demoUri]);

  // Sans rush, l'écran n'a rien à montrer : retour au sélecteur, comme l'éditeur
  // photo sans média en attente.
  useEffect(() => {
    if (!demo && !clip) {
      router.replace('/create');
    }
  }, [clip, demo]);

  if (demoFailed) {
    return (
      <View style={styles.state}>
        <ThemedText type="small" style={styles.stateText}>
          {fr.social.editsDemoError}
        </ThemedText>
      </View>
    );
  }

  if (!clip) {
    return (
      <View style={styles.state}>
        <ActivityIndicator color={FeedSurface.accent} />
      </View>
    );
  }

  return <EditorBody key={clip.uri} clip={clip} demo={demo} creation={creation} />;
}

/** Corps de l'écran : un lecteur, un montage, une timeline. */
function EditorBody({
  clip,
  demo,
  creation,
}: {
  clip: VideoClip;
  demo: boolean;
  creation: PendingCreation | null;
}) {
  const insets = useSafeAreaInsets();

  const [montage, setMontage] = useState<Montage>(() =>
    createMontage([clip], fr.social.editsTitle),
  );
  const [durationMs, setDurationMs] = useState(clip.durationMs);
  const [size, setSize] = useState({ width: clip.width, height: clip.height });
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [scrubbing, setScrubbing] = useState(false);
  const [sheet, setSheet] = useState<EditorSheet | null>(null);

  // Position choisie pendant le scrub : lue au relâchement, sans attendre un
  // rendu de React entre le geste et le seek.
  const scrubMs = useRef(0);

  const player = useVideoPlayer(clip.uri, (instance) => {
    instance.loop = true;
    // 10 Hz : la tête de lecture suit le doigt et le timecode reste lisible,
    // sans un rendu par image.
    instance.timeUpdateEventInterval = 0.1;
  });
  const { status } = usePlayerStatus(player);

  // Dimensions et durée réelles, une fois la source chargée. Le sélecteur peut
  // se tromper sur un fichier exotique ; un rush de démo n'annonce rien.
  useEventListener(player, 'sourceLoad', ({ availableVideoTracks }) => {
    const track = availableVideoTracks[0]?.size;
    if (track && track.width > 0 && track.height > 0) {
      setSize({ width: track.width, height: track.height });
    }
    const seconds = player.duration;
    if (seconds > 0) {
      setDurationMs(Math.round(seconds * 1000));
    }
  });

  // La durée réelle remplace l'estimation, pendant le rendu (état dérivé) : une
  // coupe « entière » doit s'étendre au vrai rush sans passer par un effet.
  if (durationMs > 0 && montage.clips[0]?.durationMs !== durationMs) {
    setMontage((current) => setClipDuration(current, clip.id, durationMs));
  }

  // Fenêtre de lecture : la découpe du montage, en millisecondes du fichier.
  // La timeline parle en temps relatif à cette fenêtre ; le lecteur, lui, ne
  // sort jamais de `[startMs, endMs]`.
  const placed = placedClips(montage)[0];
  const clipWindow = placed
    ? playbackWindow(placed)
    : { startMs: 0, endMs: durationMs, durationMs };

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (scrubbing) {
      return;
    }
    const positionMs = currentTime * 1000;
    // Fin de la fenêtre : retour au début, comme Instagram sur un extrait.
    if (clipWindow.endMs > clipWindow.startMs && positionMs >= clipWindow.endMs) {
      seekExactly(player, clipWindow.startMs);
      setTimeMs(0);
      return;
    }
    const relative = Math.min(
      Math.max(Math.round(positionMs) - clipWindow.startMs, 0),
      clipWindow.durationMs,
    );
    setTimeMs(relative);
  });

  // Démarrage dans la fenêtre : un extrait qui commence à 5 s ne montre jamais
  // les cinq premières secondes du fichier, même à la première lecture.
  const startedInWindow = useRef(false);
  useEventListener(player, 'statusChange', ({ status: next }) => {
    if (next !== 'readyToPlay' || startedInWindow.current) {
      return;
    }
    startedInWindow.current = true;
    if (clipWindow.startMs > 0) {
      seekExactly(player, clipWindow.startMs);
    }
  });

  useEffect(() => {
    if (playing) {
      player.play();
    } else {
      player.pause();
    }
  }, [playing, player]);

  useEffect(() => () => player.pause(), [player]);

  const onScrubStart = useCallback(() => {
    setScrubbing(true);
    setPlaying(false);
  }, []);

  const onScrub = useCallback((ms: number) => {
    scrubMs.current = ms;
    setTimeMs(ms);
  }, []);

  const onScrubEnd = useCallback(() => {
    const ms = Math.min(Math.max(scrubMs.current, 0), clipWindow.durationMs);
    seekExactly(player, clipWindow.startMs + ms);
    setTimeMs(ms);
    setScrubbing(false);
    setPlaying(true);
  }, [clipWindow.durationMs, clipWindow.startMs, player]);

  // Découpe : la fenêtre est validée au relâchement de la poignée, puis la
  // lecture reprend au début de la nouvelle fenêtre.
  const onTrimChange = useCallback(
    (next: Trim) => {
      setMontage((current) => setTrim(current, clip.id, next));
      seekExactly(player, next.startMs);
      setTimeMs(0);
      setScrubbing(false);
      setPlaying(true);
    },
    [clip.id, player],
  );

  const openSoon = useCallback((title: string) => {
    setSheet({ kind: 'soon', title });
  }, []);

  // Seul l'outil Texte est branché : les autres annoncent leur étape au lieu de
  // ne rien faire (pas de bouton mort).
  const openTool = useCallback((tool: { key: ToolKey; label: string }) => {
    setSheet(tool.key === 'text' ? { kind: 'text' } : { kind: 'soon', title: tool.label });
  }, []);

  const onTextChange = useCallback((value: string) => {
    setMontage((current) => setMontageText(current, value));
  }, []);

  const clearText = useCallback(() => {
    setMontage((current) => setMontageText(current, ''));
  }, []);

  // Une seule bascule, partagée par la scène et le transport : les deux boutons
  // lisent le même état et ne peuvent pas se contredire.
  const togglePlay = useCallback(() => setPlaying((value) => !value), []);

  const goNext = useCallback(() => {
    // En démo, il n'y a rien à publier : on referme l'éditeur.
    if (demo) {
      router.back();
      return;
    }
    if (creation) {
      // La découpe et le texte partent dans `mediaEdits`, le contrat du serveur ;
      // les compositions déjà réglées (cadrage, réglages, texte alternatif) sont
      // conservées telles quelles, sur le média de tête puis sur les suivants.
      const trimEdit = toMediaTrimEdit(trimOf(montage, clip.id), durationMs);
      const textEdit = toMediaTextEdit(montage.text);
      const existing = creation.mediaEdits ?? [];
      const first = { ...(existing[0] ?? {}), ...trimEdit, ...textEdit };
      const mediaEdits =
        Object.keys(first).length > 0 || existing.length > 1
          ? [first, ...existing.slice(1)]
          : undefined;
      setPendingCreation({ ...creation, ...(mediaEdits ? { mediaEdits } : {}) });
    }
    router.push('/create/preview');
  }, [creation, demo, durationMs, montage]);

  const timelineHeight =
    VideoEditorMetrics.summaryHeight +
    VideoEditorMetrics.rulerHeight +
    VideoEditorMetrics.clipHeight +
    3 * VideoEditorMetrics.trackHeight +
    4 * VideoEditorMetrics.trackGap +
    Spacing.two;

  const sheetTitle =
    sheet === null ? undefined : sheet.kind === 'text' ? fr.social.editsTextTitle : sheet.title;
  const sheetSubtitle =
    sheet === null ? undefined : sheet.kind === 'text' ? fr.social.editsTextHint : fr.social.editsSoon;

  return (
    <View style={styles.screen}>
      <EditorTopBar
        name={montage.name}
        insetTop={insets.top}
        demo={demo}
        onClose={() => router.back()}
        onNext={goNext}
      />

      <PreviewStage
        player={player}
        aspect={clipAspect(size.width, size.height)}
        playing={playing}
        loading={status === 'loading'}
        text={montage.text}
        onTogglePlay={togglePlay}
      />

      <TransportBar
        playing={playing}
        timeMs={timeMs}
        totalMs={clipWindow.durationMs}
        onTogglePlay={togglePlay}
        onEffect={() => openSoon(fr.social.editsEffect)}
        // Pas encore d'historique : les deux boutons existent pour la place
        // qu'ils occupent dans la barre, et restent grisés (étape 3).
        onUndo={() => undefined}
        onRedo={() => undefined}
        canUndo={false}
        canRedo={false}
      />

      <View style={{ height: timelineHeight }}>
        <Timeline
          montage={montage}
          timeMs={timeMs}
          onScrubStart={onScrubStart}
          onScrub={onScrub}
          onScrubEnd={onScrubEnd}
          onTrimChange={onTrimChange}
          onAddClip={() => openSoon(fr.social.editsAddClip)}
        />
      </View>

      <ToolDock insetBottom={insets.bottom} onSelect={openTool} />

      <BottomSheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheetTitle}
        subtitle={sheetSubtitle}>
        {sheet?.kind === 'text' ? (
          <View style={styles.textSheet}>
            <TextInput
              value={montage.text?.text ?? ''}
              onChangeText={onTextChange}
              placeholder={fr.social.editsTextPlaceholder}
              placeholderTextColor={FeedSurface.onMediaFaint}
              multiline
              maxLength={MAX_OVERLAY_TEXT}
              selectionColor={FeedSurface.accent}
              style={styles.textInput}
              accessibilityLabel={fr.social.editsTextTitle}
            />
            {montage.text ? (
              <Pressable
                onPress={clearText}
                accessibilityRole="button"
                accessibilityLabel={fr.social.editsTextClear}
                style={({ pressed }) => [styles.textClear, pressed && styles.pressed]}>
                <ThemedText type="smallBold" style={styles.textClearLabel}>
                  {fr.social.editsTextClear}
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.sheetBody} />
        )}
      </BottomSheet>
    </View>
  );
}

/** Seek frame-accurate hors rendu : `player` est un objet natif. */
function seekExactly(player: VideoPlayer, secondsMs: number) {
  // eslint-disable-next-line react-hooks/immutability
  player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
  // eslint-disable-next-line react-hooks/immutability
  player.currentTime = secondsMs / 1000;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: FeedSurface.editorBackground },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.editorBackground,
    paddingHorizontal: Spacing.five,
  },
  stateText: { color: FeedSurface.onMediaSoft, textAlign: 'center' },
  sheetBody: { height: Spacing.four },
  /** Feuille « Texte » : le champ d'abord, l'action de retrait dessous. */
  textSheet: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.two },
  textInput: {
    ...Type.body,
    minHeight: Spacing.six,
    maxHeight: Spacing.six * 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.button,
    backgroundColor: FeedSurface.glass,
    color: FeedSurface.onMedia,
    textAlignVertical: 'top',
  },
  textClear: {
    minHeight: VideoEditorMetrics.sheetActionHeight,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: FeedSurface.onMediaFaint,
  },
  textClearLabel: { color: FeedSurface.onMediaSoft },
  pressed: { opacity: PressOpacity },
});