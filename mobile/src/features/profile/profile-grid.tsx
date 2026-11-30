import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Images, Pin, Play } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { FeedSurface, FontWeight, ProfileMetrics, Radii, Spacing, Type } from '@/constants/theme';
import { MediaFilterOverlay } from '@/features/media/media-filter';
import { extraMediaCount, primaryMedia } from '@/features/social/feed/pager/feed-media';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { api } from '@/lib/api';
import type { FeedPost, PublicationMedia } from '@/lib/types';

/** Grille d'un profil : publications du compte ou republications. */
export type ProfileGridSource = 'authored' | 'reposts';

function thumbnail(post: FeedPost): { uri: string | null; media: PublicationMedia | null } {
  const media = primaryMedia(post);
  if (!media) {
    return { uri: null, media: null };
  }
  // Vidéo : poster, jamais de lecteur dans une vignette de grille.
  return { uri: media.kind === 'video' ? media.posterUrl : media.url, media };
}

/**
 * Vignette carrée d'une publication : média, pastille vidéo/carrousel/épinglé,
 * ou extrait de légende pour les posts texte.
 */
function GridCell({ post, width, onPress }: { post: FeedPost; width: number; onPress: () => void }) {
  const theme = useTheme();
  const { uri, media } = thumbnail(post);
  const extras = extraMediaCount(post);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Voir la publication de ${post.author.displayName}`}
      style={({ pressed }) => [
        styles.cell,
        { width, backgroundColor: theme.backgroundElement },
        pressed && styles.pressed,
      ]}>
      {uri ? (
        <>
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={120}
            recyclingKey={post.id}
            accessibilityLabel={media?.altText ?? 'Média de la publication'}
          />
          <MediaFilterOverlay filterKey={post.mediaFilter} />
        </>
      ) : (
        <View style={styles.textPost}>
          <ThemedText numberOfLines={4} style={styles.textCaption}>
            {post.caption ?? ''}
          </ThemedText>
        </View>
      )}

      {post.pinned ? (
        <View style={[styles.badge, styles.pinBadge]}>
          <Icon icon={Pin} size={11} color={FeedSurface.onMedia} />
        </View>
      ) : null}
      {media?.kind === 'video' ? (
        <View style={styles.badge}>
          <Icon icon={Play} size={11} color={FeedSurface.onMedia} fill={FeedSurface.onMedia} />
        </View>
      ) : extras > 0 ? (
        <View style={styles.badge}>
          <Icon icon={Images} size={11} color={FeedSurface.onMedia} />
        </View>
      ) : null}
    </Pressable>
  );
}

interface ProfileGridProps {
  userId: string;
  token: string;
  source: ProfileGridSource;
  /** Compte affiché : adapte l'état vide et propose de publier. */
  isMe?: boolean;
  /** Incrémenté par le tirer-pour-actualiser du profil : force un rechargement. */
  refreshKey?: number;
}

/**
 * Grille de vignettes d'un profil, comme la grille Instagram. Elle porte ses
 * propres états (chargement, vide) : une section sans contenu n'est jamais une
 * zone blanche sans explication, et un compte privé reste silencieux puisque
 * l'écran de profil affiche déjà « Compte privé ».
 */
export function ProfileGrid({ userId, token, source, isMe = false, refreshKey = 0 }: ProfileGridProps) {
  const theme = useTheme();
  const [items, setItems] = useState<FeedPost[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);

  const onGridLayout = useCallback((event: LayoutChangeEvent) => {
    setGridWidth(event.nativeEvent.layout.width);
  }, []);

  const fetchPage = useCallback(
    (next?: string) =>
      source === 'authored'
        ? api.userPublications(token, userId, next)
        : api.userReposts(token, userId, next),
    [source, token, userId],
  );

  const load = useCallback(async () => {
    try {
      const page = await fetchPage();
      setItems(page.items);
      setCursor(page.nextCursor);
    } catch {
      // Profil privé ou publication retirée : la grille reste vide, l'écran de
      // profil porte déjà l'état correspondant.
      setItems([]);
      setCursor(null);
    }
  }, [fetchPage]);

  useEffect(() => {
    // La requête part après le montage ; les états suivent la réponse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, refreshKey]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const page = await fetchPage(cursor);
      setItems((current) => {
        const known = new Set((current ?? []).map((item) => item.id));
        return [...(current ?? []), ...page.items.filter((item) => !known.has(item.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      // La page suivante reste accessible en réessayant.
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, fetchPage, loadingMore]);

  if (!items) {
    return (
      <View style={styles.state}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  if (items.length === 0) {
    const authored = source === 'authored';
    const title = authored
      ? isMe
        ? fr.profile.emptyPublicationsTitle
        : fr.profile.emptyPublicationsOther
      : isMe
        ? fr.profile.emptyRepostsTitle
        : fr.profile.emptyRepostsOther;
    const description = isMe
      ? authored
        ? fr.profile.emptyPublicationsBody
        : fr.profile.emptyRepostsBody
      : null;

    return (
      <View style={styles.state}>
        <ThemedText style={styles.emptyTitle}>{title}</ThemedText>
        {description ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyBody}>
            {description}
          </ThemedText>
        ) : null}
        {isMe && authored ? (
          <Pressable
            onPress={() => router.push('/create')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.emptyAction,
              { backgroundColor: theme.accent, opacity: pressed ? 0.75 : 1 },
            ]}>
            <ThemedText type="small" style={[styles.emptyActionLabel, { color: theme.onAccent }]}>
              {fr.profile.createPublication}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const cellWidth =
    gridWidth > 0
      ? (gridWidth - (ProfileMetrics.gridColumns - 1) * ProfileMetrics.gridGap) /
        ProfileMetrics.gridColumns
      : 0;

  return (
    <View style={styles.section}>
      <View style={styles.grid} onLayout={onGridLayout}>
        {cellWidth > 0
          ? items.map((post) => (
              <GridCell
                key={post.id}
                post={post}
                width={cellWidth}
                onPress={() => router.push(`/post/${post.id}`)}
              />
            ))
          : null}
      </View>
      {cursor ? (
        <Pressable
          onPress={() => void loadMore()}
          disabled={loadingMore}
          accessibilityRole="button"
          accessibilityLabel={fr.social.repostsMore}
          style={({ pressed }) => [
            styles.more,
            { backgroundColor: theme.accentSoft },
            (pressed || loadingMore) && { opacity: 0.7 },
          ]}>
          {loadingMore ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <ThemedText type="small" style={{ color: theme.accent }}>
              {fr.social.repostsMore}
            </ThemedText>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ProfileMetrics.gridGap,
  },
  cell: {
    aspectRatio: 1,
    borderRadius: Radii.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textPost: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.two,
  },
  textCaption: {
    ...Type.caption,
    textAlign: 'center',
  },
  badge: {
    position: 'absolute',
    top: Spacing.one,
    right: Spacing.one,
    width: ProfileMetrics.gridBadge,
    height: ProfileMetrics.gridBadge,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.glassStrong,
  },
  pinBadge: { right: undefined, left: Spacing.one },
  pressed: {
    opacity: 0.8,
  },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
  },
  emptyTitle: { ...Type.sectionTitle, textAlign: 'center' },
  emptyBody: { textAlign: 'center' },
  emptyAction: {
    marginTop: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Radii.button,
    minHeight: Spacing.five,
    justifyContent: 'center',
  },
  emptyActionLabel: { fontWeight: FontWeight.semibold },
  more: {
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Radii.button,
    minHeight: Spacing.five,
    minWidth: Spacing.six,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
