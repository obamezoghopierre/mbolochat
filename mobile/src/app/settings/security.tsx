import { Redirect, Stack, useRouter } from 'expo-router';
import { KeyRound, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SettingRow } from '@/components/setting-row';
import { SettingsGroup, SettingsSection } from '@/components/settings-section';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui';
import { Radii, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

/**
 * Sécurité de connexion : le mot de passe, et le chemin vers les appareils.
 *
 * L'aperçu des récents et le téléchargement des médias ont déménagé — le
 * premier vers Confidentialité (il concerne ce que l'écran laisse voir), le
 * second vers Discussions (il concerne les médias reçus). Un réglage, un
 * seul endroit.
 */
export default function SecurityScreen() {
  const { token, signOut } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  if (!token) {
    return <Redirect href="/login" />;
  }

  const submit = async () => {
    if (!token || busy) return;
    if (next.length < 8) {
      Alert.alert(fr.settings.passwordShortTitle, fr.settings.passwordShortBody);
      return;
    }
    if (next !== confirm) {
      Alert.alert(fr.settings.passwordMismatchTitle, fr.settings.passwordMismatchBody);
      return;
    }
    setBusy(true);
    try {
      await api.changePassword(token, current, next);
      Alert.alert(fr.settings.passwordChangedTitle, fr.settings.passwordChangedBody, [
        { text: fr.settings.passwordChangedAction, onPress: () => void signOut() },
      ]);
    } catch (cause) {
      Alert.alert(
        fr.settings.passwordFailedTitle,
        cause instanceof ApiError ? cause.message : fr.settings.serverError,
      );
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [
    styles.input,
    { color: theme.text, backgroundColor: theme.backgroundElement },
  ];

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.settings.security }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.four }]}>
        <SettingsSection title={fr.settings.passwordSection} note={fr.settings.passwordHint}>
          <View style={styles.form}>
            <View style={styles.formHeader}>
              <KeyRound size={22} color={theme.accentStrong} />
              <ThemedText type="smallBold">{fr.settings.password}</ThemedText>
            </View>
            <TextInput
              value={current}
              onChangeText={setCurrent}
              placeholder={fr.settings.passwordCurrent}
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              style={inputStyle}
            />
            <TextInput
              value={next}
              onChangeText={setNext}
              placeholder={fr.settings.passwordNew}
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              style={inputStyle}
            />
            <TextInput
              value={confirm}
              onChangeText={setConfirm}
              placeholder={fr.settings.passwordConfirm}
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              autoCapitalize="none"
              style={inputStyle}
            />
            <Button
              title={fr.settings.passwordSubmit}
              onPress={() => void submit()}
              loading={busy}
            />
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              style={styles.cancel}>
              <ThemedText type="small" themeColor="textSecondary">
                {fr.common.cancel}
              </ThemedText>
            </Pressable>
          </View>
        </SettingsSection>

        <SettingsSection title={fr.settings.sessionsSection}>
          <SettingsGroup>
            <SettingRow
              icon={Smartphone}
              label={fr.settings.devices}
              onPress={() => router.push('/settings/devices')}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection note={fr.settings.e2eeNote}>
          <SettingsGroup>
            <SettingRow icon={ShieldCheck} label={fr.settings.e2eeActive} />
          </SettingsGroup>
        </SettingsSection>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.four,
  },
  form: { gap: Spacing.two },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    minHeight: 48,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    ...Type.text,
  },
  cancel: { alignSelf: 'center', padding: Spacing.two },
});
