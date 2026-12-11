import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { EditorMetrics, FeedSurface, Radii } from '@/constants/theme';
import {
  clampTextScale,
  textScaleFromDrag,
  textScaleToProgress,
  type OverlayTextTheme,
} from '@/features/social/create/edit-text';
import { fr } from '@/i18n/fr';

/**
 * Barre verticale de redimensionnement du texte, comme l'outil « Texte »
 * d'Instagram.
 *
 * Trois traits de comportement, tous voulus :
 *
 * 1. **Un coin, pas un trait** : épaisse en haut, fine en bas. La forme dit le
 *    geste — vers le haut le texte grandit, vers le bas il rétrécit — avant
 *    même la première manipulation.
 * 2. **Rangée contre la bordure** : au repos, une partie de la barre reste hors
 *    de l'écran. Elle glisse entièrement dedans au premier contact, puis se
 *    range seule après quelques secondes sans toucher : elle ne mange pas
 *    l'image et ne gêne pas la lecture.
 * 3. **Utilisable clavier ouvert** : écrire et régler la taille ne s'excluent
 *    pas. Le doigt qui glisse sur la barre fait suivre le texte en direct, y
 *    compris quand la moitié de l'écran est au clavier.
 *
 * Le curseur se dessine à partir de l'échelle reçue, jamais d'un état interne :
 * la taille du texte et la position du curseur ne peuvent pas diverger.
 */
