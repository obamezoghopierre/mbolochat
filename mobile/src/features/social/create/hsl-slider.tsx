import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { EditorMetrics, FeedSurface, Radii, Spacing } from '@/constants/theme';
import { ThemedText } from '@/components/themed-text';

/** Un point d'arrêt du dégradé de la piste, de 0 (gauche) à 1 (droite). */
export interface GradientStop {
  offset: number;
  color: string;
}

/**
 * Curseur horizontal à dégradé, pour la couleur du texte : teinte arc-en-ciel,
 * saturation du gris au vif, luminosité du noir au blanc.
 *
 * Le doigt saisit la piste n'importe où, la poignée suit, et seule la valeur
 * arrondie remonte à React — jamais chaque image du geste. Un glissement de
 * teinte ne fait donc pas re-rendre l'éditeur soixante fois par seconde : le
 * texte suit en direct sans saccade.
 */
export function HslSlider({
  label,
  value,
  max,
  stops,
  onChange,
  accessibilityLabel,
}: {
  label: string;
  /** Valeur courante, dans `[0, max]`. */
  value: number;
  max: number;
  /** Dégradé de la piste, dans l'ordre gauche → droite. */
  stops: readonly GradientStop[];
  onChange: (next: number) => void;
  /** Libellé complet pour les lecteurs d'écran. */
  accessibilityLabel: string;
}) {
  /** Largeur utile de la piste, mesurée : la poignée reste à l'intérieur. */
  const travel = useSharedValue(0);
  const ratio = useSharedValue(max > 0 ? value / max : 0);
  const dragging = useSharedValue(0);
  const [trackWidth, setTrackWidth] = useState(0);

  // Une seule mise à jour par image : sur un appareil modeste, une écriture
  // d'état par événement rendrait le glissement saccadé.
  const pending = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const flush = useCallback(() => {
    frame.current = null;
    if (pending.current !== null) {
      onChange(pending.current);
      pending.current = null;
    }
  }, [onChange]);
  const schedule = useCallback(
    (next: number) => {
      pending.current = next;
      if (frame.current === null) {
        frame.current = requestAnimationFrame(flush);
      }
    },
    [flush],
  );

  // La valeur venue de React (autre couleur choisie, autre média) replace la
  // poignée — sauf pendant un glissement, où c'est le doigt qui commande.
  useEffect(() => {
    if (dragging.value === 0 && max > 0) {
      ratio.value = Math.min(1, Math.max(0, value / max));
    }
    // `dragging` est une valeur partagée : l'effet ne doit se rejouer que quand
    // la valeur React change, pas à chaque image du geste.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- voir ci-dessus
  }, [value, max]);

  // Les valeurs partagées ci-dessous ne sont écrites que dans les callbacks de
  // geste (thread UI), jamais pendant le rendu : la règle React Compiler est
  // trop large ici, comme dans `value-slider.tsx`.
  /* eslint-disable react-hooks/immutability, react-hooks/refs */
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .onBegin((event) => {
          dragging.value = 1;
          if (travel.value > 0) {
            ratio.value = Math.min(1, Math.max(0, (event.x - EditorMetrics.hslThumbSize / 2) / travel.value));
          }
        })
        .onUpdate((event) => {
          if (travel.value > 0) {
            const next = Math.min(
              1,
              Math.max(0, (event.x - EditorMetrics.hslThumbSize / 2) / travel.value),
            );
            ratio.value = next;
            runOnJS(schedule)(Math.round(next * max));
          }
        })
        .onFinalize(() => {
          dragging.value = 0;
        }),
    [dragging, max, ratio, schedule, travel],
  );


  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: ratio.value * travel.value }],
  }));

  const gradientId = `hsl-${label.replace(/[^a-z0-9]/gi, '')}`;

  return (
    <View style={styles.row}>
      <ThemedText type="small" style={styles.label} numberOfLines={1}>
        {label}
      </ThemedText>
      <GestureDetector gesture={pan}>
        <View
          style={styles.pressArea}
          onLayout={(event) =>
            travel.value = Math.max(0, event.nativeEvent.layout.width - EditorMetrics.hslThumbSize)
          }
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={accessibilityLabel}
          accessibilityValue={{ min: 0, max, now: Math.round(value) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            onChange(
              Math.min(
                max,
                Math.max(0, Math.round(value + (event.nativeEvent.actionName === 'increment' ? 10 : -10))),
              ),
            )
          }>
          <View
            style={styles.track}
            onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
            {/* Le dégradé est une piste SVG : il décrit exactement l'espace
                colorimétrique que le curseur parcourt. */}
            {trackWidth > 0 ? (
              <Svg width={trackWidth} height={EditorMetrics.hslTrackHeight}>
                <Defs>
                  <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
                    {stops.map((stop) => (
                      <Stop key={`${stop.offset}`} offset={stop.offset} stopColor={stop.color} />
                    ))}
                  </LinearGradient>
                </Defs>
                <Rect
                  x={0}
                  y={0}
                  width={trackWidth}
                  height={EditorMetrics.hslTrackHeight}
                  rx={EditorMetrics.hslTrackHeight / 2}
                  fill={`url(#${gradientId})`}
                />
              </Svg>
            ) : null}
          </View>
          <Animated.View style={[styles.thumb, thumbStyle]} pointerEvents="none" />
        </View>
      </GestureDetector>
    </View>
  );
}

/* eslint-enable react-hooks/immutability, react-hooks/refs */

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: EditorMetrics.hslRowHeight,
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  label: { width: EditorMetrics.hslLabelWidth, color: FeedSurface.onMedia },
  pressArea: { flex: 1, height: EditorMetrics.hslRowHeight, justifyContent: 'center' },
  track: {
    height: EditorMetrics.hslTrackHeight,
    borderRadius: Radii.full,
    overflow: 'hidden',
  },
  thumb: {
    position: 'absolute',
    left: 0,
    width: EditorMetrics.hslThumbSize,
    height: EditorMetrics.hslThumbSize,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMedia,
    borderWidth: EditorMetrics.colorSwatchBorderWidth,
    borderColor: FeedSurface.editorTextPanel,
  },
});
