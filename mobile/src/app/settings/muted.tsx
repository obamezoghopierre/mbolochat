import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { ContentFeedback } from '@/lib/types';

/**
 * Comptes masqués.
 *
 * « Masquer cet auteur » existait dans le fil depuis le début : les
 * publications disparaissaient, mais rien ne permettait de revenir en arrière.
 * Les signaux sont conservés côté serveur (`/feedback`) ; cet écran les liste
 * et permet de les lever un par un.
 *
 * Les « Pas intéressé » sur des publications ne figurent pas ici : ils portent
 * sur un contenu précis, pas sur un compte, et n'ont pas de liste à montrer.
 */
export default function MutedAccountsScreen() {
  const { token } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [muted, setMuted] = useState<ContentFeedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      const list = await api.listFeedback(token);
      setMuted(list.filter((entry) => entry.targetType === 'author' && entry.author));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.settings.mutedLoadError);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!token) {
    return <Redirect href="/login" />;
  }

  const unmute = async (authorId: string) => {
    try {
      await api.unmuteAuthor(token, authorId);
      setMuted((previous) => previous.filter((item) => item.targetId !== authorId));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.settings.mutedActionError);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.settings.muted } } />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.four }}>
        {muted.length === 0 && !loading ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.empty}>
            {fr.settings.mutedEmpty}
          </ThemedText>
        ) : (
          <View style={[styles.group, { backgroundColor: theme.backgroundElement }]}>
            {muted.map((entry, index) => (
              <Pressable
                key={entry.targetId}
                onPress={() => void unmute(entry.targetId)}
                accessibilityRole="button"
                accessibilityLabel={`${fr.settings.unmute} ${entry.author?.displayName ?? ''}`}
                style={({ pressed }) => [
                  styles.row,
                  {
                    borderBottomColor: theme.border,
                    borderBottomWidth:
                      index === muted.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  },
                  pressed ? { backgroundColor: theme.backgroundSelected } : null,
                ]}>
                <Avatar
                  name={entry.author?.displayName ?? ''}
                  uri={entry.author?.avatarUrl ?? null}
                  size={40}
                />
                <View style={styles.rowBody}>
                  <ThemedText style={styles.rowName} numberOfLines={1}>
                    {entry.author?.displayName ?? ''}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    @{entry.author?.username ?? ''}
                  </ThemedText>
                </View>
                <ThemedText type="smallBold" style={{ color: theme.accentStrong }}>
                  {fr.settings.unmute}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        )}

        {error ? (
          <ThemedText type="small" style={[styles.error, { color: theme.danger }]}>
            {error}
          </ThemedText>
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  group: {
    borderRadius: Radii.md,
    overflow: 'hidden',
    marginHorizontal: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    paddingHorizontal: Spacing.three,
  },
  rowBody: { flex: 1, gap: Spacing.half },
  rowName: { fontWeight: '600' },
  empty: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
  error: {
    paddingHorizontal: Spacing.three,
    marginTop: Spacing.three,
  },
});
