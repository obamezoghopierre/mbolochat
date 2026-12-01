import { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { CompactButton, FeedSurface, Spacing, Type } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { fr } from "@/i18n/fr";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  loadProfileConnections,
  type ProfileConnection,
} from "@/lib/profile-connections-api";

export type ConnectionKind = "followers" | "following";

/**
 * Liste paginée des abonnés ou des abonnements d'un profil : lignes avatar +
 * nom + bouton Suivre, chargement à la demande et au défilement. Partagée
 * entre l'écran `/profile/connections/[id]` et la feuille `ConnectionsSheet`.
 */
export function ConnectionsList({
  userId,
  kind,
  inSheet = false,
}: {
  userId: string;
  kind: ConnectionKind;
  /** Dans une `BottomSheet` : le défilement cède le pas au glissement de la feuille. */
  inSheet?: boolean;
}) {
  const { token, user } = useAuth();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<ProfileConnection[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followStatus, setFollowStatus] = useState<
    Record<string, "none" | "pending" | "accepted">
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  /** L'API est l'autorité : chaque page remplace les états qu'elle contient. */
  const mergeStatuses = useCallback((connections: ProfileConnection[]) => {
    setFollowStatus((previous) => {
      const next = { ...previous };
      for (const connection of connections) {
        next[connection.id] = connection.followStatus ?? "none";
      }
      return next;
    });
  }, []);

  const load = useCallback(async () => {
    if (!token || !userId) return;
    setLoading(true);
    try {
      const page = await loadProfileConnections(token, userId, kind);
      setItems(page.items);
      mergeStatuses(page.items);
      setCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.social.followError);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [kind, mergeStatuses, token, userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const loadMore = useCallback(async () => {
    if (!token || !userId || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await loadProfileConnections(token, userId, kind, cursor);
      setItems((current) => {
        const known = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...page.items.filter((item) => !known.has(item.id)),
        ];
      });
      mergeStatuses(page.items);
      setCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.social.followError);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, kind, loadingMore, mergeStatuses, token, userId]);

  const toggleFollow = useCallback(
    async (connectionId: string) => {
      if (!token || busyId || connectionId === user?.id) return;
      const current = followStatus[connectionId] ?? "none";
      setBusyId(connectionId);
      try {
        const result =
          current === "none"
            ? await api.followUser(token, connectionId)
            : await api.unfollowUser(token, connectionId);
        setFollowStatus((previous) => ({
          ...previous,
          [connectionId]: result.status,
        }));
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : fr.social.followError);
      } finally {
        setBusyId(null);
      }
    },
    [busyId, followStatus, token, user?.id],
  );

  const renderItem = ({ item }: { item: ProfileConnection }) => {
    const status = followStatus[item.id] ?? item.followStatus ?? "none";
    // « Suivre en retour » quand c'est ce compte qui suit le visiteur :
    // sans ce libellé, les deux sens de l'abonnement se confondent.
    const label =
      status === "accepted"
        ? fr.social.unfollow
        : status === "pending"
          ? fr.social.requested
          : item.followsViewer
            ? fr.social.followBack
            : fr.social.follow;
    return (
      <View style={[styles.row, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => router.push(`/user/${item.id}`)}
          style={styles.identity}
          accessibilityRole="button"
          accessibilityLabel={item.displayName}
        >
          <Avatar name={item.displayName} uri={item.avatarUrl} size={48} />
          <View style={styles.copy}>
            <ThemedText numberOfLines={1} style={styles.name}>
              {item.displayName}
            </ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              numberOfLines={1}
            >
              @{item.username}
            </ThemedText>
          </View>
        </Pressable>
        {item.id === user?.id ? null : (
          <Pressable
            onPress={() => void toggleFollow(item.id)}
            disabled={busyId === item.id}
            accessibilityRole="button"
            accessibilityLabel={label}
            hitSlop={CompactButton.hitSlop}
            style={({ pressed }) => [
              styles.followButton,
              {
                // Jaune de marque, comme les autres boutons « Suivre » de
                // l'app (fil, suggestions) : un bleu ici faisait de cette
                // feuille une exception visuelle.
                backgroundColor:
                  status === "none" ? FeedSurface.follow : theme.backgroundElement,
              },
              pressed && styles.pressed,
            ]}
          >
            {busyId === item.id ? (
              <ActivityIndicator
                size="small"
                color={status === "none" ? FeedSurface.onFollow : theme.text}
              />
            ) : (
              <ThemedText
                type="small"
                style={{
                  color: status === "none" ? FeedSurface.onFollow : theme.text,
                }}
              >
                {label}
              </ThemedText>
            )}
          </Pressable>
        )}
      </View>
    );
  };

  // `BottomSheetFlatList` coordonne le défilement avec le geste de la feuille
  // (le drag vers le bas ne doit pas voler le scroll) ; hors feuille, la
  // `FlatList` classique suffit.
  const Scrollable = inSheet ? BottomSheetFlatList : FlatList;

  return (
    <ThemedView style={styles.container}>
      <Scrollable
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + Spacing.four },
        ]}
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
            <ActivityIndicator color={theme.accentStrong} style={styles.state} />
          ) : (
            <View style={styles.state}>
              <ThemedText type="small" themeColor="textSecondary">
                {error ??
                  (kind === "followers"
                    ? fr.social.followersEmpty
                    : fr.social.followingEmpty)}
              </ThemedText>
              {error ? (
                <Pressable
                  onPress={() => void load()}
                  accessibilityRole="button"
                >
                  <ThemedText type="link">{fr.common.retry}</ThemedText>
                </Pressable>
              ) : null}
            </View>
          )
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={theme.accentStrong} style={styles.footer} />
          ) : cursor ? (
            <Pressable
              onPress={() => void loadMore()}
              style={styles.footer}
              accessibilityRole="button"
            >
              <ThemedText type="link">{fr.social.repostsMore}</ThemedText>
            </Pressable>
          ) : error && items.length > 0 ? (
            <Pressable
              onPress={() => void loadMore()}
              style={styles.footer}
              accessibilityRole="button"
            >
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
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half },
  name: { ...Type.body },
  followButton: {
    height: CompactButton.height,
    minWidth: Spacing.six,
    paddingHorizontal: CompactButton.paddingHorizontal,
    borderRadius: CompactButton.radius,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.75 },
  state: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    padding: Spacing.four,
  },
  footer: {
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.three,
  },
});
