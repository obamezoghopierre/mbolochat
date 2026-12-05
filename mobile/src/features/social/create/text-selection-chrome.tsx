import { StyleSheet, View } from 'react-native';

import { EditorMetrics, FeedSurface } from '@/constants/theme';

/**
 * Chrome de sélection du texte incrusté, façon Instagram : deux guides bleus
 * qui traversent la zone média pour aider à centrer le texte.
 *
 * Le chrome est purement décoratif : il ne reçoit aucun geste (`pointerEvents`
 * none). C'est le bloc de texte qui les porte — la suppression au glisser vers
 * la corbeille reste active, sans indicateur visuel dédié : l'outil « Supprimer »
 * de la barre et le geste partagent la même décision.
 */
export function TextSelectionChrome({
  areaWidth,
  areaHeight,
}: {
  /** Largeur de la zone média, en points. */
  areaWidth: number;
  /** Hauteur de la zone média, en points. */
  areaHeight: number;
}) {
  if (!(areaWidth > 0) || !(areaHeight > 0)) {
    return null;
  }

  return (
    <View style={styles.root} pointerEvents="none">
      {/* Les deux guides : une ligne pleine largeur au milieu de la hauteur, une
          ligne pleine hauteur au milieu de la largeur. */}
      <View style={[styles.guide, styles.guideHorizontal]} />
      <View style={[styles.guide, styles.guideVertical]} />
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
});
