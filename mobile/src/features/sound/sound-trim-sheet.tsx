import { useCallback, useEffect, useMemo } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import { FeedMetrics, FeedSurface, Radii, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { previewSoundFrom, stopSoundPreview } from '@/lib/sound-preview';

/** Format `m:ss` d'une durée en millisecondes. */
export function formatSoundTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Bornage 0..1. */
function clamp01(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/** Identifiant de l'écoute de la feuille : distinct de celle de la bibliothèque. */
const TRIM_PREVIEW_ID = 'sound-trim-preview';

interface SoundTrimSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Point de départ actuel de l'extrait, en millisecondes. */
  startMs: number;
  /** Durée du morceau, en millisecondes. `null` si elle est inconnue. */
  durationMs: number | null;
  /** Piste à écouter pendant le choix ; `null` tant qu'elle n'est pas prête. */
  audioUrl: string | null;
  /** Point de départ choisi, en millisecondes. */
  onChange: (startMs: number) => void;
  onValidate: () => void;
}

/** Intervalle minimal entre deux écoutes pendant le glissement, en millisecondes. */
const PREVIEW_THROTTLE_MS = 350;

/**
 * Feuille « Choisir l'extrait » : place le point de départ de la piste
 * reprise dans une vidéo. On y déplace une poignée le long du morceau ; la
 * partie déjà derrière elle est plus claire, et on entend l'extrait depuis le
 * point choisi.
 */
export function SoundTrimSheet({
  visible,
  onClose,
  startMs,
  durationMs,
  audioUrl,
  onChange,
  onValidate,
}: SoundTrimSheetProps) {
  const theme = useTheme();
  const total = durationMs && durationMs > 0 ? durationMs : 0;

  // Toute la géométrie vit dans des valeurs partagées Reanimated : un
  // glissement ne provoque aucun rendu React.
  const width = useSharedValue(0);
  const position = useSharedValue(0);
  useEffect(() => {
    position.value = total > 0 ? clamp01(startMs / total) : 0;
  }, [position, startMs, total]);

  /**
   * Écoute l'extrait depuis un point. Pendant un glissement, la lecture ne
   * redémarre qu'au plus toutes les `PREVIEW_THROTTLE_MS` : recréer un lecteur
   * natif à chaque pixel est coûteux et inaudible. Le dernier point posé est
   * toujours joué, sinon on n'entendrait pas l'endroit où l'on s'arrête.
   *
   * Fermeture `useMemo` plutôt que `useRef` : `seek` est appelée depuis un
   * worklet de geste, qui ne peut pas lire de ref (même motif que `timerBox`
   * dans `progress-bar.tsx`).
   */
  const listener = useMemo(() => {
    const box = {
      lastAt: 0,
      timer: null as ReturnType<typeof setTimeout> | null,
      /** Dernière demande retenue : jouée à échéance du délai. */
      pending: null as (() => void) | null,
    };
    return {
      /** Relance l'écoute si le délai est écoulé, sinon retient la demande. */
      play(run: () => void) {
        const wait = PREVIEW_THROTTLE_MS - (Date.now() - box.lastAt);
        if (wait <= 0) {
          box.lastAt = Date.now();
          run();
          return;
        }
        // Le prochain appel dans le délai remplace celui-ci : dernier gagnant.
        box.pending = run;
        box.timer ??= setTimeout(() => {
          box.timer = null;
          box.lastAt = Date.now();
          const next = box.pending;
          box.pending = null;
          next?.();
        }, wait);
      },
      release() {
        if (box.timer !== null) {
          clearTimeout(box.timer);
          box.timer = null;
        }
        box.pending = null;
      },
    };
  }, []);

  // Écoute depuis un point, en suivant l'espacement.
  const listen = useCallback(
    (atMs: number) => {
      if (!visible || !audioUrl) {
        return;
      }
      listener.play(() => void previewSoundFrom(TRIM_PREVIEW_ID, audioUrl, total, atMs));
    },
    [audioUrl, listener, total, visible],
  );

  const seek = useCallback(
    (ratio: number) => {
      const atMs = Math.round(clamp01(ratio) * total);
      onChange(atMs);
      listen(atMs);
    },
    [listen, onChange, total],
  );

  // Le démontage ne doit pas laisser un délai d'écoute pendre.
  useEffect(() => () => listener.release(), [listener]);

  const pan = Gesture.Pan()
    // Le doigt peut partir de n'importe où sur la piste : la poignée y saute.
    .minDistance(0)
    .onBegin((event) => {
      // eslint-disable-next-line react-hooks/immutability
      position.value = clamp01(event.x / Math.max(1, width.value));
      runOnJS(seek)(position.value);
    })
    .onUpdate((event) => {
      // eslint-disable-next-line react-hooks/immutability
      position.value = clamp01(event.x / Math.max(1, width.value));
      runOnJS(seek)(position.value);
    });

  // À la fermeture, l'écoute de la feuille cède la place à l'aperçu de la
  // publication : on ne laisse pas un lecteur d'extrait tourner derrière.
  useEffect(() => {
    if (!visible) {
      stopSoundPreview();
    }
  }, [visible]);

  const handleStyle = useAnimatedStyle(() => ({
    left: position.value * (width.value - Spacing.soundTrimHandle),
  }));
  const playedStyle = useAnimatedStyle(() => ({
    width: position.value * width.value,
  }));

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={fr.sound.trimTitle}
      footer={
        <Pressable
          onPress={onValidate}
          accessibilityRole="button"
          accessibilityLabel={fr.sound.trimValidate}
          style={[styles.validate, { backgroundColor: theme.accent }]}>
          <ThemedText style={[Type.smallBold, { color: theme.onAccent }]}>
            {fr.sound.trimValidate}
          </ThemedText>
        </Pressable>
      }>
      <View style={styles.row}>
        <ThemedText type="small" themeColor="textSecondary">
          {fr.sound.trimStartsAt(formatSoundTime(startMs))}
        </ThemedText>
        {total > 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            {formatSoundTime(total)}
          </ThemedText>
        ) : null}
      </View>

      <View
        style={styles.trackRow}
        onLayout={(event: LayoutChangeEvent) => {
          width.value = event.nativeEvent.layout.width;
        }}>
        <GestureDetector gesture={pan}>
          <Animated.View style={styles.track}>
            <Animated.View style={[styles.played, playedStyle]} />
            <Animated.View style={[styles.handle, handleStyle]}>
              <View style={[styles.handleBar, { backgroundColor: FeedSurface.soundTrimHandle }]} />
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>

      <ThemedText type="caption" themeColor="textSecondary" style={styles.hint}>
        {fr.sound.trimHint}
      </ThemedText>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
  },
  trackRow: {
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  // La piste remplit la largeur : le doigt vise n'importe où sur sa hauteur.
  track: {
    height: Spacing.soundTrimTrack,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.soundTrimTrack,
    justifyContent: 'center',
    overflow: 'visible',
  },
  // Partie du morceau déjà derrière le point de départ.
  played: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.soundTrimPlayed,
  },
  // Chaque moitié de la poignée est une large zone tactile autour d'un trait fin.
  handle: {
    position: 'absolute',
    top: -Spacing.soundTrimHandleOverhang,
    bottom: -Spacing.soundTrimHandleOverhang,
    width: Spacing.soundTrimHandle,
    alignItems: 'center',
  },
  handleBar: {
    flex: 1,
    width: Spacing.soundTrimHandle,
    borderRadius: Radii.full,
  },
  validate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.threeHalf,
    borderRadius: Radii.button,
    minHeight: FeedMetrics.touchTarget,
  },
  hint: {
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    textAlign: 'center',
  },
} as const);
