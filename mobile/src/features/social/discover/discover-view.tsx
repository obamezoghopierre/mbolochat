import { Bookmark, Flag, EyeOff, Repeat2 } from 'lucide-react-native';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet } from '@/components/action-sheet';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing, TabBarHeight } from '@/constants/theme';
import { CommentsSheet } from '@/features/social/feed/pager/comments-sheet';
import { type FeedPagerActions } from '@/features/social/feed/pager/feed-pager';
import { ReelsLayer } from '@/features/social/feed/reels-layer';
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
  onReelsOpenChange,
  isActive = false,
}: {
  /**
   * Hauteur réservée au-dessus de la grille : dans le fil, la barre d'onglets
   * du haut occupe déjà la zone.
   */
  topPadding?: number;
  /** Onglet Découvrir visible : le défilement de la grille pilote les barres. */
  isActive?: boolean;
  /** Prévient le fil quand le lecteur Reels est ouvert (barre du haut masquée). */
  onReelsOpenChange?: (open: boolean) => void;
}) {
  const { token, user } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Même logique que le fil : la bannière suit uniquement la joignabilité
  // prouvée par les requêtes (`apiHealth`), pas `expo-network` qui annonce
  // « hors ligne » à tort au démarrage.
  const [apiHealth, setApiHealth] = useState<boolean | null>(apiReachable());
  useEffect(() => subscribeApiHealth(setApiHealth), []);
  const offline = apiHealth === false;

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
  // Média ouvert dans le lecteur plein écran (comme le tap sur une
  // publication du fil) ; les textes, absents de la grille, gardent la
  // visionneuse en repli.
  const [reels, setReels] = useState<{ index: number } | null>(null);
  const [commentsPost, setCommentsPost] = useState<FeedPost | null>(null);
  const { height: screenHeight } = useWindowDimensions();
  const navigation = useNavigation();
  // Publication sur laquelle la longue-pression a ouvert le menu rapide.
  const [menu, setMenu] = useState<{ post: FeedPost; index: number } | null>(null);
  const report = useReportPublication((message) => setNotice(message));

  // Le lecteur ne joue que si l'écran est visible et l'app au premier plan.
  const [screenFocused, setScreenFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      return () => setScreenFocused(false);
    }, []),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);
  const playbackActive = screenFocused && appActive;

  // Liste réellement affichée par la visionneuse, et index borné : un
  // « Pas intéressé » peut raccourcir la liste pendant qu'elle est ouverte.
  const viewerItems = viewer ? feed.items : [];
  const viewerIndex = viewer
    ? Math.min(viewer.index, Math.max(0, viewerItems.length - 1))
    : 0;

  // Séquence de départ : la vignette touchée puis les autres médias de la
  // grille (photos, carrousels, vidéos — la visionneuse unique), comme
  // `reelSeed` du fil ; la suite vient du fil vidéo de l'onglet Réels.
  const reelsPost = reels ? feed.items[reels.index] : null;
  const reelSeed = useMemo(() => {
    if (!reels || !reelsPost || reelsPost.format === 'text') {
      return [];
    }
    return [
      reelsPost,
      ...feed.items
        .slice(reels.index + 1)
        .filter((post) => post.format !== 'text'),
    ];
  }, [feed.items, reels, reelsPost]);
  // Lecteur réellement ouvert : une « Pas intéressé » peut vider la graine.
  const reelsOpen = reels !== null && reelSeed.length > 0;

  const closeViewer = () => {
    // Retour à la vignette ouverte, comme un retour d'écran publication.
    setViewer((current) => {
      if (current?.gridIndex !== undefined) {
        gridRef.current?.scrollToIndex(current.gridIndex);
      }
      return null;
    });
  };

  const closeReels = useCallback(() => {
    setReels((current) => {
      if (current) {
        gridRef.current?.scrollToIndex(current.index);
      }
      return null;
    });
  }, []);

  // Visionneuse ou Reels plein écran : la barre d'onglets se masque, comme
  // les Reels du fil — le média prend toute la hauteur de l'écran.
  const overlayOpen = viewer !== null || reelsOpen;
  useEffect(() => {
    const hidden = overlayOpen;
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
  }, [navigation, overlayOpen]);

  // Le fil masque sa barre d'onglets du haut pendant le lecteur Reels.
  useEffect(() => {
    onReelsOpenChange?.(reelsOpen);
  }, [onReelsOpenChange, reelsOpen]);

  // Retour Android : ferme les Reels avant de quitter l'écran.
  useEffect(() => {
    if (!reelsOpen) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeReels();
      return true;
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reelsOpen]);

  // Ouvre la visionneuse unique sur la grille : callback stable pour que
  // les vignettes mémorisées ne se rerendent pas sans raison. Tout média
  // (photo, carrousel, vidéo) passe par le lecteur plein écran, comme le
  // tap sur une publication du fil ; le texte garde l'ancienne visionneuse.
  const openGridPost = useCallback(
    (_post: FeedPost, index: number) => {
      const target = feed.items[index];
      if (target && target.format !== 'text') {
        setViewer(null);
        setReels({ index });
      } else {
        setReels(null);
        setViewer({ index, gridIndex: index });
      }
    },
    [feed.items],
  );

  // Actions du lecteur : celles de la grille pour la séquence de départ.
  const reelActions = useMemo<FeedPagerActions>(
    () => ({
      toggleLike: (post) => {
        feed.actions.toggleLike(post);
        return Promise.resolve();
      },
      setReaction: (post, kind) => {
        feed.actions.setReaction(post, kind);
        return Promise.resolve();
      },
      dismiss: (post) => {
        feed.actions.dismiss(post);
        return Promise.resolve();
      },
      muteAuthor: (post) => {
        feed.actions.muteAuthor(post);
        return Promise.resolve();
      },
      toggleSave: (post) => {
        feed.actions.toggleSave(post);
        return Promise.resolve();
      },
      toggleRepost: (post) => {
        feed.actions.toggleRepost(post);
        return Promise.resolve();
      },
      follow: (post) => {
        feed.actions.follow(post);
        return Promise.resolve();
      },
      unfollow: (post) => feed.actions.unfollow(post),
      remove: (post) => {
        feed.actions.remove(post);
        return Promise.resolve();
      },
      replacePost: (post) => feed.actions.replacePost(post),
      edit: (post) =>
        router.push(
          post.format === 'text' ? `/create/text?id=${post.id}` : `/post/edit/${post.id}`,
        ),
      report: (post) => report.open(post),
      onOpenComments: (post) => setCommentsPost(post),
      notifyError: (message) => setNotice(message),
    }),
    [feed.actions, report],
  );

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
            <ThemedText type="smallBold" style={{ color: theme.accentStrong }}>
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
          isActive={isActive}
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

      {reelsOpen ? (
        <ReelsLayer
          // Nouvelle ouverture = nouvelle séquence, en partant de la vignette.
          key={reelsPost?.id ?? ''}
          tab="for-you"
          seed={reelSeed}
          homeActions={reelActions}
          onOpenComments={setCommentsPost}
          height={screenHeight}
          // Barre du bas masquée : même calage que le lecteur du fil.
          barInset={insets.bottom + Spacing.four}
          progressInset={insets.bottom}
          topInset={insets.top}
          playbackActive={playbackActive && commentsPost === null}
          hideOverlays={commentsPost !== null}
          // Visionneuse unique : photos et carrousels en plein écran aussi.
          forceFullScreen
          onClose={closeReels}
        />
      ) : null}

      {commentsPost ? (
        <CommentsSheet post={commentsPost} onClose={() => setCommentsPost(null)} />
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
