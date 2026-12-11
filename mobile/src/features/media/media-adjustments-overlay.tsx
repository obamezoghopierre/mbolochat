import { useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { MediaAdjustments } from '@/lib/types';

import { FilterLayers } from './media-filter';
import {
  adjustmentLayers,
  hasAdjustments,
  normalizeAdjustments,
  vignetteStrength,
} from './media-adjustments';

/**
 * Réglages photo par-dessus un média : la même pile de calques que les filtres,
 * plus un dégradé radial pour la vignette (impossible à obtenir par fusion de
 * calques).
 *
 * Posé en `absoluteFill` au-dessus du média, comme `MediaFilterOverlay` : les
 * deux se composent — un filtre et des réglages peuvent coexister, dans cet
 * ordre, ici comme dans le fil.
 */
export function MediaAdjustmentsOverlay({
  adjustments,
  style,
}: {
  adjustments: Partial<MediaAdjustments> | null | undefined;
  style?: StyleProp<ViewStyle>;
}) {
  // L'identifiant du dégradé doit être unique : plusieurs médias d'un carrousel
  // peuvent porter une vignette en même temps, et deux `id` SVG identiques dans
  // la même arborescence se résolvent vers le premier.
  const gradientId = `vignette-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const value = normalizeAdjustments(adjustments);
  if (!hasAdjustments(value)) {
    return null;
  }
  const layers = adjustmentLayers(value);
  const strength = vignetteStrength(value);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, style]}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      {layers.length > 0 ? <FilterLayers layers={layers} /> : null}
      {strength > 0 ? (
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <RadialGradient id={gradientId} cx="50%" cy="50%" r="72%">
              <Stop offset="0.45" stopColor="#000000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.8 * strength} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      ) : null}
    </View>
  );
}
