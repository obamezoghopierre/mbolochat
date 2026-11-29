import { useEffect } from 'react';
import {
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Radii } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Durée d'un balayage shimmer et étendue du ruban lumineux, en pourcentage de
 * sa propre largeur (le ruban fait 45 % du bloc : -120 % → 300 % le fait
 * traverser le bloc de gauche à droite avant de repartir).
 */
const SHIMMER_DURATION = 1300;
const SWEEP_START = -120;
const SWEEP_END = 300;

/**
 * Bloc placeholder animé, comme les squelettes d'Instagram et Facebook :
 * surface discrète + balayage lumineux. `delay` décale le départ du ruban
 * pour désynchroniser une grille de blocs.
 *
 * `baseColor` / `shimmerColor` remplacent les tons du thème quand le bloc est
 * posé sur une surface fixe (ex. le média sombre du fil : `FeedSurface`).
 * Sous `reduce motion`, seul le bloc statique reste — pas de balayage.
 */
export function SkeletonBox({
  width,
  height,
  radius = Radii.sm,
  delay = 0,
  style,
  baseColor,
  shimmerColor,
}: {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
  baseColor?: string;
  shimmerColor?: string;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      return;
    }
    // Le délai ne joue qu'au premier cycle : ensuite le ruban enchaîne sans
    // pause. `withSequence` ramène explicitement la progression à 0 — sans
    // elle, `withTiming(1)` en répétition reste collé à sa valeur finale.
    progress.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: SHIMMER_DURATION }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
      ),
    );
  }, [progress, delay, reduced]);

  const sweep = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: `${interpolate(
          progress.value,
          [0, 1],
          [SWEEP_START, SWEEP_END],
        )}%`,
      },
    ],
  }));

  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: baseColor ?? theme.backgroundSelected,
          overflow: 'hidden',
        },
        style,
      ]}>
      {reduced ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.band,
            { backgroundColor: shimmerColor ?? theme.skeletonShimmer },
            sweep,
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: '45%',
  },
});