export function TextSizeBar({
  scale,
  areaHeight,
  onScaleChange,
}: {
  /** Échelle courante, en fraction de la largeur du média. */
  scale: number;
  /** Hauteur de la zone média : la course de la barre en dérive. */
  areaHeight: number;
  /** Appelé pendant le glissement — l'aperçu suit en direct. */
  onScaleChange: (next: number) => void;
}) {
  const trackHeight = Math.max(
    EditorMetrics.textSizeKnobSize * 2,
    Math.round(areaHeight * EditorMetrics.textSizeBarHeightRatio),
  );
  // Course utile : le curseur ne doit pas sortir de la barre à ses extrémités.
  const travel = Math.max(1, trackHeight - EditorMetrics.textSizeKnobSize);

  const [dragging, setDragging] = useState(false);
  // 0 = rangée contre la bordure, 1 = entièrement dans l'écran.
  const slide = useMemo(() => new Animated.Value(0), []);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Le geste part de l'échelle affichée au moment où le doigt se pose : sans
  // cela, chaque mouvement repartirait de zéro et le curseur sauterait.
  const startScale = useRef(scale);
  const startY = useRef(0);
  // Une seule mise à jour par image : sur un appareil modeste, une écriture
  // d'état par événement de mouvement rendrait le glissement saccadé.
  const pending = useRef<number | null>(null);
  const frame = useRef<number | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current !== null) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const tuck = useCallback(() => {
    clearHideTimer();
    Animated.timing(slide, {
      toValue: 0,
      duration: EditorMetrics.textSizeBarSlideDuration,
      useNativeDriver: true,
    }).start();
  }, [clearHideTimer, slide]);

  /** Sort la barre et repousse son rangement : chaque contact la garde ouverte. */
  const reveal = useCallback(() => {
    clearHideTimer();
    Animated.timing(slide, {
      toValue: 1,
      duration: EditorMetrics.textSizeBarSlideDuration,
      useNativeDriver: true,
    }).start();
    hideTimer.current = setTimeout(tuck, EditorMetrics.textSizeBarHideDelay);
  }, [clearHideTimer, slide, tuck]);

  // Un écran quitté ne doit pas laisser de minuterie derrière lui.
  useEffect(() => clearHideTimer, [clearHideTimer]);

  const flush = useCallback(() => {
    frame.current = null;
    if (pending.current !== null) {
      onScaleChange(pending.current);
      pending.current = null;
    }
  }, [onScaleChange]);

  const schedule = useCallback(
    (next: number) => {
      pending.current = next;
      if (frame.current === null) {
        frame.current = requestAnimationFrame(flush);
      }
    },
    [flush],
  );

  // Les refs ci-dessus ne sont lues que dans des callbacks de geste (doigt posé,
  // déplacé, relâché), jamais pendant le rendu : la règle React Compiler est
  // trop large ici, comme pour `value-slider.tsx`.
  /* eslint-disable react-hooks/refs */
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Le média n'est pas déplaçable : la barre garde la priorité du geste.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          startScale.current = scale;
          startY.current = event.nativeEvent.pageY;
          setDragging(true);
          reveal();
        },
        onPanResponderMove: (event) => {
          const dragUp = startY.current - event.nativeEvent.pageY;
          schedule(
            textScaleFromDrag(
              startScale.current,
              dragUp,
              travel,
              EditorMetrics as OverlayTextTheme,
            ),
          );
        },
        onPanResponderRelease: () => {
          setDragging(false);
          if (frame.current !== null) {
            cancelAnimationFrame(frame.current);
            frame.current = null;
          }
          flush();
          reveal();
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          if (frame.current !== null) {
            cancelAnimationFrame(frame.current);
            frame.current = null;
          }
          flush();
          reveal();
        },
      }),
    [flush, reveal, scale, schedule, travel],
  );
  /* eslint-enable react-hooks/refs */

  const progress = textScaleToProgress(clampTextScale(scale, EditorMetrics), EditorMetrics);
  const knobCentre = EditorMetrics.textSizeKnobSize / 2 + (1 - progress) * travel;

  const translateX = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [-EditorMetrics.textSizeBarTuck, EditorMetrics.textSizeBarInset],
  });

  return (
    <Animated.View
      style={[
        styles.root,
        { height: trackHeight, transform: [{ translateX }] },
      ]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={fr.social.editTextSize}
      accessibilityHint={fr.social.editTextSizeHint}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => {
        const span = EditorMetrics.textScaleMax - EditorMetrics.textScaleMin;
        const step = span / 10;
        reveal();
        onScaleChange(
          clampTextScale(
            event.nativeEvent.actionName === 'increment' ? scale + step : scale - step,
            EditorMetrics,
          ),
        );
      }}>
      {/* Le coin : large en haut, fin en bas. Les coins arrondis viennent du
          `stroke` de même couleur que le remplissage. */}
      <Svg
        width={EditorMetrics.textSizeBarTopWidth}
        height={trackHeight}
        style={styles.track}
        pointerEvents="none">
        <Path
          d={wedgePath(trackHeight)}
          fill={FeedSurface.textSizeBarFill}
          stroke={FeedSurface.textSizeBarFill}
          strokeWidth={0.8}
          strokeLinejoin="round"
        />
      </Svg>
      {/* Zone de préhension : toute la hauteur de la barre, plus large que le
          trait pour rester attrapable même rangée contre la bordure. */}
      <View
        {...responder.panHandlers}
        style={[styles.grab, { height: trackHeight }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      {/* Curseur : grossit pendant le glissement, sans changer de position. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.knob,
          {
            top: knobCentre - EditorMetrics.textSizeKnobSize / 2,
            transform: [{ scale: dragging ? EditorMetrics.textSizeKnobActiveScale : 1 }],
          },
        ]}
      />
    </Animated.View>
  );
}

/**
 * Chemin du coin, dessiné dans la largeur du haut : sommets arrondis par le
 * `strokeLinejoin` du path, donc pas de calcul d'arc ici.
 */
function wedgePath(height: number): string {
  const topHalf = EditorMetrics.textSizeBarTopWidth / 2;
  const bottomHalf = EditorMetrics.textSizeBarBottomWidth / 2;
  return [
    `M ${topHalf} 0`,
    `L ${EditorMetrics.textSizeBarTopWidth} 0`,
    `L ${topHalf + bottomHalf} ${height}`,
    `L ${topHalf - bottomHalf} ${height}`,
    'Z',
  ].join(' ');
}

const styles = StyleSheet.create({
  root: {
    width: EditorMetrics.textSizeKnobSize,
    justifyContent: 'center',
  },
  /** Le coin est centré dans la largeur du curseur. */
  track: {
    position: 'absolute',
    top: 0,
    left: (EditorMetrics.textSizeKnobSize - EditorMetrics.textSizeBarTopWidth) / 2,
  },
  /** Cible de glissement : toute la hauteur de la barre. */
  grab: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  knob: {
    position: 'absolute',
    left: 0,
    width: EditorMetrics.textSizeKnobSize,
    height: EditorMetrics.textSizeKnobSize,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMedia,
  },
});
