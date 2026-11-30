import { Redirect, Stack } from 'expo-router';
import { CalendarDays, Copy, Check, Trash2, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { SettingRow } from '@/components/setting-row';
import { SettingsGroup, SettingsSection } from '@/components/settings-section';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

/**
 * Compte et données.
 *
 * La suppression du compte ne figure pas dans la liste des paramètres : elle
 * vit ici, une section plus bas, derrière une explication. Instagram, Facebook
 * et TikTok la rangent tous dans une sous-couche du compte — un geste
 * irréversible ne doit pas se trouver à un tap d'une liste qu'on parcourt.
 */
export default function AccountDataScreen() {
  const { token, user, signOut } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [copied, setCopied] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const copyUsername = () => {
    void Clipboard.setStringAsync(user.username);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const requestDeletion = () => {
    Alert.alert(fr.settings.deleteTitle, fr.settings.deleteBody, [
      { text: fr.common.cancel, style: 'cancel' },
      { text: fr.settings.deleteContinue, style: 'destructive', onPress: () => setDeleteOpen(true) },
    ]);
  };

  const confirmDeletion = async () => {
    if (!token || deleting) return;
    setDeleting(true);
    try {
      await api.deleteAccount(token, deletePassword);
      setDeleteOpen(false);
      setDeletePassword('');
      Alert.alert(fr.settings.deleteScheduledTitle, fr.settings.deleteScheduledBody, [
        { text: fr.common.close, onPress: () => void signOut() },
      ]);
    } catch (cause) {
      Alert.alert(
        fr.settings.deleteFailedTitle,
        cause instanceof ApiError ? cause.message : fr.settings.deleteFailedBody,
      );
    } finally {
      setDeleting(false);
    }
  };

  const memberSince = new Date(user.createdAt).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.settings.accountData }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.four }]}>
        <SettingsSection title={fr.settings.identitySection}>
          <SettingsGroup>
            <SettingRow
              icon={UserRound}
              label={fr.settings.usernameField}
              value={`@${user.username}`}
              onPress={copyUsername}
            />
            <SettingRow
              icon={UserRound}
              label={fr.settings.displayNameField}
              value={user.displayName}
            />
            <SettingRow icon={CalendarDays} label={fr.settings.memberSince} value={memberSince} />
            <SettingRow
              icon={copied ? Check : Copy}
              label={copied ? fr.settings.copied : fr.settings.copyUsername}
              onPress={copyUsername}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.dangerSection} note={fr.settings.dangerHint}>
          <SettingsGroup>
            <SettingRow
              icon={Trash2}
              label={fr.settings.deleteAccount}
              destructive
              onPress={requestDeletion}
            />
          </SettingsGroup>
        </SettingsSection>
      </ScrollView>

      <BottomSheet
        visible={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setDeletePassword('');
        }}
        title={fr.settings.deleteAccount}
        subtitle={fr.settings.deleteBody}>
        <View style={styles.deleteSheet}>
          <TextInput
            value={deletePassword}
            onChangeText={setDeletePassword}
            placeholder={fr.settings.deletePassword}
            placeholderTextColor={theme.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            style={[
              styles.passwordInput,
              { color: theme.text, backgroundColor: theme.backgroundElement },
            ]}
          />
          <Pressable
            onPress={() => void confirmDeletion()}
            disabled={!deletePassword || deleting}
            accessibilityRole="button"
            accessibilityState={{ disabled: !deletePassword || deleting }}
            style={({ pressed }) => [
              styles.deleteButton,
              { backgroundColor: theme.backgroundElement },
              (pressed || !deletePassword || deleting) && { opacity: 0.7 },
            ]}>
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              {deleting ? fr.settings.deleting : fr.settings.deleteConfirm}
            </ThemedText>
          </Pressable>
        </View>
      </BottomSheet>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.four,
  },
  deleteSheet: { gap: Spacing.two, paddingBottom: Spacing.three },
  passwordInput: {
    minHeight: 48,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    ...Type.text,
  },
  deleteButton: {
    minHeight: 48,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
