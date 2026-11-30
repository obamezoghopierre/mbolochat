import { useEffect } from 'react';
import {
  StyleSheet,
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
 *
 * Un balayage par seconde, linéaire et continu : c'est la cadence du
 * placeholder de Facebook (`placeHolderShimmer`, 1s, linear, infinite),
 * reconnue comme « ça charge » sans attirer l'oeil.
 */
const SHIMMER_DURATION = 1000;
const SWEEP_START = -120;
const SWEEP_END = 300;
/** Durée du fondu d'apparition d'un morceau de squelette. */
const APPEAR_DURATION = 180;
/**
 * Compression de la cascade : les délais du ruban vont jusqu'à ~620 ms, trop
 * étalés pour un fondu d'apparition — sur un réseau rapide, le contenu
 * remplaçait le squelette avant que la cascade n'ait eu lieu. À 35 %, la carte
 * se pose entièrement en ~250 ms, toujours dans le même ordre.
 */
const APPEAR_STAGGER = 0.35;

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
  // Apparition en cascade : chaque morceau du squelette se pose à son tour
  // (avatar, nom, texte, image, boutons), décalé par `delay`. Un seul bloc
  // animé d'un coup donnait l'impression d'une image figée.
  const appear = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      return;
    }
    // Un seul décalage pour l'apparition *et* le balayage : le morceau se pose
    // déjà éclairé. Deux délais différents donnaient un bloc gris immobile qui
    // s'allumait plus tard, d'où l'impression d'une animation qui « ne
    // correspond pas » à la forme affichée.
    const blockDelay = Math.round(delay * APPEAR_STAGGER);
    appear.value = withDelay(
      blockDelay,
      withTiming(1, { duration: APPEAR_DURATION }),
    );
    // Le délai ne joue qu'au premier cycle : ensuite le ruban enchaîne sans
    // pause. `withSequence` ramène explicitement la progression à 0 — sans
    // elle, `withTiming(1)` en répétition reste collé à sa valeur finale.
    progress.value = withDelay(
      blockDelay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: SHIMMER_DURATION }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
      ),
    );
  }, [appear, progress, delay, reduced]);

  const enter = useAnimatedStyle(() => ({ opacity: appear.value }));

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
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: baseColor ?? theme.backgroundSelected,
          overflow: 'hidden',
        },
        style,
        enter,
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
    </Animated.View>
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
