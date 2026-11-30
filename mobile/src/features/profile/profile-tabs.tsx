import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { FontWeight, ProfileMetrics, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface ProfileTabOption<T extends string> {
  key: T;
  label: string;
  icon: LucideIcon;
}

interface ProfileTabsProps<T extends string> {
  options: ProfileTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * Onglets de la grille d'un profil, comme Instagram : icône et libellé sur une
 * seule ligne, trait d'encre sous l'onglet actif.
 *
 * Le trait est posé en absolu dans l'onglet plutôt qu'en bordure : sa position
 * ne dépend donc pas de la hauteur du texte, qui varie avec la mise à l'échelle
 * des polices du système.
 */
export function ProfileTabs<T extends string>({ options, value, onChange }: ProfileTabsProps<T>) {
  const theme = useTheme();

  return (
    <View
      style={[styles.bar, { borderBottomColor: theme.border }]}
      accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.key === value;
        const color = active ? theme.text : theme.textSecondary;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
            style={({ pressed }) => [
              styles.tab,
              pressed && { opacity: 0.6 },
            ]}>
            <Icon icon={option.icon} size={ProfileMetrics.tabIcon} color={color} />
            <ThemedText
              type="small"
              numberOfLines={1}
              style={[styles.label, { color }]}>
              {option.label}
            </ThemedText>
            {active ? (
              <View
                style={[
                  styles.indicator,
                  { backgroundColor: theme.text, borderRadius: Radii.dot },
                ]}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flex: 1,
    minHeight: ProfileMetrics.tabsHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
  },
  label: { fontWeight: FontWeight.semibold, flexShrink: 1 },
  indicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: ProfileMetrics.tabsIndicator,
  },
});
