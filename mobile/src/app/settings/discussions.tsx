import { Redirect, Stack } from 'expo-router';
import { CheckCheck, MessageSquare, Moon, Type as TypeIcon, Download } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChoiceSheet, type ChoiceOption } from '@/components/choice-sheet';
import { SettingRow } from '@/components/setting-row';
import { SettingsGroup, SettingsSection } from '@/components/settings-section';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useUserSettings } from '@/features/settings/useUserSettings';
import { fr } from '@/i18n/fr';
import { ApiError } from '@/lib/api';
import { useAppPreference } from '@/lib/app-preferences';
import { useAuth } from '@/lib/auth-context';
import { useTextScale, type TextSize } from '@/lib/text-scale';
import { useThemePreference, type ThemePreference } from '@/lib/theme-preference';

type ChoiceState = {
  title: string;
  value: string;
  options: ChoiceOption<string>[];
  onSelect: (value: string) => void;
};

/**
 * Discussions : apparence, comportement de la messagerie et médias reçus.
 *
 * Les accusés de lecture et l'indicateur de saisie étaient rangés dans
 * « Confidentialité » ; ce sont des réglages de conversation, ils vivent ici.
 */
export default function DiscussionsSettingsScreen() {
  const { token } = useAuth();
  const insets = useSafeAreaInsets();
  const { preference, setPreference } = useThemePreference();
  const { size: textSize, setSize } = useTextScale();
  const { settings, error, update } = useUserSettings();
  const [wifiDownload, setWifiDownload] = useAppPreference('mediaAutoDownloadWifi');
  const [cellularDownload, setCellularDownload] = useAppPreference('mediaAutoDownloadCellular');
  const [choice, setChoice] = useState<ChoiceState | null>(null);

  if (!token) {
    return <Redirect href="/login" />;
  }

  const apply = (patch: Parameters<typeof update>[0]) => {
    void update(patch).catch((cause) => {
      Alert.alert(
        fr.settings.saveErrorTitle,
        cause instanceof ApiError ? cause.message : fr.settings.serverError,
      );
    });
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.settings.discussionsTitle }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.four }]}>
        {error ? (
          <ThemedText type="small" themeColor="textSecondary">
            {error}
          </ThemedText>
        ) : null}

        <SettingsSection title={fr.settings.appearanceSection}>
          <SettingsGroup>
            <SettingRow
              icon={Moon}
              label={fr.settings.theme}
              value={
                preference === 'light'
                  ? fr.settings.themeLight
                  : preference === 'dark'
                    ? fr.settings.themeDark
                    : fr.settings.themeSystem
              }
              onPress={() =>
                setChoice({
                  title: fr.settings.theme,
                  value: preference,
                  options: [
                    { value: 'system', label: fr.settings.themeSystem },
                    { value: 'light', label: fr.settings.themeLight },
                    { value: 'dark', label: fr.settings.themeDark },
                  ],
                  onSelect: (value) => setPreference(value as ThemePreference),
                })
              }
            />
            <SettingRow
              icon={TypeIcon}
              label={fr.settings.textSize}
              value={
                textSize === 'small'
                  ? fr.settings.textSmall
                  : textSize === 'large'
                    ? fr.settings.textLarge
                    : fr.settings.textNormal
              }
              onPress={() =>
                setChoice({
                  title: fr.settings.textSize,
                  value: textSize,
                  options: [
                    { value: 'small', label: fr.settings.textSmall },
                    { value: 'normal', label: fr.settings.textNormal },
                    { value: 'large', label: fr.settings.textLarge },
                  ],
                  onSelect: (value) => setSize(value as TextSize),
                })
              }
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.receiptsSection} note={fr.settings.receiptsHint}>
          <SettingsGroup>
            <SettingRow
              icon={CheckCheck}
              label={fr.settings.readReceipts}
              toggle={{
                value: settings.readReceipts,
                onChange: (value) => apply({ readReceipts: value }),
              }}
            />
            <SettingRow
              icon={MessageSquare}
              label={fr.settings.typing}
              toggle={{
                value: settings.typingIndicator,
                onChange: (value) => apply({ typingIndicator: value }),
              }}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.mediaSection}>
          <SettingsGroup>
            <SettingRow
              icon={Download}
              label={fr.settings.autoDownloadWifi}
              toggle={{ value: wifiDownload, onChange: setWifiDownload }}
            />
            <SettingRow
              icon={Download}
              label={fr.settings.autoDownloadCellular}
              toggle={{ value: cellularDownload, onChange: setCellularDownload }}
            />
          </SettingsGroup>
        </SettingsSection>
      </ScrollView>

      {choice ? (
        <ChoiceSheet
          visible
          title={choice.title}
          options={choice.options}
          value={choice.value}
          onSelect={(value) => {
            choice.onSelect(value);
            setChoice(null);
          }}
          onClose={() => setChoice(null)}
        />
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.four,
  },
});
