import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { fr } from '@/i18n/fr';
import { useAuth } from '@/lib/auth-context';
import {
  ConnectionsList,
  type ConnectionKind,
} from '@/features/social/connections/connections-list';

/**
 * Écran dédié aux listes d'abonnés / d'abonnements, ouvert par un lien
 * profond. Sur le profil, la `ConnectionsSheet` fait le même travail sans
 * quitter la page : les deux partagent `ConnectionsList`.
 */
export default function ProfileConnectionsScreen() {
  const { id, kind: kindParam } = useLocalSearchParams<{
    id: string;
    kind?: string;
  }>();
  const kind: ConnectionKind =
    kindParam === 'following' ? 'following' : 'followers';
  const { token } = useAuth();

  if (!token) return <Redirect href="/login" />;

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          title: kind === 'followers' ? fr.social.followers : fr.social.following,
        }}
      />
      {id ? <ConnectionsList userId={id} kind={kind} /> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
