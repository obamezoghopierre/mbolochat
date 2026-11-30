import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontWeight, Radii, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { loadProfileConnections, type ProfileConnection } from '@/lib/profile-connections-api';

type ConnectionKind = 'followers' | 'following';
type FollowStatus = 'none' | 'pending' | 'accepted';

/** Libellé compact du bouton, aux mots d'Instagram (« Abonné », « Suivre en retour »). */
function followLabel(status: FollowStatus, followsViewer: boolean): string {
  if (status === 'accepted') {
    return fr.social.followingCompact;
  }
  if (status === 'pending') {
    return fr.social.requested;
  }
  return followsViewer ? fr.social.followBack : fr.social.follow;
}

export default function ProfileConnectionsScreen() {
  const { id, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: string }>();
  const kind: ConnectionKind = kindParam === 'following' ? 'following' : 'followers';
  const { token } = useAuth();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<ProfileConnection[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Relation du visiteur, telle que la liste la renvoie puis telle qu'on la modifie. */
  const [followByUser, setFollowByUser] = useState<Record<string, FollowStatus>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      const page = await loadProfileConnections(token, id, kind);
      setItems(page.items);
      setCursor(page.nextCursor);
      setFollowByUser((current) => {
        const next = { ...current };
        for (const item of page.items) {
          // L'état local (une action déjà faite) prime sur la réponse serveur.
          next[item.id] = current[item.id] ?? item.followStatus ?? 'none';
        }
        return next;
      });
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.social.connectionError);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id, kind, token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const loadMore = useCallback(async () => {
    if (!token || !id || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await loadProfileConnections(token, id, kind, cursor);
      setItems((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !known.has(item.id))];
      });
      setFollowByUser((current) => {
        const next = { ...current };
        for (const item of page.items) {
          next[item.id] = current[item.id] ?? item.followStatus ?? 'none';
        }
        return next;
      });
      setCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.social.connectionError);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, id, kind, loadingMore, token]);

  /**
   * Suivre, retirer une demande ou se désabonner. Une seule ligne travaille à
   * la fois : les autres boutons restent utilisables, contrairement à la
   * version qui les grisait tous pendant l'appel.
   */
  const toggleFollow = useCallback(
    async (connection: ProfileConnection) => {
      if (!token || busyId) return;
      const status = followByUser[connection.id] ?? connection.followStatus ?? 'none';
      setBusyId(connection.id);
      try {
        const result =
          status === 'none'
            ? await api.followUser(token, connection.id)
            : await api.unfollowUser(token, connection.id);
        setFollowByUser((previous) => ({ ...previous, [connection.id]: result.status }));
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : fr.social.followError);
      } finally {
        setBusyId(null);
      }
    },
    [busyId, followByUser, token],
  );

  if (!token) return <Redirect href="/login" />;

  const renderItem = ({ item }: { item: ProfileConnection }) => {
    const status = followByUser[item.id] ?? item.followStatus ?? 'none';
    const followsViewer = item.followsViewer ?? false;
    const label = followLabel(status, followsViewer);
    const busy = busyId === item.id;
    return (
      <View style={[styles.row, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => router.push(`/user/${item.id}`)}
          style={({ pressed }) => [styles.identity, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={item.displayName}>
          <Avatar name={item.displayName} uri={item.avatarUrl} size={48} shape="circle" />
          <View style={styles.copy}>
            <ThemedText numberOfLines={1} style={styles.name}>
              {item.displayName}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              @{item.username}
            </ThemedText>
          </View>
        </Pressable>
        <Pressable
          onPress={() => void toggleFollow(item)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: busy, busy }}
          style={({ pressed }) => [
            styles.followButton,
            { backgroundColor: status === 'none' ? theme.accent : theme.backgroundElement },
            (pressed || busy) && styles.pressed,
          ]}>
          {busy ? (
            <ActivityIndicator
              size="small"
              color={status === 'none' ? theme.onAccent : theme.text}
            />
          ) : (
            <ThemedText
              type="small"
              numberOfLines={1}
              style={[
                styles.followLabel,
                { color: status === 'none' ? theme.onAccent : theme.text },
              ]}>
              {label}
            </ThemedText>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{ title: kind === 'followers' ? fr.social.followers : fr.social.following }}
      />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + Spacing.four }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading ? (
            <View style={styles.state}>
              <ActivityIndicator color={theme.accent} />
            </View>
          ) : error ? (
            <View style={styles.state}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
                {error}
              </ThemedText>
              <Pressable onPress={() => void load()} accessibilityRole="button">
                <ThemedText type="link">{fr.common.retry}</ThemedText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.state}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
                {kind === 'followers' ? fr.social.followersNone : fr.social.followingNone}
              </ThemedText>
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footer}>
              <ActivityIndicator color={theme.accent} />
            </View>
          ) : cursor ? (
            <Pressable
              onPress={() => void loadMore()}
              style={styles.footer}
              accessibilityRole="button">
              <ThemedText type="link">{fr.social.repostsMore}</ThemedText>
            </Pressable>
          ) : error && items.length > 0 ? (
            <Pressable
              onPress={() => void loadMore()}
              style={styles.footer}
              accessibilityRole="button">
              <ThemedText type="link">{fr.common.retry}</ThemedText>
            </Pressable>
          ) : undefined
        }
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { flexGrow: 1, paddingHorizontal: Spacing.three },
  row: {
    minHeight: Spacing.six,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half },
  name: { ...Type.body, fontWeight: FontWeight.semibold },
  followButton: {
    minHeight: Spacing.five,
    minWidth: Spacing.six,
    paddingHorizontal: Spacing.three,
    borderRadius: Radii.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followLabel: { fontWeight: FontWeight.semibold },
  pressed: { opacity: 0.75 },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  stateText: { textAlign: 'center' },
  footer: { alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
});
