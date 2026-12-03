import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { EditorMetrics, FeedSurface, Radii } from '@/constants/theme';

import { clamp } from './edit-crop';

interface ValueSliderProps {
  /** Valeur affichée, dans `[min, max]`. */
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Libellé lu par le lecteur d'écran (nom du réglage). */
  accessibilityLabel: string;
  /** Pas du rapport à React : 1 pour un pourcentage. */
  step?: number;
  /** Curseur inerte (publication en cours, par exemple). */
  disabled?: boolean;
}

/**
 * Curseur horizontal des réglages photo, façon Instagram : le doigt saisit la
 * piste n'importe où, la poignée suit, la valeur ne remonte à React que
 * lorsqu'elle change d'un pas.
 *
 * Le geste vit sur le thread UI (Reanimated) : seul le pourcentage arrondi
 * traverse vers JS, jamais chaque image du doigt. Un curseur ne fait donc pas
 * re-rendre tout l'éditeur soixante fois par seconde.
 */
export function ValueSlider({
  value,
  min,
  max,
  onChange,
  accessibilityLabel,
  step = 1,
  disabled = false,
}: ValueSliderProps) {
  const span = Math.max(step, max - min);
  /** Largeur utile de la piste, mesurée : la poignée reste à l'intérieur. */
  const travel = useSharedValue(0);
  /** Position 0–1 de la poignée. */
  const ratio = useSharedValue(0);
  const dragging = useSharedValue(0);
  /**
   * Dernière valeur rapportée : évite de renvoyer à React la valeur qu'il vient
   * de nous donner (réinitialisation, changement de média) et de boucler.
   */
  const reported = useRef(value);

  useEffect(() => {
    if (dragging.value === 0) {
      ratio.value = clamp((value - min) / span, 0, 1);
      reported.current = value;
    }
    // `dragging` est une valeur partagée Reanimated : on ne veut surtout pas que
    // l'effet se rejoue quand elle change, seulement quand la valeur React change.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- voir ci-dessus
  }, [min, ratio, span, value]);

  const report = useCallback(
    (next: number) => {
      if (next === reported.current) {
        return;
      }
      reported.current = next;
      onChange(next);
    },
    [onChange],
  );

  // Seul le pas atteint traverse vers JS : un geste de 60 images ne produit donc
  // qu'une poignée de mises à jour d'état.
  useAnimatedReaction(
    () => Math.round((min + ratio.value * span) / step) * step,
    (current, previous) => {
      if (previous === null || current !== previous) {
        runOnJS(report)(clamp(current, min, max));
      }
    },
    [max, min, report, span, step],
  );

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(0)
    .onBegin((event) => {
      // Les callbacks du geste tournent sur le thread UI : ils écrivent les valeurs
      // partagées par nature, jamais l'état React.
      // eslint-disable-next-line react-hooks/immutability
      dragging.value = 1;
      if (travel.value > 0) {
        // eslint-disable-next-line react-hooks/immutability
        ratio.value = clamp((event.x - EditorMetrics.sliderKnob / 2) / travel.value, 0, 1);
      }
    })
    .onUpdate((event) => {
      if (travel.value > 0) {
        // eslint-disable-next-line react-hooks/immutability
        ratio.value = clamp((event.x - EditorMetrics.sliderKnob / 2) / travel.value, 0, 1);
      }
    })
    .onFinalize(() => {
      // eslint-disable-next-line react-hooks/immutability
      dragging.value = 0;
    });

  const fillStyle = useAnimatedStyle(() => ({ width: ratio.value * travel.value }));
  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ratio.value * travel.value }],
  }));

  const nudge = (direction: 1 | -1) => report(clamp(value + direction * step * 5, min, max));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.pressArea, disabled && styles.disabled]}
        onLayout={(event) => {
          travel.value = Math.max(0, event.nativeEvent.layout.width - EditorMetrics.sliderKnob);
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled }}
        accessibilityValue={{ min, max, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) =>
          nudge(event.nativeEvent.actionName === 'increment' ? 1 : -1)
        }>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, fillStyle]} />
        </View>
        <Animated.View style={[styles.knob, knobStyle]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  pressArea: {
    height: EditorMetrics.sliderTouchHeight,
    justifyContent: 'center',
  },
  track: {
    height: EditorMetrics.sliderTrackHeight,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.glass,
    overflow: 'hidden',
  },
  fill: {
    height: EditorMetrics.sliderTrackHeight,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.accent,
  },
  knob: {
    position: 'absolute',
    left: 0,
    width: EditorMetrics.sliderKnob,
    height: EditorMetrics.sliderKnob,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMedia,
  },
  disabled: { opacity: 0.45 },
});
