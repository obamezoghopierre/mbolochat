import { Camera, ChevronLeft } from 'lucide-react-native';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import ReAnimated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedMetrics,
  FeedSurface,
  Radii,
  Spacing,
  Type,
} from '@/constants/theme';
import { fr } from '@/i18n/fr';
import type { FeedPost } from '@/lib/types';
import { COMMENTS_SHEET_SNAP_RATIO, CommentsSheet } from './pager/comments-sheet';
import { FLOW_TOP_BAR, FeedPager, type FeedPagerActions } from './pager/feed-pager';
import { isPlayableVideo } from './pager/feed-media';
import { OnMediaShadow } from './pager/feed-tokens';
import { useFeed } from './use-feed';
import { ReelsPostSkeleton } from './feed-skeleton';
import { useReportPublication } from './use-report-publication';

/**
 * Onglet « Réels » de la barre du bas : le fil vidéo dédié en plein écran,
 * page par page, comme l'onglet Reels d'Instagram.
 *
 * La barre de navigation est masquée (choix produit) : l'en-tête maison
 * ramène au fil, affiche le titre et l'appareil photo de création. Le même
 * lecteur sert aux Reels ouverts par-dessus le fil (`ReelsLayer`).
 *
 * Toutes les vidéos y entrent (`isPlayableVideo`) : une vidéo carrée ou paysage
 * est affichée en entier, lettrée, plutôt que d'être écartée — l'écarter
 * pouvait vider l'onglet alors que le serveur n'envoyait que du paysage, et
 * relancer le chargement en boucle.
 */
export function ReelsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { height: screenHeight } = useWindowDimensions();
  const [commentsPost, setCommentsPost] = useState<FeedPost | null>(null);

  // Barre du bas masquée pendant tout le séjour sur l'onglet : la vidéo prend
  // toute la hauteur, comme la visionneuse Reels ouverte depuis le fil.
  useEffect(() => {
    navigation.setOptions({
      tabBarHidden: true,
      tabBarStyle: { display: 'none', height: 0 },
    } as never);
    return () => {
      navigation.setOptions({
        tabBarHidden: false,
        tabBarStyle: undefined,
      } as never);
    };
  }, [navigation]);

  // Retour Android : revient au fil, comme la flèche de l'en-tête.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.navigate('/');
      return true;
    });
    return () => subscription.remove();
  }, []);

  // Le lecteur ne joue que si l'onglet est visible et l'app au premier plan.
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

  // Quand la feuille de commentaires s'ouvre, la vidéo se réduit en carte
  // au-dessus d'elle — même traitement que dans le fil.
  const sheetPosition = useSharedValue(screenHeight);
  useEffect(() => {
    if (!commentsPost) {
      sheetPosition.value = withTiming(screenHeight, { duration: 260 });
    }
  }, [commentsPost, screenHeight, sheetPosition]);
  const feedHeight = screenHeight;
  const sheetOpenTop = screenHeight * (1 - COMMENTS_SHEET_SNAP_RATIO);
  const cardTopLimit = feedHeight + Spacing.two;
  const feedTransformStyle = useAnimatedStyle(() => {
    const spaceAbove = Math.min(Math.max(sheetPosition.value, 0), screenHeight);
    const scale = Math.min(1, Math.max(0.2, (spaceAbove - Spacing.two) / feedHeight));
    const shrink = Math.min(
      1,
      Math.max(0, (cardTopLimit - spaceAbove) / (cardTopLimit - sheetOpenTop)),
    );
    const pinnedTy = spaceAbove - Spacing.two - (screenHeight + feedHeight * scale) / 2;
    return {
      transform: [{ translateY: pinnedTy * shrink }, { scale }],
    };
  });
  const feedRadiusStyle = useAnimatedStyle(() => {
    const spaceAbove = Math.min(Math.max(sheetPosition.value, 0), screenHeight);
    const scale = Math.min(1, Math.max(0.2, (spaceAbove - Spacing.two) / feedHeight));
    return {
      borderRadius: interpolate(scale, [1, 0.2], [0, 18]),
      overflow: 'hidden',
    };
  });

  const openCreate = useCallback(() => router.push('/create'), []);
  const backToFeed = useCallback(() => router.navigate('/'), []);

  return (
    <View style={styles.screen}>
      <ReAnimated.View style={[styles.screen, feedTransformStyle, feedRadiusStyle]}>
        <ReelsPager
          playbackActive={playbackActive}
          hideOverlays={commentsPost !== null}
          onOpenComments={setCommentsPost}
        />
      </ReAnimated.View>

      {/* En-tête sur la vidéo : retour au fil, titre, création — la barre du
          bas est masquée, c'est la seule navigation de l'onglet. */}
      <View
        pointerEvents="box-none"
        style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable
          onPress={backToFeed}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={fr.social.reelsBackToFeed}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
          <Icon icon={ChevronLeft} size={28} color={FeedSurface.onMedia} />
        </Pressable>
        <ThemedText accessibilityRole="header" style={[styles.title, OnMediaShadow]}>
          {fr.tabs.reels}
        </ThemedText>
        <Pressable
          onPress={openCreate}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={fr.social.createTitle}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
          <Icon icon={Camera} size={24} color={FeedSurface.onMedia} />
        </Pressable>
      </View>

      {commentsPost ? (
        <CommentsSheet
          post={commentsPost}
          onClose={() => setCommentsPost(null)}
          sheetPosition={sheetPosition}
        />
      ) : null}
    </View>
  );
}

