import { useEventListener } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import { FeedSurface, Spacing, VideoEditorMetrics } from '@/constants/theme';
import { usePlayerStatus } from '@/features/social/feed/pager/use-player-status';
import { fr } from '@/i18n/fr';
import { consumePendingCreation, setPendingCreation } from '@/lib/pending-creation';
import type { PendingCreation } from '@/lib/pending-creation';

import { demoClip, loadDemoClipUri } from './demo-clip';
import { EditorTopBar } from './editor-top-bar';
import {
  clipAspect,
  clipFromAttachment,
  createMontage,
  setClipDuration,
  type Montage,
  type VideoClip,
} from './montage';
import { PreviewStage } from './preview-stage';
import { Timeline } from './timeline';
import { ToolDock } from './tool-dock';
import { TransportBar } from './transport-bar';

/**
 * Éditeur vidéo façon « Edits » d'Instagram (étape 0-1 du plan
 * `docs/PLAN-EDITEUR-VIDEO.md`).
 *
 * La vidéo choisie occupe la scène, la timeline la suit au millimètre et les
 * outils attendent leur étape. Rien n'est envoyé au serveur : à la sortie, la
 * création en attente repart intacte vers l'aperçu de publication, comme avant.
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
  const [sheet, setSheet] = useState<{ title: string; body: string } | null>(null);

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

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (!scrubbing) {
      setTimeMs(Math.round(currentTime * 1000));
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
    const ms = scrubMs.current;
    seekExactly(player, ms);
    setTimeMs(ms);
    setScrubbing(false);
    setPlaying(true);
  }, [player]);

  const openSheet = useCallback((title: string) => {
    setSheet({ title, body: fr.social.editsSoon });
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
      setPendingCreation(creation);
    }
    router.push('/create/preview');
  }, [creation, demo]);

  const timelineHeight =
    VideoEditorMetrics.summaryHeight +
    VideoEditorMetrics.rulerHeight +
    VideoEditorMetrics.clipHeight +
    3 * VideoEditorMetrics.trackHeight +
    4 * VideoEditorMetrics.trackGap +
    Spacing.two;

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
        onTogglePlay={togglePlay}
      />

      <TransportBar
        playing={playing}
        timeMs={timeMs}
        totalMs={durationMs}
        onTogglePlay={togglePlay}
        onEffect={() => openSheet(fr.social.editsEffect)}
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
          onAddClip={() => openSheet(fr.social.editsAddClip)}
        />
      </View>

      <ToolDock insetBottom={insets.bottom} onSelect={openSheet} />

      <BottomSheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet?.title}
        subtitle={sheet?.body}>
        <View style={styles.sheetBody} />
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
});