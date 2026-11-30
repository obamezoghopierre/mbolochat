import { Redirect, Stack } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SettingRow } from '@/components/setting-row';
import { SettingsGroup } from '@/components/settings-section';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { fr } from '@/i18n/fr';
import { useAppPreference } from '@/lib/app-preferences';
import { useAuth } from '@/lib/auth-context';

/** Appels : sonnerie et économie de données. */
export default function CallsSettingsScreen() {
  const { token } = useAuth();
  const insets = useSafeAreaInsets();
  const [ringtone, setRingtone] = useAppPreference('ringtone');
  const [dataSaver, setDataSaver] = useAppPreference('callDataSaver');

  if (!token) {
    return <Redirect href="/login" />;
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.settings.callsTitle }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.four }]}>
        <SettingsGroup>
          <SettingRow
            icon={Phone}
            label={fr.settings.ringtone}
            toggle={{ value: ringtone, onChange: setRingtone }}
          />
          <SettingRow
            icon={Phone}
            label={fr.settings.dataSaver}
            toggle={{ value: dataSaver, onChange: setDataSaver }}
          />
        </SettingsGroup>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
  },
});
