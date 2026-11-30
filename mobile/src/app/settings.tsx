import Constants from 'expo-constants';
import { Redirect, Stack, useRouter } from 'expo-router';
import {
  Bell,
  Clock,
  EyeOff,
  HardDrive,
  HelpCircle,
  Database,
  KeyRound,
  LogOut,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Smartphone,
  UserRound,
  Ban,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SettingRow } from '@/components/setting-row';
import { SettingsGroup, SettingsSection } from '@/components/settings-section';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { fr } from '@/i18n/fr';
import { api } from '@/lib/api';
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
  const insets = useSafeAreaInsets();
  const router = useRouter();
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
            <SettingRow
              icon={Database}
              label={fr.settings.accountData}
              onPress={() => router.push('/settings/account-data')}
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
          </SettingsGroup>
        </SettingsSection>
      </ScrollView>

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
});
