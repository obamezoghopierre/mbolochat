import { Bookmark, Flag, EyeOff, Repeat2 } from 'lucide-react-native';
import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet } from '@/components/action-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing, TabBarHeight } from '@/constants/theme';
import { DiscoverViewer } from '@/features/social/discover/discover-viewer';
import {
  DiscoverExploreGrid,
  type DiscoverExploreGridHandle,
} from '@/features/social/discover/discover-explore-grid';
import { readDiscoverSnapshot } from '@/features/social/discover/discover-snapshot';
import { useDiscoverFeed } from '@/features/social/discover/use-discover-feed';
import { useReportPublication } from '@/features/social/feed/use-report-publication';
import { useTheme } from '@/hooks/use-theme';
import { discoverFr } from '@/i18n/discover-fr';
import { fr } from '@/i18n/fr';
import { apiReachable, subscribeApiHealth } from '@/lib/api-health';
import { useAuth } from '@/lib/auth-context';
import type { FeedPost } from '@/lib/types';

/**
 * Découvrir : mosaïque Explorer plein écran (une seule grille continue, sans
 * rail ni section), en onglet du fil. La recherche vit sur sa propre page,
 * ouverte par la loupe du fil (`/search`) — pas de champ ici.
 *
 * La grille et le visionneuse portent chacun une liste vivante ; la
 * visionneuse lit celle de la grille, donc une réaction ou un « Pas
 * intéressé » pris dedans met à jour la vignette d'origine au retour.
 */
