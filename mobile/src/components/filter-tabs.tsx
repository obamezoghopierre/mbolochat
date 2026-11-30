import { ScrollView, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { accentColor } from '@/components/ui';
import {
  FilterTabMetrics,
  FontWeight,
  PressOpacity,
  Radii,
  Spacing,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ConversationFilter } from '@/lib/format';

export interface FilterOption {
  key: ConversationFilter;
  label: string;
  /** Nombre affiché en pastille à côté du libellé (absent ou 0 = aucune pastille). */
  count?: number;
  /** Affiche un point d'alerte au lieu du nombre : réservé aux non-lus. */
  dot?: boolean;
}

interface FilterTabsProps {
  options: FilterOption[];
  value: ConversationFilter;
  onChange: (value: ConversationFilter) => void;
}

export function FilterTabs({ options, value, onChange }: FilterTabsProps) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled">
      {options.map((option) => {
        const active = option.key === value;
        const count = option.count ?? 0;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={count > 0 ? `${option.label}, ${count}` : option.label}
            style={({ pressed }) => [
              styles.tab,
              {
                backgroundColor: active ? accentColor : theme.backgroundElement,
                opacity: pressed ? PressOpacity : 1,
              },
            ]}>
            <ThemedText
              type="small"
              style={[styles.label, active && { color: theme.onAccent }]}>
              {option.label}
            </ThemedText>
            {count > 0 ? (
              option.dot ? (
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: active ? theme.onAccent : accentColor },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: active ? theme.onAccent : accentColor },
                  ]}>
                  <ThemedText
                    type="micro"
                    style={[
                      styles.badgeText,
                      { color: active ? accentColor : theme.onAccent },
                    ]}>
                    {count > 99 ? '99+' : count}
                  </ThemedText>
                </View>
              )
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    minHeight: FilterTabMetrics.minHeight,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.sm,
  },
  label: {
    fontWeight: FontWeight.semibold,
  },
  badge: {
    minWidth: FilterTabMetrics.badgeSize,
    height: FilterTabMetrics.badgeSize,
    borderRadius: Radii.full,
    paddingHorizontal: FilterTabMetrics.badgePaddingX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Graisse seule : le corps et l'interligne viennent de `Type.micro` (type="micro"). */
  badgeText: {
    fontWeight: FontWeight.bold,
  },
  dot: {
    width: FilterTabMetrics.dotSize,
    height: FilterTabMetrics.dotSize,
    borderRadius: Radii.full,
    marginLeft: FilterTabMetrics.dotOffset,
  },
});
