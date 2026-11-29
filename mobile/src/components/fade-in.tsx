import { useEffect, useMemo, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';

import { Motion } from '@/constants/theme';

/**
 * Apparition en fondu d'un contenu qui arrive sur un écran déjà dessiné : le
 * squelette d'attente s'efface, les cartes se posent — comme le fondu de
 * contenu d'Instagram.
 *
 * Le fondu ne rejoue pas quand le contenu se met ensuite à jour : la vue reste
 * montée, seule son opacité a bougé au montage.
 */
export function FadeIn({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: Motion.screen,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}