export function DiscoverView({
  topPadding,
}: {
  /**
   * Hauteur réservée au-dessus de la grille : dans le fil, la barre d'onglets
   * du haut occupe déjà la zone.
   */
  topPadding?: number;
}) {
  const { token, user } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const network = useNetworkState();
  // Même logique que le fil : `expo-network` peut annoncer « hors ligne »
  // à tort ; la bannière suit la joignabilité réelle de l'API.
  const [apiHealth, setApiHealth] = useState<boolean | null>(apiReachable());
  useEffect(() => subscribeApiHealth(setApiHealth), []);
  const offline =
    apiHealth === false ||
    ((network.isConnected === false || network.isInternetReachable === false) &&
      apiHealth !== true);

  // Première page de la grille gardée sur l'appareil : les vignettes
  // s'affichent tout de suite, le réseau les remplace en arrière-plan.
  const initialPage = useMemo(
    () => (user?.id ? readDiscoverSnapshot(user.id) : null),
    [user],
  );

  // L'API de la grille ne renvoie pas l'état du lecteur : la grille démarre
  // sans réaction ni signet, et la visionneuse récupère le détail exact de
  // la publication ouverte.
  const hydrate = useMemo(
    () => ({ viewer: { reaction: null, followingAuthor: false } }),
    [],
  );

  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) {
      return;
    }
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const feed = useDiscoverFeed({
    token: token ?? '',
    initialPage,
    hydrate,
    onError: setNotice,
  });

  const gridRef = useRef<DiscoverExploreGridHandle | null>(null);
  const [viewer, setViewer] = useState<{ index: number; gridIndex?: number } | null>(
    null,
  );
  const navigation = useNavigation();
  // Publication sur laquelle la longue-pression a ouvert le menu rapide.
  const [menu, setMenu] = useState<{ post: FeedPost; index: number } | null>(null);
  const report = useReportPublication((message) => setNotice(message));

  // Liste réellement affichée par la visionneuse, et index borné : un
  // « Pas intéressé » peut raccourcir la liste pendant qu'elle est ouverte.
  const viewerItems = viewer ? feed.items : [];
  const viewerIndex = viewer
    ? Math.min(viewer.index, Math.max(0, viewerItems.length - 1))
    : 0;

  // Visionneuse plein écran : la barre d'onglets se masque, comme les
  // Reels du fil — le média prend toute la hauteur de l'écran.
  useEffect(() => {
    const hidden = viewer !== null;
    navigation.setOptions({
      tabBarHidden: hidden,
      // Le conteneur du tab bar doit aussi se rétracter, sinon React
      // Navigation réserve 58 px vides sous le média.
      tabBarStyle: hidden ? { display: 'none', height: 0 } : undefined,
    } as never);
    return () => {
      navigation.setOptions({
        tabBarHidden: false,
        tabBarStyle: undefined,
      } as never);
    };
  }, [navigation, viewer]);

  const closeViewer = () => {
    // Retour à la vignette ouverte, comme un retour d'écran publication.
    setViewer((current) => {
      if (current?.gridIndex !== undefined) {
        gridRef.current?.scrollToIndex(current.gridIndex);
      }
      return null;
    });
  };

  // Ouvre la visionneuse sur la grille : callback stable pour que les
  // vignettes mémorisées ne se rerendent pas sans raison.
  const openGridPost = useCallback((_post: FeedPost, index: number) => {
    setViewer({ index, gridIndex: index });
  }, []);

  const handleDoubleTapLike = useCallback(
    (post: FeedPost) => {
      feed.actions.toggleLike(post);
    },
    [feed.actions],
  );

  const closeTileMenu = () => {
    setMenu(null);
  };

  return (
    <ThemedView style={styles.screen}>
      <View style={{ flex: 1, paddingTop: topPadding ?? insets.top + Spacing.two }}>
        {offline ? (
          <View style={[styles.offlineBanner, { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText type="small" themeColor="textSecondary">{discoverFr.offline}</ThemedText>
          </View>
        ) : null}

        {notice ? (
          <View style={[styles.notice, { backgroundColor: theme.backgroundSelected }]}>
            <ThemedText type="small" style={{ color: theme.text }}>
              {notice}
            </ThemedText>
          </View>
        ) : null}

        {feed.freshCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              feed.freshCount > 1
                ? fr.social.freshPostsLabelPlural(feed.freshCount)
                : fr.social.freshPostsLabel(feed.freshCount)
            }
            onPress={() => {
              // Remonte en haut et recharge, comme la pastille du fil.
              gridRef.current?.scrollToIndex(0);
              feed.refresh();
            }}
            style={({ pressed }) => [
              styles.freshPill,
              { backgroundColor: theme.backgroundSelected },
              pressed && styles.pressed,
            ]}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {feed.freshCount > 1
                ? fr.social.freshPostsLabelPlural(feed.freshCount)
                : fr.social.freshPostsLabel(feed.freshCount)}
            </ThemedText>
          </Pressable>
        ) : null}

        <DiscoverExploreGrid
          ref={gridRef}
          items={feed.items}
          status={feed.status}
          refreshing={feed.refreshing}
          loadingMore={feed.loadingMore}
          moreError={feed.moreError}
          bottomInset={TabBarHeight + insets.bottom + Spacing.three}
          onTilePress={openGridPost}
          onTileDoubleTapLike={handleDoubleTapLike}
          onTileLongPress={(post, index) => setMenu({ post, index })}
          onRefresh={feed.refresh}
          onLoadMore={feed.loadMore}
          onRetryFirst={feed.retryFirst}
        />
      </View>

      {viewer && viewerItems.length > 0 ? (
        <DiscoverViewer
          items={viewerItems}
          initialIndex={viewerIndex}
          // La grille continue de charger pendant la lecture.
          hasMore={feed.cursor !== null}
          onLoadMore={feed.loadMore}
          onRefresh={feed.refresh}
          actions={feed.actions}
          onClose={closeViewer}
        />
      ) : null}

      {menu ? (
        <ActionSheet
          visible
          title={menu.post.author.displayName}
          subtitle={fr.social.postTitle}
          onClose={closeTileMenu}
          actions={[
            {
              key: 'open',
              label: fr.social.openPost,
              onPress: () => {
                closeTileMenu();
                openGridPost(menu.post, menu.index);
              },
            },
            {
              key: 'save',
              label: menu.post.viewer.saved
                ? fr.social.savedLabel
                : fr.social.saveLabel,
              icon: Bookmark,
              selected: menu.post.viewer.saved,
              onPress: () => {
                feed.actions.toggleSave(menu.post);
              },
            },
            {
              key: 'repost',
              label: menu.post.viewer.reposted
                ? fr.social.unrepostLabel
                : fr.social.repostLabel,
              icon: Repeat2,
              selected: menu.post.viewer.reposted,
              onPress: () => {
                feed.actions.toggleRepost(menu.post);
              },
            },
            {
              key: 'report',
              label: fr.social.reportPublication,
              icon: Flag,
              destructive: true,
              onPress: () => {
                closeTileMenu();
                report.open(menu.post);
              },
            },
            {
              key: 'dismiss',
              label: fr.social.notInterested,
              icon: EyeOff,
              destructive: true,
              onPress: () => {
                feed.actions.dismiss(menu.post);
              },
            },
          ]}
        />
      ) : null}
      {report.sheet}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  offlineBanner: {
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.sm,
  },
  notice: {
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.sm,
  },
  freshPill: {
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.full,
    alignSelf: 'flex-start',
  },
  pressed: {
    opacity: 0.7,
  },
});
