import { Pipette } from 'lucide-react-native';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { EditorMetrics, FeedSurface, PressOpacity, Radii, Spacing } from '@/constants/theme';
import {
  TEXT_COLOR_PRESETS,
  hexToHsl,
  hslToHex,
  normalizeTextColor,
  textColorHex,
} from '@/features/social/create/edit-text-color';
import { HslSlider } from '@/features/social/create/hsl-slider';
import { fr } from '@/i18n/fr';

/**
 * Sélecteur de couleur du texte incrusté.
 *
 * Trois étages, comme sur Instagram :
 *
 * 1. une rangée de couleurs prêtes à l'emploi — blanc, noir, bleu clair, vert,
 *    jaune, orange, rouge, rose, violet — précédée de la pipette ;
 * 2. trois curseurs **HSL** qui se composent entre eux : la teinte choisit la
 *    couleur de base, la saturation la rend plus ou moins vive, la luminosité
 *    l'éclaircit ou l'assombrit ;
 * 3. la couleur résultante part immédiatement vers le texte de l'image.
 *
 * L'état HSL vit ici, pas dans le modèle : la base ne stocke qu'un `#rrggbb`,
 * et l'éditeur retrouve les composantes en ouvrant le panneau. Une couleur
 * choisie puis quittée est donc exactement celle qu'on retrouve.
 */
export function TextColorPanel({
  color,
  onChange,
}: {
  /** Couleur appliquée au texte, `#rrggbb`. */
  color: string | null;
  /** Appelé à chaque changement — le texte suit en direct. */
  onChange: (hex: string) => void;
}) {
  const current = textColorHex(color);
  // Teinte, saturation et luminosité de la couleur courante : les curseurs
  // repartent toujours de ce que le texte affiche.
  const hsl = useMemo(() => hexToHsl(current) ?? { h: 0, s: 0, l: 100 }, [current]);
  const isPreset = useMemo(
    () => TEXT_COLOR_PRESETS.some((preset) => preset.hex === current),
    [current],
  );

  /**
   * Changer la teinte garde la saturation et la luminosité : c'est ce qui rend
   * les trois curseurs composables. Avec un texte blanc (saturation nulle,
   * luminosité pleine), une teinte seule ne changerait rien à l'écran : on
   * sème une saturation et une luminosité lisibles pour que le premier
   * mouvement de doigt donne une couleur, comme sur Instagram.
   */
  const setHue = (hue: number) =>
    onChange(
      hslToHex({
        h: hue,
        s: hsl.s === 0 ? 100 : hsl.s,
        l: hsl.l >= 99 ? 50 : hsl.l,
      }),
    );
  /**
   * Même raison pour la saturation : sur un blanc (luminosité 100), elle est
   * sans effet mathématique. On ramène la luminosité à mi-course pour que le
   * dégradé se voie.
   */
  const setSaturation = (saturation: number) =>
    onChange(hslToHex({ h: hsl.h, s: saturation, l: hsl.l >= 99 ? 50 : hsl.l }));
  const setLightness = (lightness: number) =>
    onChange(hslToHex({ ...hsl, l: lightness }));

  const hueStops = useMemo(
    () =>
      [0, 60, 120, 180, 240, 300, 360].map((hue, index, all) => ({
        offset: index / (all.length - 1),
        color: hslToHex({ h: hue, s: 100, l: 50 }),
      })),
    [],
  );
  const saturationStops = useMemo(
    () => [
      { offset: 0, color: hslToHex({ h: hsl.h, s: 0, l: hsl.l }) },
      { offset: 1, color: hslToHex({ h: hsl.h, s: 100, l: hsl.l }) },
    ],
    [hsl.h, hsl.l],
  );
  const lightnessStops = useMemo(
    () => [
      { offset: 0, color: '#000000' },
      { offset: 0.5, color: hslToHex({ h: hsl.h, s: hsl.s, l: 50 }) },
      { offset: 1, color: '#ffffff' },
    ],
    [hsl.h, hsl.s],
  );

  return (
    <View style={styles.root}>
      {/* Rangée des couleurs rapides : elle défile, une pastille par couleur. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.swatches}
        accessibilityLabel={fr.social.editTextColor}>
        {/* Pipette : prend une couleur directement sur la photo. Pas encore
            branchée sur l'image — présentée inactive plutôt que décorative. */}
        <Pressable
          disabled
          accessibilityRole="button"
          accessibilityLabel={fr.social.editColorPipette}
          accessibilityState={{ disabled: true }}
          style={[styles.swatch, styles.swatchPipette]}>
          <Icon icon={Pipette} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
        </Pressable>
        {TEXT_COLOR_PRESETS.map((preset) => {
          const active = normalizeTextColor(current) === preset.hex;
          return (
            <Pressable
              key={preset.id}
              onPress={() => onChange(preset.hex)}
              accessibilityRole="button"
              accessibilityLabel={preset.label}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.swatch,
                { backgroundColor: preset.hex },
                active && styles.swatchActive,
                pressed && styles.pressed,
              ]}
            />
          );
        })}
      </ScrollView>

      <HslSlider
        label={fr.social.editColorHue}
        value={hsl.h}
        max={360}
        stops={hueStops}
        onChange={setHue}
        accessibilityLabel={fr.social.editColorHue}
      />
      <HslSlider
        label={fr.social.editColorSaturation}
        value={hsl.s}
        max={100}
        stops={saturationStops}
        onChange={setSaturation}
        accessibilityLabel={fr.social.editColorSaturation}
      />
      <HslSlider
        label={fr.social.editColorLightness}
        value={hsl.l}
        max={100}
        stops={lightnessStops}
        onChange={setLightness}
        accessibilityLabel={fr.social.editColorLightness}
      />

      {/* Couleur résultante : elle dit d'un coup d'œil ce qui sera publié,
          y compris quand elle vient des curseurs et d'aucune pastille. */}
      {!isPreset ? (
        <View style={styles.resultRow} pointerEvents="none">
          <View style={[styles.resultDot, { backgroundColor: current }]} />
          <ThemedText type="micro" style={styles.resultHex}>
            {current.toUpperCase()}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingBottom: Spacing.two },
  swatches: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: EditorMetrics.colorSwatchGap,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  swatch: {
    width: EditorMetrics.colorSwatchSize,
    height: EditorMetrics.colorSwatchSize,
    borderRadius: Radii.full,
    borderWidth: EditorMetrics.colorSwatchBorderWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Anneau blanc de la couleur retenue. */
  swatchActive: { borderColor: FeedSurface.onMedia },
  swatchPipette: { backgroundColor: FeedSurface.editorFontTile },
  pressed: { opacity: PressOpacity },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.one,
  },
  resultDot: {
    width: EditorMetrics.colorSwatchBorderWidth * 6,
    height: EditorMetrics.colorSwatchBorderWidth * 6,
    borderRadius: Radii.full,
  },
  resultHex: { color: FeedSurface.onMediaFaint, letterSpacing: 1 },
});
