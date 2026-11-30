import type { ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useEffect } from 'react';

import { Motion, Spacing } from '@/constants/theme';

/**
 * Apparition en cascade d'un morceau de contenu réel, comme Facebook qui
 * remplit une publication par morceaux (avatar, nom, texte, média, boutons)
 * pendant que la précédente finit de se charger.
 *
 * Deux points comptent :
 * - le contenu se pose **sur place** : opacité + 4 px de remontée seulement,
 *   jamais de fondu depuis un écran vide — un bloc invisible sur fond noir se
 *   lit comme un écran noir, pas comme un chargement ;
 * - tout est animé sur le thread natif (`useAnimatedStyle`), aucun calcul
 *   JavaScript pendant l'animation.
 *
 * `delay` ordonne les morceaux : quelques dizaines de millisecondes suffisent.
 * Sous `reduce motion`, le contenu est affiché d'emblée, sans mouvement.
 */
export function StaggerReveal({
  children,
  delay = 0,
  style,
}: {
  children: ReactNode;
  /** Décalage du morceau, en millisecondes. */
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      return;
    }
    progress.value = withDelay(delay, withTiming(1, { duration: Motion.fast }));
  }, [delay, progress, reduced]);

  const reveal = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * Spacing.one }],
  }));

  return <Animated.View style={[style, reveal]}>{children}</Animated.View>;
}
