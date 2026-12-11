import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { EditorMetrics, FeedSurface, PressOpacity, Radii, Spacing } from '@/constants/theme';
import { TEXT_FONTS, isDefaultTextFont } from '@/features/social/create/text-fonts';
import { fr } from '@/i18n/fr';

/**
 * Catalogue de polices de l'outil « Texte », sur deux colonnes.
 *
 * Chaque tuile écrit son propre nom **dans sa police** : c'est le seul moyen de
 * choisir sans essayer une par une. La tuile retenue porte une bordure blanche ;
 * toucher une tuile applique la police au texte déjà posé et laisse le panneau
 * ouvert, pour comparer plusieurs polices d'affilée.
 *
 * La grille défile : vingt-trois polices ne tiennent pas sous la barre d'actions
 * sans manger l'image.
 */
export function TextFontGrid({
  selected,
  onSelect,
}: {
  /** Identifiant de la police appliquée ; `null` = police par défaut. */
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.grid}
      showsVerticalScrollIndicator={false}
      accessibilityLabel={fr.social.editTextFonts}>
      {TEXT_FONTS.map((font) => {
        const active =
          isDefaultTextFont(selected) && isDefaultTextFont(font.id)
            ? true
            : selected === font.id;
        return (
          // Cellule de 50 % : la moitié de l'écart est portée par la cellule,
          // donc les deux colonnes restent alignées sans mesurer la largeur.
          <View key={font.id} style={styles.cell}>
            <Pressable
              onPress={() => onSelect(font.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={font.label}
              style={({ pressed }) => [
                styles.tile,
                active && styles.tileActive,
                pressed && styles.tilePressed,
              ]}>
              <View pointerEvents="none" style={styles.tileSample}>
                {/* Le nom de la police, rendu avec la police elle-même. */}
                <ThemedText
                  numberOfLines={1}
                  style={[
                    styles.tileLabel,
                    font.family ? { fontFamily: font.family } : null,
                    { fontWeight: font.weight },
                  ]}>
                  {font.label}
                </ThemedText>
              </View>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: EditorMetrics.fontGridMaxHeight },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    // Le retrait latéral compense la demi-marge des cellules : la première
    // colonne s'aligne sur le reste du panneau.
    paddingHorizontal: Spacing.three - EditorMetrics.fontTileGap / 2,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  /** Cellule d'une police : deux par ligne. */
  cell: {
    width: '50%',
    padding: EditorMetrics.fontTileGap / 2,
  },
  tile: {
    height: EditorMetrics.fontTileHeight,
    borderRadius: Radii.md,
    backgroundColor: FeedSurface.editorFontTile,
    borderWidth: EditorMetrics.fontTileBorderWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Choix retenu : bordure blanche, comme la sélection d'Instagram. */
  tileActive: { borderColor: FeedSurface.onMedia },
  tilePressed: { opacity: PressOpacity },
  /** Le nom garde sa marge : une manuscrite déborde sinon de la tuile. */
  tileSample: { paddingHorizontal: Spacing.one, alignItems: 'center' },
  tileLabel: {
    color: FeedSurface.onMedia,
    fontSize: EditorMetrics.fontTileSampleSize,
    textAlign: 'center',
  },
});
