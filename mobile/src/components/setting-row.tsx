import { Check, ChevronRight, Copy, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Pressable, StyleSheet, Switch, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';

type SettingRowProps = {
  icon?: LucideIcon;
  label: string;
  value?: string;
  /** Affiche une icône copie qui place cette valeur dans le presse-papiers. */
  copyValue?: string;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Interrupteur : la ligne entière bascule, l'interrupteur reste visuel. */
  toggle?: { value: boolean; onChange: (value: boolean) => void };
  /** Dernière ligne d'un groupe : pas de trait de séparation en dessous. */
  last?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Ligne de réglage unique : icône, libellé, valeur, chevron ou interrupteur. */
export function SettingRow({
  icon,
  label,
  value,
  copyValue,
  onPress,
  destructive,
  disabled,
  toggle,
  last,
  style,
}: SettingRowProps) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);
  const pressable = Boolean(onPress) || Boolean(toggle);
  const color = destructive ? theme.danger : theme.text;

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <Pressable
      onPress={toggle ? () => toggle.onChange(!toggle.value) : onPress}
      disabled={!pressable || disabled}
      accessibilityRole={toggle ? 'switch' : pressable ? 'button' : 'text'}
      accessibilityState={toggle ? { checked: toggle.value, disabled } : { disabled }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: theme.border },
        last && styles.last,
        pressed && pressable ? { backgroundColor: theme.backgroundSelected } : null,
        disabled && styles.disabled,
        style,
      ]}>
      {icon ? <Icon icon={icon} size={22} color={color} /> : null}
      <ThemedText style={[styles.label, { color }]} numberOfLines={3}>
        {label}
      </ThemedText>
      {value ? (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.value}>
          {value}
        </ThemedText>
      ) : null}
      {copyValue ? (
        <Pressable
          onPress={() => {
            void Clipboard.setStringAsync(copyValue);
            setCopied(true);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={copied ? fr.settings.copied : fr.settings.copyUsername}>
          {copied ? (
            <Check size={18} color={theme.accentStrong} />
          ) : (
            <Copy size={18} color={theme.textSecondary} />
          )}
        </Pressable>
      ) : null}
      {toggle ? (
        <View pointerEvents="none">
          <Switch
            value={toggle.value}
            trackColor={{ false: theme.backgroundSelected, true: theme.accentSolid }}
            thumbColor={theme.onAccent}
          />
        </View>
      ) : pressable ? (
        <ChevronRight size={18} color={theme.textSecondary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 44,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.md,
  },
  label: { flex: 1 },
  value: { maxWidth: '45%', textAlign: 'right' },
  last: { borderBottomWidth: 0 },
  disabled: { opacity: 0.45 },
});
