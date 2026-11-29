import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Radii, SkeletonSurface } from '@/constants/theme';
import { useThemePreference } from '@/lib/theme-preference';

/** Largeur de la bande du balayage : plus large que le bloc pour le traverser. */
const BAND_WIDTH = 120;

/**
 * Bloc d'attente d'un squelette de chargement : rectangle neutre traversé par
 * une bande claire, en boucle.
 *
 * La teinte du bloc est fournie par l'appelant (celle de la surface qui le
 * porte) ; seule la bande dépend du thème. Le balayage tourne sur le thread UI
 * (Reanimated), donc aucun rendu React pendant l'attente.
 */
export function SkeletonBlock({
  width,
  height,
  radius = Radii.sm,
  color,
  delay = 0,
}: {
  width: number;
  height: number;
  radius?: number;
  /** Teinte du bloc, alignée sur la surface qui le porte. */
  color: string;
  /** Décalage du balayage : plusieurs blocs s'allument en cascade. */
  delay?: number;
}) {
  const { scheme } = useThemePreference();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withDelay(delay, withTiming(1, { duration: SkeletonSurface.sweepMs })),
      -1,
      false,
      () => {
        progress.value = withTiming(0, { duration: 0 });
      },
    );
  }, [delay, progress]);

  const sweep = useAnimatedStyle(() => ({
    opacity: progress.value,
    // La bande part à gauche du bloc et sort par la droite ; le bloc la rogne.
    transform: [
      { translateX: progress.value * (width + BAND_WIDTH) - BAND_WIDTH / 2 },
    ],
  }));

  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        backgroundColor: color,
        overflow: 'hidden',
      }}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.band,
          {
            backgroundColor:
              scheme === 'light' ? SkeletonSurface.band.light : SkeletonSurface.band.dark,
          },
          sweep,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // La bande couvre le bloc et glisse dessus : c'est le bloc qui la rogne.
  band: {
    ...StyleSheet.absoluteFill,
  },
});
