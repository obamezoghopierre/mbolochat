import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { EditorMetrics, MediaSurface, Radii, Spacing, Type } from '@/constants/theme';
import { MEDIA_FILTERS, type MediaFilter } from '@/features/media/media-filter';
import { fr } from '@/i18n/fr';

import { ValueSlider } from './value-slider';

/** Libellé FR d'un filtre : `labelKey` pointe une entrée texte de `fr.social`. */
function filterLabel(filter: MediaFilter): string {
  return fr.social[filter.labelKey as keyof typeof fr.social] as string;
}

/**
 * Sélecteur de filtres façon TikTok/Instagram : pastilles horizontales avec
 * aperçu coloré et libellé. Partagé entre la caméra, l'éditeur et l'écran de
 * publication — `value === null` correspond au rendu brut (« Normal »).
 *
 * `intensity` (0–100) n'apparaît qu'avec un filtre choisi : c'est le second
 * réglage d'Instagram, qui atténue le filtre sans en changer la nature.
 */
export function FilterStrip({
  value,
  onChange,
  disabled = false,
  intensity,
  onIntensityChange,
}: {
  value: string | null;
  onChange: (key: string | null) => void;
  disabled?: boolean;
  /** Intensité courante du filtre choisi (0–100). */
  intensity?: number;
  onIntensityChange?: (value: number) => void;
}) {
  const renderSwatch = (filter: MediaFilter | null) => {
    if (!filter) {
      // « Normal » : deux moitiés neutres, comme une photo brute.
      return (
        <View style={[styles.swatch, styles.normalSwatch]}>
          <View style={[styles.normalHalf, styles.normalTop]} />
          <View style={[styles.normalHalf, styles.normalBottom]} />
        </View>
      );
    }
    const [first, second] = filter.layers;
    return (
      <View style={[styles.swatch, { backgroundColor: first?.color ?? MediaSurface.background }]}>
        {second ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: second.color, opacity: Math.min(1, second.opacity * 2) },
            ]}
          />
        ) : null}
      </View>
    );
  };

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        style={styles.scroll}>
        <FilterChip
          label={fr.social.filterNormal}
          selected={value === null}
          disabled={disabled}
          onPress={() => onChange(null)}>
          {renderSwatch(null)}
        </FilterChip>
        {MEDIA_FILTERS.map((filter) => (
          <FilterChip
            key={filter.key}
            label={filterLabel(filter)}
            selected={value === filter.key}
            disabled={disabled}
            onPress={() => onChange(filter.key)}>
            {renderSwatch(filter)}
          </FilterChip>
        ))}
      </ScrollView>
      {/* Intensité : second réglage d'Instagram, sous la pastille choisie. Un
          filtre à 0 % ne se distingue plus de « Normal », d'où la valeur
          affichée à côté du curseur. */}
      {value !== null && onIntensityChange ? (
        <View style={styles.intensityRow}>
          <ThemedText type="caption" style={styles.intensityLabel}>
            {fr.social.filterIntensity}
          </ThemedText>
          <View style={styles.intensitySlider}>
            <ValueSlider
              value={intensity ?? 100}
              min={0}
              max={100}
              disabled={disabled}
              onChange={onIntensityChange}
              accessibilityLabel={fr.social.filterIntensity}
            />
          </View>
          <ThemedText type="caption" style={styles.intensityValue}>
            {Math.round(intensity ?? 100)} %
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

function FilterChip({
  label,
  selected,
  disabled,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.chip,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <View style={[styles.swatchFrame, selected && styles.swatchFrameSelected]}>
        {children}
      </View>
      <ThemedText
        numberOfLines={1}
        style={[styles.label, selected ? styles.labelSelected : styles.labelIdle]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  strip: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  chip: {
    alignItems: 'center',
    gap: Spacing.one,
    width: EditorMetrics.filterChipWidth,
  },
  swatchFrame: {
    borderRadius: Radii.md,
    borderWidth: EditorMetrics.cropBorderWidth,
    borderColor: 'transparent',
  },
  swatchFrameSelected: {
    borderColor: MediaSurface.onSurface,
  },
  swatch: {
    width: EditorMetrics.filterSwatch,
    height: EditorMetrics.filterSwatch,
    borderRadius: Radii.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  normalSwatch: {
    backgroundColor: MediaSurface.background,
  },
  normalHalf: { flex: 1, width: '100%' },
  normalTop: { backgroundColor: MediaSurface.normalSwatchTop },
  normalBottom: { backgroundColor: MediaSurface.normalSwatchBottom },
  label: {
    ...Type.caption,
    fontSize: EditorMetrics.filterLabelSize,
  },
  labelSelected: {
    color: MediaSurface.onSurface,
    fontWeight: '700',
  },
  labelIdle: {
    color: MediaSurface.onSurfaceSoft,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },
  intensityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  intensityLabel: { color: MediaSurface.onSurfaceSoft },
  intensitySlider: { flex: 1 },
  intensityValue: { color: MediaSurface.onSurface, minWidth: Spacing.six },
});