/**
 * Fil vidéo plein écran de l'onglet Réels : `useFeed('for-you',
 * { format: 'video' })` filtré aux vidéos lisibles, paginé au fil du swipe.
 */
function ReelsPager({
  playbackActive,
  hideOverlays,
  onOpenComments,
}: {
  playbackActive: boolean;
  hideOverlays: boolean;
  onOpenComments: (post: FeedPost) => void;
}) {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const videos = useFeed('for-you', { format: 'video' });
  const report = useReportPublication(videos.notifyError);
  const items = useMemo(() => videos.items.filter(isPlayableVideo), [videos.items]);
  const loadMoreVideos = videos.loadMore;
  useEffect(() => {
    if (items.length === 0 && videos.status === 'ready' && videos.hasMore && !videos.loadingMore) {
      loadMoreVideos();
    }
  }, [items.length, videos.hasMore, videos.loadingMore, videos.status, loadMoreVideos]);
  const actions: FeedPagerActions = {
    toggleLike: videos.toggleLike,
    setReaction: videos.setReaction,
    dismiss: videos.dismiss,
    muteAuthor: videos.muteAuthor,
    toggleSave: videos.toggleSave,
    toggleRepost: videos.toggleRepost,
    follow: videos.follow,
    unfollow: videos.unfollow,
    remove: videos.remove,
    replacePost: videos.replacePost,
    edit: (post) => router.push(`/post/edit/${post.id}`),
    report: (post) => report.open(post),
    onOpenComments,
    notifyError: videos.notifyError,
  };
  // Barre du bas masquée : les overlays se calent sur la seule zone système.
  const bottomInset = insets.bottom + Spacing.four;
  return (
    <View style={styles.container} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      {height > 0 && items.length > 0 ? (
        <FeedPager
          mode="pager"
          items={items}
          height={height}
          barInset={bottomInset}
          // Ligne de progression juste au-dessus de la zone de gestes
          // (inset système), comme les Reels d'Instagram ; le rail et les
          // infos restent ancrés au-dessus de la même zone (géré par le pager).
          progressInset={insets.bottom}
          playbackActive={playbackActive}
          refreshing={videos.refreshing}
          hasMore={videos.hasMore}
          hideOverlays={hideOverlays}
          onLoadMore={videos.loadMore}
          onRefresh={videos.refresh}
          actions={actions}
        />
      ) : (
        <View
          style={[
            styles.emptyFill,
            {
              paddingTop: insets.top + FLOW_TOP_BAR,
              paddingBottom: bottomInset,
            },
          ]}>
          {renderReelsEmpty(videos)}
        </View>
      )}
      {items.length > 0 && videos.loadingMore ? (
        <View style={[styles.footer, { bottom: bottomInset + Spacing.five }]}>
          <ActivityIndicator color={FeedSurface.onMedia} />
        </View>
      ) : null}
      {items.length > 0 && videos.status === 'error' ? (
        <Pressable
          onPress={videos.loadMore}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.retry,
            styles.reelsRetry,
            { bottom: bottomInset + Spacing.five },
            pressed && styles.pressed,
          ]}>
          <ThemedText style={styles.retryText}>{fr.social.feedRetry}</ThemedText>
        </Pressable>
      ) : null}
      {report.sheet}
    </View>
  );
}

/** États vide, chargement et erreur du fil vidéo (partagé avec `ReelsLayer`). */
export function renderReelsEmpty(feed: ReturnType<typeof useFeed>) {
  if (feed.status === 'loading' || feed.loadingMore) {
    // Squelette vidéo plein écran plutôt qu'un spinner, comme les Reels
    // d'Instagram pendant leur chargement.
    return <ReelsPostSkeleton />;
  }
  if (feed.status === 'error' || feed.notice?.tone === 'error') {
    return (
      <View style={styles.centered}>
        <ThemedText style={[styles.centeredTitle, OnMediaShadow]}>
          {fr.social.feedErrorTitle}
        </ThemedText>
        <ThemedText style={[styles.centeredText, OnMediaShadow]}>
          {fr.social.feedErrorBody}
        </ThemedText>
        <Pressable
          onPress={feed.status === 'error' ? feed.retry : feed.loadMore}
          accessibilityRole="button"
          style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
          <ThemedText style={styles.retryText}>{fr.social.feedRetry}</ThemedText>
        </Pressable>
      </View>
    );
  }
  return (
    <ThemedText style={[styles.centeredText, OnMediaShadow]}>
      {fr.social.reelsEmpty}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: FeedSurface.background,
  },
  container: {
    flex: 1,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  headerButton: {
    width: FeedMetrics.touchTarget,
    height: FeedMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Type.screenTitle,
    flex: 1,
    color: FeedSurface.onMedia,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    position: 'absolute',
    alignSelf: 'center',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  centeredTitle: {
    ...Type.sectionTitle,
    color: FeedSurface.onMedia,
    textAlign: 'center',
  },
  centeredText: {
    ...Type.body,
    color: FeedSurface.onMediaSoft,
    textAlign: 'center',
    maxWidth: 320,
  },
  reelsRetry: {
    position: 'absolute',
    alignSelf: 'center',
  },
  retry: {
    marginTop: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMedia,
  },
  retryText: {
    ...Type.caption,
    fontWeight: '700',
    color: FeedSurface.onFollow,
  },
  pressed: {
    opacity: 0.7,
  },
});
