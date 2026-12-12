import { useEventListener } from 'expo';
import { router, useFocusEffect } from 'expo-router';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import {
  EditorMetrics,
  FeedSurface,
  PressOpacity,
  Radii,
  Spacing,
  VideoEditorMetrics,
} from '@/constants/theme';
import { usePlayerStatus } from '@/features/social/feed/pager/use-player-status';
import { clampTextScale } from '@/features/social/create/edit-text';
import { fr } from '@/i18n/fr';
import { consumePendingCreation, setPendingCreation } from '@/lib/pending-creation';
import type { PendingCreation } from '@/lib/pending-creation';
import { resolveMediaUrl } from '@/lib/media-url';
import { setPendingSound, takePendingSound } from '@/lib/pending-sound';
import { playSoundContinuously, stopSoundPreview } from '@/lib/sound-preview';
import type { Sound } from '@/lib/types';

import { loadDemoClipUri } from './demo-clip';
import { EditorTopBar } from './editor-top-bar';
import {
  canRedoHistory,
  canUndoHistory,
  clipAspect,
  clipFromAttachment,
  createHistory,
  createMontage,
  demoClip,
  dressMontageText,
  placedClips,
  playbackWindow,
  pushHistory,
  redoHistory,
  replacePresent,
  setClipDuration,
  setMontageText,
  setTrim,
  toMediaTextEdit,
  toMediaTrimEdit,
  trimOf,
  undoHistory,
  type Montage,
  type MontageHistory,
  type MontageTextDressing,
  type Trim,
  type VideoClip,
} from './montage';
import { PreviewStage } from './preview-stage';
import { TextSheet } from './text-sheet';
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

  // Historique annuler/rétablir : l'écran ne lit que le présent ; les
  // mutations d'auteur passent par pushHistory, la frappe continue et la
  // durée réelle par replacePresent (voir plus bas).
  const [history, setHistory] = useState<MontageHistory>(() =>
    createHistory(createMontage([clip], fr.social.editsTitle)),
  );
  const montage: Montage = history.present;
  const [durationMs, setDurationMs] = useState(clip.durationMs);
  const [size, setSize] = useState({ width: clip.width, height: clip.height });
  const [timeMs, setTimeMs] = useState(0);
  /**
   * Tête de lecture animée, en millisecondes du montage. Elle avance sur le
   * thread UI à chaque image quand la vidéo joue : l'animation du texte la
   * suit sans passer par un rendu React, donc sans à-coup à 10 Hz.
   */
  const playhead = useSharedValue(0);
  const playheadFrame = useFrameCallback((frame) => {
    'worklet';
    playhead.value += frame.timeSincePreviousFrame ?? 16;
  }, false);
  // Ouverture en pause, comme la capture : l'auteur choisit quand lire.
  const [playing, setPlaying] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [sheet, setSheet] = useState<EditorSheet | null>(null);
  // Piste musicale choisie dans la bibliothèque (route /sounds?pick=1) : elle
  // dépose son choix dans pending-sound, repris au retour — le même passage
  // que preview, aucun second système.
  const [sound, setSound] = useState<Sound | null>(null);
  const soundPickerRequested = useRef(false);
  // Rejoue l'animation du texte sur la scène à chaque choix du panneau Animation.
  const [animationReplayKey, setAnimationReplayKey] = useState(0);

  // Position choisie pendant le scrub : lue au relâchement, sans attendre un
  // rendu de React entre le geste et le seek.
  const scrubMs = useRef(0);
  // Frappe continue dans la feuille Texte : ses étapes se fusionnent dans
  // l'historique (voir onTextChange), comme un seul geste d'écriture.
  const lastActionWasText = useRef(false);

  const player = useVideoPlayer(clip.uri, (instance) => {
    instance.loop = true;
    // 10 Hz : la tête de lecture suit le doigt et le timecode reste lisible,
    // sans un rendu par image.
    instance.timeUpdateEventInterval = 0.1;
  });
  const { status } = usePlayerStatus(player);

  // Dimensions et durée réelles, une fois la source chargée. Le sélecteur peut
  // se tromper sur un fichier exotique ; un rush de démo n'annonce rien.
  useEventListener(player, 'sourceLoad', ({ availableVideoTracks, duration }) => {
    const track = availableVideoTracks[0]?.size;
    if (track && track.width > 0 && track.height > 0) {
      setSize({ width: track.width, height: track.height });
    }
    // La durée fiable est celle de l'événement : la propriété du lecteur vaut
    // encore 0 à cet instant sur un rush sans métadonnées (démo, fichier
    // exotique), et la fenêtre resterait bloquée à son minimum initial.
    if (duration > 0) {
      setDurationMs(Math.round(duration * 1000));
    }
  });

  // La durée réelle remplace l'estimation, pendant le rendu (état dérivé) : une
  // coupe « entière » doit s'étendre au vrai rush sans passer par un effet.
  if (durationMs > 0 && montage.clips[0]?.durationMs !== durationMs) {
    // Pas une action de l'auteur : remplacer le présent sans créer d'étape,
    // sinon le premier annuler effacerait la durée réelle du rush.
    setHistory((current) =>
      replacePresent(current, setClipDuration(current.present, clip.id, durationMs)),
    );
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
      // eslint-disable-next-line react-hooks/immutability -- horloge Reanimated
      playhead.value = 0;
      setTimeMs(0);
      return;
    }
    const relative = Math.min(
      Math.max(Math.round(positionMs) - clipWindow.startMs, 0),
      clipWindow.durationMs,
    );
    // L'horloge de l'animation avance par image ; on ne la recale que si elle
    // s'éloigne vraiment de la vidéo, sinon chaque rapport à 10 Hz ferait
    // sauter le texte.
    if (Math.abs(playhead.value - relative) > 250) {
      playhead.value = relative;
    }
    setTimeMs(relative);
  });

  // Démarrage dans la fenêtre : un extrait qui commence à 5 s ne montre jamais
  // les cinq premières secondes du fichier, même à la première lecture.
  const startedInWindow = useRef(false);
  useEventListener(player, 'statusChange', ({ status: next }) => {
    if (next !== 'readyToPlay') {
      return;
    }
    // Repli pour la durée : le payload de sourceLoad la porte d'habitude, mais
    // il peut arriver à 0 selon la cadence native — à readyToPlay, la
    // propriété du lecteur est définitive. Même garde de rendu qu'en sourceLoad.
    const seconds = player.duration;
    if (seconds > 0) {
      setDurationMs(Math.round(seconds * 1000));
    }
    if (startedInWindow.current) {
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
    playheadFrame.setActive(playing);
  }, [playing, player, playheadFrame]);

  useEffect(() => () => player.pause(), [player]);

  // La piste choisie tient lieu de bande-son, comme dans preview : le rush est
  // muet et la piste joue en boucle tant que la lecture tourne. Boucle
  // indépendante de la tête de lecture (même aperçu que preview) ; le point
  // de départ de l'extrait se règle dans preview (SoundTrimSheet).
  useEffect(() => {
    // Le lecteur est un objet natif : le muter est son API, comme seekExactly.
    // eslint-disable-next-line react-hooks/immutability
    player.muted = sound !== null;
  }, [player, sound]);

  const previewUrl = resolveMediaUrl(sound?.audioUrl ?? null);
  useEffect(() => {
    if (!sound || !previewUrl || !playing) {
      return;
    }
    void playSoundContinuously('editor-sound-preview', previewUrl, sound.durationMs ?? 0, 0);
    return () => stopSoundPreview();
  }, [playing, previewUrl, sound]);

  const onScrubStart = useCallback(() => {
    setScrubbing(true);
    setPlaying(false);
  }, []);

  const onScrub = useCallback(
    (ms: number) => {
      scrubMs.current = ms;
      // eslint-disable-next-line react-hooks/immutability -- horloge Reanimated
      playhead.value = ms;
      setTimeMs(ms);
    },
    [playhead],
  );

  const onScrubEnd = useCallback(() => {
    const ms = Math.min(Math.max(scrubMs.current, 0), clipWindow.durationMs);
    seekExactly(player, clipWindow.startMs + ms);
    // eslint-disable-next-line react-hooks/immutability -- horloge Reanimated
    playhead.value = ms;
    setTimeMs(ms);
    setScrubbing(false);
    setPlaying(true);
  }, [clipWindow.durationMs, clipWindow.startMs, player, playhead]);

  // Découpe : la fenêtre est validée au relâchement de la poignée, puis la
  // lecture reprend au début de la nouvelle fenêtre.
  const onTrimChange = useCallback(
    (next: Trim) => {
      lastActionWasText.current = false;
      setHistory((current) => pushHistory(current, setTrim(current.present, clip.id, next)));
      seekExactly(player, next.startMs);
      // eslint-disable-next-line react-hooks/immutability -- horloge Reanimated
      playhead.value = 0;
      setTimeMs(0);
      setScrubbing(false);
      setPlaying(true);
    },
    [clip.id, player, playhead],
  );

  const openSoundPicker = useCallback(() => {
    soundPickerRequested.current = true;
    router.push({ pathname: '/sounds', params: { pick: '1' } });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!soundPickerRequested.current) {
        return;
      }
      soundPickerRequested.current = false;
      const picked = takePendingSound();
      if (picked) {
        setSound(picked);
      }
    }, []),
  );

  const removeSound = useCallback(() => setSound(null), []);

  // Ouvrir l'édition du texte, façon capture : la lecture se met en pause et
  // l'écran bascule en mode édition (voir le rendu conditionnel plus bas).
  const openTextSheet = useCallback(() => {
    setPlaying(false);
    setSheet({ kind: 'text' });
  }, []);

  const closeTextSheet = useCallback(() => {
    Keyboard.dismiss();
    setSheet(null);
  }, []);

  // Retour Android pendant l'édition du texte : fermer l'édition d'abord,
  // comme « Terminé », pas quitter l'éditeur.
  const editingTextForBack = sheet?.kind === 'text';
  useEffect(() => {
    if (!editingTextForBack) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeTextSheet();
      return true;
    });
    return () => subscription.remove();
  }, [editingTextForBack, closeTextSheet]);

  const openSoon = useCallback((title: string) => {
    setSheet({ kind: 'soon', title });
  }, []);

  // Texte et Audio sont branchés (feuille de texte, bibliothèque musicale) ;
  // les autres outils annoncent leur étape au lieu de ne rien faire.
  const openTool = useCallback(
    (tool: { key: ToolKey; label: string }) => {
      if (tool.key === 'text') {
        openTextSheet();
      } else if (tool.key === 'audio') {
        openSoundPicker();
      } else {
        setSheet({ kind: 'soon', title: tool.label });
      }
    },
    [openSoundPicker, openTextSheet],
  );

  const onTextChange = useCallback((value: string) => {
    // Frappe continue : une seule étape pour toute la saisie, révisée en
    // place tant que l'auteur tape (voir replacePresent dans montage.ts).
    const merge = lastActionWasText.current;
    lastActionWasText.current = true;
    setHistory((current) =>
      merge
        ? replacePresent(current, setMontageText(current.present, value))
        : pushHistory(current, setMontageText(current.present, value)),
    );
  }, []);

  // Les habillages (police, couleur, style, alignement, taille) passent par le
  // même point : une seule règle, donc un seul rendu possible.
  const dressText = useCallback((patch: MontageTextDressing) => {
    lastActionWasText.current = false;
    setHistory((current) => pushHistory(current, dressMontageText(current.present, patch)));
  }, []);

  /**
   * Réglages de temps de l'animation (boucle, durée, début, fin) : un geste
   * continu de curseur se fusionne en une seule étape d'historique, comme la
   * frappe du texte.
   */
  const dressTextTiming = useCallback((patch: MontageTextDressing) => {
    const merge = lastActionWasText.current;
    lastActionWasText.current = true;
    setHistory((current) =>
      merge
        ? replacePresent(current, dressMontageText(current.present, patch))
        : pushHistory(current, dressMontageText(current.present, patch)),
    );
  }, []);

  const onAnimationPreset = useCallback(
    (id: string | null) => {
      lastActionWasText.current = false;
      setAnimationReplayKey((key) => key + 1);
      setHistory((current) =>
        pushHistory(current, dressMontageText(current.present, { animation: id })),
      );
      if (id !== null) {
        // L'animation suit la lecture : pour la voir tout de suite, on ramène
        // la tête de lecture au début de la fenêtre du texte et on joue.
        const startMs = montage.text?.startMs ?? 0;
        seekExactly(player, clipWindow.startMs + startMs);
        // eslint-disable-next-line react-hooks/immutability -- horloge Reanimated
        playhead.value = startMs;
        setTimeMs(startMs);
        setPlaying(true);
      }
    },
    [clipWindow.startMs, montage.text?.startMs, player, playhead],
  );

  // Une seule bascule, partagée par la scène et le transport : les deux boutons
  // lisent le même état et ne peuvent pas se contredire.
  const togglePlay = useCallback(() => setPlaying((value) => !value), []);

  const onUndo = useCallback(() => {
    lastActionWasText.current = false;
    setHistory(undoHistory);
  }, []);

  const onRedo = useCallback(() => {
    lastActionWasText.current = false;
    setHistory(redoHistory);
  }, []);

  // Aperçu d'un geste en cours (pincement, curseur de taille) : le présent
  // bouge sans créer d'étape — l'étape naît au relâchement (commit).
  const dressTextPreview = useCallback((patch: MontageTextDressing) => {
    lastActionWasText.current = false;
    setHistory((current) => replacePresent(current, dressMontageText(current.present, patch)));
  }, []);

  const textScalePercent = Math.round(
    (montage.text?.scale ?? EditorMetrics.textOverlayRatio) * 100,
  );
  const applyScalePercent = useCallback((percent: number, commit: boolean) => {
    const patch: MontageTextDressing = {
      scale:
        percent === Math.round(EditorMetrics.textOverlayRatio * 100)
          ? null
          : clampTextScale(percent / 100, EditorMetrics),
    };
    lastActionWasText.current = false;
    setHistory((current) =>
      commit
        ? pushHistory(current, dressMontageText(current.present, patch))
        : replacePresent(current, dressMontageText(current.present, patch)),
    );
  }, []);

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
      // La piste choisie dans l'éditeur : preview la reprend et y règle son
      // point de départ. Null efface tout passage précédent.
      setPendingSound(sound);
    }
    router.push('/create/preview');
  }, [clip.id, creation, demo, durationMs, montage, sound]);

  const timelineHeight =
    VideoEditorMetrics.summaryHeight +
    VideoEditorMetrics.rulerHeight +
    VideoEditorMetrics.clipHeight +
    2 * VideoEditorMetrics.trackHeight +
    3 * VideoEditorMetrics.trackGap +
    Spacing.two;

  const sheetTitle =
    sheet === null ? undefined : sheet.kind === 'text' ? fr.social.editsTextTitle : sheet.title;
  const sheetSubtitle =
    sheet === null
      ? undefined
      : sheet.kind === 'text'
        ? fr.social.editsTextHint
        : fr.social.editsSoon;

  // Mode édition du texte, comme la capture : plein écran sur la scène, le
  // reste de l'éditeur disparaît et la feuille est intégrée à l'écran (pas de
  // fenêtre modale : les gestes sur le texte doivent traverser).
  const editingText = sheet?.kind === 'text';

  return (
    <View style={styles.screen}>
      {editingText ? null : (
        <EditorTopBar
          name={montage.name}
          insetTop={insets.top}
          demo={demo}
          onClose={() => router.back()}
          onNext={goNext}
        />
      )}

      <PreviewStage
        player={player}
        aspect={clipAspect(size.width, size.height)}
        playing={playing}
        loading={status === 'loading'}
        text={montage.text}
        onTogglePlay={togglePlay}
        editing={editingText}
        onTextPress={openTextSheet}
        onTextPreview={dressTextPreview}
        onTextCommit={dressText}
        textScalePercent={textScalePercent}
        onScalePercentPreview={(percent) => applyScalePercent(percent, false)}
        onScalePercentCommit={(percent) => applyScalePercent(percent, true)}
        animationReplayKey={animationReplayKey}
        playheadMs={playhead}
      />

      {editingText ? (
        <Pressable
          onPress={closeTextSheet}
          hitSlop={Spacing.two}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsTextDone}
          style={({ pressed }) => [
            styles.textDone,
            { top: insets.top + Spacing.two, right: Spacing.three },
            pressed && styles.textPressed,
          ]}>
          <ThemedText type="smallBold" style={styles.textDoneLabel}>
            {fr.social.editsTextDone}
          </ThemedText>
        </Pressable>
      ) : null}

      {editingText ? null : (
        <>
          <TransportBar
            playing={playing}
            timeMs={timeMs}
            totalMs={clipWindow.durationMs}
            onTogglePlay={togglePlay}
            onEffect={() => openSoon(fr.social.editsEffect)}
            onUndo={onUndo}
            onRedo={onRedo}
            canUndo={canUndoHistory(history)}
            canRedo={canRedoHistory(history)}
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
              soundLabel={
                sound ? (sound.artist ? `${sound.title} · ${sound.artist}` : sound.title) : null
              }
              onPressMusic={openSoundPicker}
              onPressText={openTextSheet}
              onRemoveSound={sound ? removeSound : null}
            />
          </View>

          <ToolDock insetBottom={insets.bottom} onSelect={openTool} />
        </>
      )}

      {editingText ? (
        // Feuille intégrée, pas de fenêtre modale : une Modal Android avale
        // les touches hors feuille et le texte ne pourrait pas être glissé.
        <KeyboardAvoidingView
          behavior="padding"
          pointerEvents="box-none"
          style={styles.textSheetAvoid}>
          <View style={[styles.textSheet, { paddingBottom: insets.bottom + Spacing.two }]}>
            <View style={styles.textSheetHandle} />
            <TextSheet
              text={montage.text}
              onTextChange={onTextChange}
              onDress={dressText}
              onAnimationPreset={onAnimationPreset}
              onTiming={dressTextTiming}
              playheadMs={timeMs}
              clipDurationMs={clipWindow.durationMs}
            />
          </View>
        </KeyboardAvoidingView>
      ) : (
        <BottomSheet
          visible={sheet !== null}
          onClose={closeTextSheet}
          title={sheetTitle}
          subtitle={sheetSubtitle}>
          <View style={styles.sheetBody} />
        </BottomSheet>
      )}
    </View>
  );
}

/** Seek frame-accurate hors rendu : `player` est un objet natif. */
function seekExactly(player: VideoPlayer, secondsMs: number) {
  player.seekTolerance = { toleranceBefore: 0, toleranceAfter: 0 };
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
  textDone: {
    position: 'absolute',
    zIndex: 1,
  },
  textDoneLabel: { color: FeedSurface.onMedia },
  textPressed: { opacity: PressOpacity },
  textSheetAvoid: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  textSheet: {
    backgroundColor: FeedSurface.editorTabBar,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
  },
  textSheetHandle: {
    alignSelf: 'center',
    width: Spacing.six,
    height: Spacing.half,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMediaFaint,
    marginVertical: Spacing.two,
  },
});