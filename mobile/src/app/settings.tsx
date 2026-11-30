import Constants from 'expo-constants';
import { Redirect, Stack, useRouter } from 'expo-router';
import {
  Bell,
  Clock,
  EyeOff,
  HardDrive,
  HelpCircle,
  KeyRound,
  LogOut,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserRound,
  Ban,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { SettingRow } from '@/components/setting-row';
import { SettingsGroup, SettingsSection } from '@/components/settings-section';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

/**
 * Racine des réglages.
 *
 * Six sections, dans l'ordre où on les cherche : son compte, ce que les autres
 * voient, ce qui sonne, l'apparence, les données, l'aide. Chaque ligne mène
 * directement à son écran — les réglages de sécurité, de présence, de
 * conversations masquées et de comptes bloqués existaient déjà mais n'étaient
 * joignables qu'en passant par « Compte » ou « Confidentialité ».
 */
export default function SettingsScreen() {
  const { token, user, signOut } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deviceCount, setDeviceCount] = useState<number | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    api
      .listSessions(token)
      .then((sessions) => {
        if (!cancelled) {
          setDeviceCount(sessions.length);
        }
      })
      .catch(() => {
        /* le compte de sessions est décoratif : pas d'erreur à l'écran */
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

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

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.settings.title }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.four }]}>
        <SettingsSection title={fr.settings.account}>
          <SettingsGroup>
            <SettingRow
              icon={UserRound}
              label={fr.settings.profileRow}
              value={`@${user.username}`}
              copyValue={user.username}
              onPress={() => router.push('/profile/edit')}
            />
            <SettingRow
              icon={KeyRound}
              label={fr.settings.password}
              onPress={() => router.push('/settings/security')}
            />
            <SettingRow
              icon={Smartphone}
              label={fr.settings.devices}
              value={deviceCount === null ? undefined : fr.settings.devicesValue(deviceCount)}
              onPress={() => router.push('/settings/devices')}
            />
            <SettingRow
              icon={MapPin}
              label={fr.location.title}
              onPress={() => router.push('/settings/location')}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.privacy}>
          <SettingsGroup>
            <SettingRow
              icon={ShieldCheck}
              label={fr.settings.privacyCenter}
              onPress={() => router.push('/settings/privacy')}
            />
            <SettingRow
              icon={Clock}
              label={fr.settings.presence}
              onPress={() => router.push('/settings/presence')}
            />
            <SettingRow
              icon={EyeOff}
              label={fr.settings.hiddenChats}
              onPress={() => router.push('/settings/hidden')}
            />
            <SettingRow
              icon={Ban}
              label={fr.settings.blocked}
              onPress={() => router.push('/settings/blocked')}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.notifications}>
          <SettingsGroup>
            <SettingRow
              icon={Bell}
              label={fr.settings.notificationsTitle}
              onPress={() => router.push('/settings/notifications')}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.discussions}>
          <SettingsGroup>
            <SettingRow
              icon={MessageSquare}
              label={fr.settings.appearance}
              onPress={() => router.push('/settings/discussions')}
            />
            <SettingRow
              icon={Phone}
              label={fr.settings.callsTitle}
              onPress={() => router.push('/settings/calls')}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.storage}>
          <SettingsGroup>
            <SettingRow
              icon={HardDrive}
              label={fr.settings.dataRow}
              onPress={() => router.push('/settings/storage')}
            />
          </SettingsGroup>
        </SettingsSection>

        <SettingsSection title={fr.settings.about}>
          <SettingsGroup>
            <SettingRow
              icon={HelpCircle}
              label={fr.settings.aboutTitle}
              value={Constants.expoConfig?.version ?? '1.0.0'}
              onPress={() => router.push('/settings/help')}
            />
            <SettingRow icon={LogOut} label={fr.settings.logout} onPress={() => void signOut()} />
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
          <SettingRow
            icon={Trash2}
            label={deleting ? fr.settings.deleting : fr.settings.deleteConfirm}
            destructive
            onPress={() => void confirmDeletion()}
            disabled={!deletePassword || deleting}
            last
            style={[styles.deleteButton, { backgroundColor: theme.backgroundElement }]}
          />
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
  deleteButton: { borderRadius: Radii.md },
});
