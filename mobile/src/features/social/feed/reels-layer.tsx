import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { FeedSurface, Radii, Spacing, Type } from '@/constants/theme';
import { fr } from '@/i18n/fr';
import type { FeedPost, FeedTab } from '@/lib/types';
import { isPlayableVideo } from './pager/feed-media';
import { FeedPager, type FeedPagerActions } from './pager/feed-pager';
import { useFeed } from './use-feed';
import { renderReelsEmpty } from './reels-view';

/**
 * Reels plein écran ouverts depuis une vidéo, comme Instagram : la vidéo
 * touchée et celles qui la suivent dans la source (fil d'accueil, grille
 * Découvrir), puis le fil vidéo dédié de l'onglet (`?format=video`), chargé
 * au fil du swipe. Les doublons avec la séquence de départ sont écartés.
 *
 * Partagé entre le fil (`feed-screen`) et l'onglet Découvrir.
 */
export function ReelsLayer({
  tab,
  seed,
  homeActions,
  onOpenComments,
  height,
  barInset,
  progressInset,
  topInset,
  playbackActive,
  hideOverlays,
  forceFullScreen = false,
  onClose,
}: {
  tab: FeedTab;
  seed: FeedPost[];
  homeActions: FeedPagerActions;
  onOpenComments: (post: FeedPost) => void;
  height: number;
  barInset: number;
  /** Distance au bord bas de la ligne de progression (sans barre : l'inset système). */
  progressInset: number;
  topInset: number;
  playbackActive: boolean;
  hideOverlays: boolean;
  /**
   * Visionneuse unifiée (grille Découvrir) : photos et carrousels gardent
   * le rail et la légende superposés, comme les vidéos — au lieu de la
   * carte du fil.
   */
  forceFullScreen?: boolean;
  onClose: () => void;
}) {
  const videos = useFeed(tab, { format: 'video' });
  const fallback = useFeed('for-you', {
    format: 'video',
    prefetch: tab !== 'for-you',
  });
  const usingFallback = tab !== 'for-you' && videos.status === 'ready' && !videos.hasMore;
  // La séquence de départ est figée à l'ouverture : la liste ne saute pas
  // sous le doigt si la source se recharge pendant le visionnage.
  const [seedIds] = useState(() => seed.map((post) => post.id));
  const homeById = useMemo(() => new Map(seed.map((post) => [post.id, post])), [seed]);
  const items = useMemo(() => {
    const head = seedIds
      .map((id) => homeById.get(id))
      .filter((post): post is FeedPost => Boolean(post));
    const taken = new Set(head.map((post) => post.id));
    const primaryMore = videos.items.filter(
      (post) => isPlayableVideo(post) && !taken.has(post.id),
    );
    primaryMore.forEach((post) => taken.add(post.id));
    const result = [...head, ...primaryMore];
    if (usingFallback) {
      const fallbackMore = fallback.items.filter(
        (post) => isPlayableVideo(post) && !taken.has(post.id),
      );
      result.push(...fallbackMore);
    }
    return result;
  }, [homeById, seedIds, videos.items, usingFallback, fallback.items]);
  const loadMoreVideos = videos.loadMore;
  const loadMoreFallback = fallback.loadMore;
  useEffect(() => {
    if (items.length === 0 && videos.status === 'ready' && videos.hasMore && !videos.loadingMore) {
      loadMoreVideos();
    }
  }, [items.length, videos.hasMore, videos.loadingMore, videos.status, loadMoreVideos]);
  useEffect(() => {
    if (
      usingFallback &&
      fallback.status === 'ready' &&
      fallback.hasMore &&
      !fallback.loadingMore &&
      items.length < 3
    ) {
      loadMoreFallback();
    }
  }, [usingFallback, fallback.status, fallback.hasMore, fallback.loadingMore, items.length, loadMoreFallback]);

  // Une action part vers la source qui détient la publication : la séquence
  // de départ pour les vignettes, le fil vidéo pour la suite.
  const actions = useMemo<FeedPagerActions>(() => {
    const home = (post: FeedPost) => homeById.has(post.id);
    return {
      ...homeActions,
      toggleLike: (post) => (home(post) ? homeActions.toggleLike(post) : videos.toggleLike(post)),
      setReaction: (post, kind) =>
        home(post) ? homeActions.setReaction(post, kind) : videos.setReaction(post, kind),
      dismiss: (post) => (home(post) ? homeActions.dismiss(post) : videos.dismiss(post)),
      muteAuthor: (post) =>
        home(post) ? homeActions.muteAuthor(post) : videos.muteAuthor(post),
      toggleSave: (post) =>
        home(post) ? homeActions.toggleSave(post) : videos.toggleSave(post),
      toggleRepost: (post) =>
        home(post) ? homeActions.toggleRepost(post) : videos.toggleRepost(post),
      follow: (post) => (home(post) ? homeActions.follow(post) : videos.follow(post)),
      unfollow: (post) => (home(post) ? homeActions.unfollow(post) : videos.unfollow(post)),
      remove: (post) => (home(post) ? homeActions.remove(post) : videos.remove(post)),
      replacePost: (post) =>
        home(post) ? homeActions.replacePost(post) : videos.replacePost(post),
      onOpenComments,
    };
  }, [homeActions, homeById, onOpenComments, videos]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <FeedPager
        mode="pager"
        items={items}
        initialIndex={0}
        height={height}
        barInset={barInset}
        progressInset={progressInset}
        forceFullScreen={forceFullScreen}
        playbackActive={playbackActive}
        refreshing={false}
        hasMore={usingFallback ? fallback.hasMore : videos.hasMore || videos.status === 'loading'}
        hideOverlays={hideOverlays}
        onLoadMore={usingFallback ? fallback.loadMore : videos.loadMore}
        onRefresh={() => undefined}
        actions={actions}
      />
      {items.length === 0 ? (
        <View
          style={[
            styles.emptyFill,
            styles.reelsEmpty,
            { paddingBottom: barInset },
          ]}>
          {renderReelsEmpty(usingFallback ? fallback : videos)}
        </View>
      ) : null}
      {items.length > 0 && videos.loadingMore ? (
        <View style={[styles.footer, { bottom: barInset + Spacing.five }]}>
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
            { bottom: barInset + Spacing.five },
            pressed && styles.pressed,
          ]}>
          <ThemedText style={styles.retryText}>{fr.social.feedRetry}</ThemedText>
        </Pressable>
      ) : null}
      {hideOverlays ? null : (
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={fr.social.reelsClose}
          style={({ pressed }) => [
            styles.reelsBack,
            { top: topInset + Spacing.two },
            pressed && styles.pressed,
          ]}>
          <Icon icon={ChevronLeft} size={28} color={FeedSurface.onMedia} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Calque unique posé au-dessus du pager : la flèche de retour reste fixe.
  reelsBack: {
    position: 'absolute',
    left: Spacing.three,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    position: 'absolute',
    alignSelf: 'center',
  },
  reelsRetry: {
    position: 'absolute',
    alignSelf: 'center',
  },
  reelsEmpty: {
    backgroundColor: FeedSurface.background,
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
