import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { FeedSurface, Spacing } from '@/constants/theme';

/** Durée d'un aller du segment lumineux, en millisecondes. */
const TRAVEL = 1100;
/** Part de la largeur occupée par le segment. */
const SEGMENT = 0.32;

/**
 * Chargement du fil, réduit à une ligne discrète posée sous les onglets.
 *
 * Remplace le squelette plein écran : au premier démarrage, l'interface du fil
 * (barre d'onglets, structure) reste visible et seule cette ligne dit « ça
 * arrive ». Aucun bloc animé n'occupe l'écran, donc aucune transition du type
 * squelette → écran noir → publication. Dès que la première publication est
 * disponible, la ligne disparaît et la liste monte à sa place.
 *
 * Le mouvement est porté par le thread natif (`useAnimatedStyle`), sans calcul
 * JavaScript ; sous `reduce motion`, la ligne reste fixe, à mi-course.
 */
export function FeedLoadingLine({ label }: { label?: string }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 0.5 : 0);

  useEffect(() => {
    if (reduced) {
      return;
    }
    progress.value = withRepeat(
      withTiming(1, { duration: TRAVEL, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [progress, reduced]);

  const segment = useAnimatedStyle(() => ({
    transform: [{ translateX: `${progress.value * (1 - SEGMENT) * 100}%` }],
  }));

  return (
    <View
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityLabel={label}>
      <Animated.View style={[styles.segment, segment]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: Spacing.half,
    borderRadius: Spacing.half,
    backgroundColor: FeedSurface.skeleton,
    overflow: 'hidden',
  },
  segment: {
    width: `${SEGMENT * 100}%`,
    height: '100%',
    borderRadius: Spacing.half,
    backgroundColor: FeedSurface.accent,
  },
});
