import { useEffect, useMemo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { EditorMetrics, FeedSurface, Motion, Radii, Spacing, Type } from '@/constants/theme';
import { trashBox } from '@/features/social/create/edit-text-transform';

/**
 * Chrome de sélection du texte incrusté, façon Instagram : deux guides bleus qui
 * traversent la zone média pour aider à centrer, et la corbeille posée au bas de
 * l'image.
 *
 * Trois traits de comportement, tous voulus :
 *
 * 1. **Les guides passent par le centre de l'image**, pas par le bloc de texte :
 *    ils disent où est le milieu, c'est ce que l'auteur cherche à retrouver en
 *    déplaçant son texte.
 * 2. **La corbeille est une cible, pas une décoration** : elle s'allume dès que
 *    le centre du texte entre dans son carré élargi (`textTrashSnapRatio`), pour
 *    qu'un pouce n'ait pas à viser au pixel près.
 * 3. **Elle ne sort jamais de la zone média** : posée à `textTrashBottomInset` du
 *    bord bas, le libellé au-dessus, elle reste au-dessus de la barre d'outils et
 *    du clavier.
 *
 * Le chrome est purement décoratif : il ne reçoit aucun geste (`pointerEvents`
 * none). C'est le bloc de texte qui les porte, et c'est lui qui dit si le doigt
 * est sur la corbeille — la géométrie vient de `trashBox`, la même règle pure
 * que celle utilisée par le geste, donc le dessin et la décision ne peuvent pas
 * diverger.
 */
export function TextSelectionChrome({
  areaWidth,
  areaHeight,
  overTrash,
  label,
}: {
  /** Largeur de la zone média, en points. */
  areaWidth: number;
  /** Hauteur de la zone média, en points. */
  areaHeight: number;
  /** Le centre du texte est sur la corbeille : elle s'allume et grossit. */
  overTrash: boolean;
  /** « Faites glisser pour supprimer », déjà traduit. */
  label: string;
}) {
  // Le passage sur la corbeille s'anime : la cible grossit d'un ressort au lieu
  // de sauter, donc le survol se lit comme une réponse au doigt. La couleur, elle,
  // bascule tout de suite : c'est le signal d'état, il ne doit pas traîner.
  // `useMemo` et non `useRef` : les règles React Compiler interdisent de lire
  // `.current` pendant le rendu, et la valeur ne change jamais. Le ressort de
  // l'effet (sans dépendance sur `overTrash`) la met tout de suite à niveau.
  const highlight = useMemo(() => new Animated.Value(0), []);
  useEffect(() => {
    Animated.spring(highlight, {
      toValue: overTrash ? 1 : 0,
      useNativeDriver: true,
      ...Motion.spring,
    }).start();
  }, [highlight, overTrash]);
  const highlightScale = highlight.interpolate({
    inputRange: [0, 1],
    outputRange: [1, EditorMetrics.textTrashActiveScale],
  });

  if (!(areaWidth > 0) || !(areaHeight > 0)) {
    return null;
  }
  const box = trashBox(areaWidth, areaHeight, EditorMetrics);

  return (
    <View style={styles.root} pointerEvents="none">
      {/* Les deux guides : une ligne pleine largeur au milieu de la hauteur, une
          ligne pleine hauteur au milieu de la largeur. */}
      <View style={[styles.guide, styles.guideHorizontal]} />
      <View style={[styles.guide, styles.guideVertical]} />

      {/* Le libellé dit le geste avant qu'on le fasse : au-dessus de la corbeille,
          pour ne jamais passer sous la barre d'outils. */}
      <View
        style={[
          styles.labelRow,
          {
            top: box.y - box.size / 2 - EditorMetrics.textTrashLabelGap - Type.micro.lineHeight,
          },
        ]}>
        <ThemedText type="micro" style={styles.label} numberOfLines={1}>
          {label}
        </ThemedText>
      </View>

      <Animated.View
        style={[
          styles.trash,
          {
            left: box.x - box.size / 2,
            top: box.y - box.size / 2,
            width: box.size,
            height: box.size,
            backgroundColor: overTrash
              ? FeedSurface.editorTextTrashActive
              : FeedSurface.editorTextTrash,
            transform: [{ scale: highlightScale }],
          },
        ]}>
        {/* Corbeille dessinée en SVG : le trait reste net à toutes les densités et
            suit la couleur du libellé, sans police d'icônes. */}
        <Svg
          width={EditorMetrics.textTrashIconSize}
          height={EditorMetrics.textTrashIconSize}
          viewBox="0 0 24 24">
          <Path
            d="M4 7h16M10 4h4M7 7l1 13h8l1-13M10 11v6M14 11v6"
            stroke={FeedSurface.onMedia}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  guide: {
    position: 'absolute',
    backgroundColor: FeedSurface.editorTextGuide,
  },
  guideHorizontal: {
    left: 0,
    right: 0,
    top: '50%',
    height: EditorMetrics.textGuideWidth,
  },
  guideVertical: {
    top: 0,
    bottom: 0,
    left: '50%',
    width: EditorMetrics.textGuideWidth,
  },
  labelRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  label: {
    color: FeedSurface.onMedia,
    textAlign: 'center',
    textShadowColor: FeedSurface.mediaTextShadowStrong,
    textShadowOffset: { width: 0, height: EditorMetrics.textOverlayShadowOffset },
    textShadowRadius: EditorMetrics.textOverlayShadowRadius,
  },
  trash: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.sm,
  },
});
