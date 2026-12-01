import { router } from 'expo-router';
import { BadgeCheck } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { FeedMetrics, FeedSurface, Radii, Spacing, Type } from '@/constants/theme';
import { fr } from '@/i18n/fr';
import { resolveMediaUrl } from '@/lib/media-url';
import { hasPlayableVideo } from './feed-media';
import { OnMediaShadow, feedText } from './feed-tokens';
import { renderTokens } from './rich-text';
import type { FeedPost } from '@/lib/types';

/** Longueur de légende à partir de laquelle « voir plus » est proposé. */
const CAPTION_PREVIEW = 55;

/** Avatar de l'auteur, posé sur la vidéo. */
const AUTHOR_AVATAR = FeedMetrics.authorAvatar;

/**
 * Bloc d'informations posé sur le média, à gauche : auteur, légende dépliable,
 * hashtags mis en avant et ligne « son » avec disque fixe.
 *
 * Tous les textes sont blancs avec ombre portée : la lisibilité ne dépend ni du
 * thème clair/sombre, ni de la luminosité de la photo. Aucun fond opaque qui
 * cacherait le média.
 */
export const PostInfoBlock = memo(function PostInfoBlock({
  post,
  following,
  followState,
  showCaption = true,
  railHasAuthor = false,
  onFollow,
  onOpenProfile,
}: {
  post: FeedPost;
  following: boolean;
  followState: 'idle' | 'pending';
  /** Les posts texte affichent déjà leur contenu dans la carte du pager. */
  showCaption?: boolean;
  /**
   * Le rail porte déjà l'avatar et le « + » (TikTok) : ici, seulement le nom,
   * pour ne pas répéter l'avatar ni le bouton Suivre.
   */
  railHasAuthor?: boolean;
  onFollow?: () => void;
  onOpenProfile: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const caption = (post.caption ?? '').trim();
  const isLong = caption.length > CAPTION_PREVIEW;

  const toggleCaption = useCallback(() => setExpanded((value) => !value), []);

  return (
    <View style={styles.root}>
      {/* Auteur façon Reels : avatar rond, nom, badge vérifié, puis
          « Suivre » encadré (rien quand on suit déjà). */}
      <View style={styles.authorRow}>
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={`Voir le profil de ${post.author.displayName}${
            post.author.verified ? `, ${fr.social.verifiedAccount}` : ''
          }`}
          style={({ pressed }) => [styles.authorIdentity, pressed && styles.pressed]}>
          {railHasAuthor ? null : (
            <Avatar
              name={post.author.displayName}
              uri={resolveMediaUrl(post.author.avatarUrl)}
              size={AUTHOR_AVATAR}
            />
          )}
          <ThemedText numberOfLines={1} style={[styles.authorName, OnMediaShadow]}>
            {post.author.displayName}
          </ThemedText>
          {post.author.verified ? (
            <Icon icon={BadgeCheck} size={15} color={FeedSurface.verified} strokeWidth={2.4} />
          ) : null}
        </Pressable>
        {following || railHasAuthor ? null : followState === 'pending' ? (
          <View style={styles.followOutline}>
            <ThemedText style={[feedText.pill, styles.followText]}>{fr.social.requested}</ThemedText>
          </View>
        ) : onFollow ? (
          <Pressable
            onPress={onFollow}
            hitSlop={Spacing.four}
            accessibilityRole="button"
            accessibilityLabel={`Suivre ${post.author.displayName}`}
            style={({ pressed }) => [styles.followTextButton, pressed && styles.pressed]}>
            <ThemedText style={[feedText.pill, { color: FeedSurface.follow }]}>
              {fr.social.follow}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>

      {/* Republication dans le fil Abonnements : « X a republié »,
          comme Instagram — le tap mène au profil du reposter. */}
      {post.repostedBy ? (
        <Pressable
          onPress={() => router.push(`/user/${post.repostedBy!.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`Voir le profil de ${post.repostedBy.displayName}`}>
          <ThemedText style={[feedText.caption, OnMediaShadow, styles.quotedFrom]}>
            {fr.social.republishedBy(post.repostedBy.displayName)}
          </ThemedText>
        </Pressable>
      ) : null}

      {/* Citation : le média vient de la publication d'origine, la ligne
          mène à l'originale. */}
      {post.quoted ? (
        <Pressable
          onPress={() => router.push(`/post/${post.quoted!.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`Voir la publication de ${post.quoted.authorDisplayName}`}>
          <ThemedText style={[feedText.caption, OnMediaShadow, styles.quotedFrom]}>
            {fr.social.quotedFrom(post.quoted.authorDisplayName)}
          </ThemedText>
          {post.quoted.caption ? (
            <ThemedText numberOfLines={2} style={[feedText.caption, OnMediaShadow, styles.quotedCaption]}>
              {post.quoted.caption}
            </ThemedText>
          ) : null}
        </Pressable>
      ) : null}

      {caption.length > 0 && showCaption ? (
        <Pressable
          onPress={toggleCaption}
          accessibilityRole="button"
          accessibilityLabel={isLong ? (expanded ? fr.social.seeLess : fr.social.seeMore) : undefined}
          accessibilityState={{ expanded }}
          style={styles.captionRow}>
          {/* Une seule ligne : le texte tronque avec « … » et « voir plus »
              reste visible en fin de ligne (hors zone de troncature). */}
          <ThemedText
            numberOfLines={expanded ? undefined : 1}
            style={[feedText.caption, OnMediaShadow, styles.captionText]}>
            {renderTokens(caption, [feedText.caption, styles.token])}
            {expanded && isLong ? (
              <ThemedText style={feedText.captionToggle}>
                {` ${fr.social.seeLess}`}
              </ThemedText>
            ) : null}
          </ThemedText>
          {expanded || !isLong ? null : (
            <ThemedText style={[feedText.caption, OnMediaShadow]}>{` ${fr.social.seeMore}`}</ThemedText>
          )}
        </Pressable>
      ) : null}

      {/* Ligne « son », uniquement sur une publication qui a de l'audio. Avec
          une piste de la bibliothèque, le titre et l'artiste s'affichent et le
          tap ouvre la page du son ; sans piste, une vidéo annonce son audio
          d'origine (« Son original · auteur », convention TikTok) et la ligne
          reste muette au tap. Une photo n'a pas de son : rien n'est affiché. */}
      {post.sound ? (
        <Pressable
          onPress={() => router.push(`/sounds/${post.sound!.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`${post.sound.title}${post.sound.artist ? `, ${post.sound.artist}` : ''}`}
          style={styles.soundRow}>
          <SoundDisc />
          <ThemedText numberOfLines={1} style={[feedText.sound, OnMediaShadow, styles.soundText]}>
            {post.sound.artist
              ? `${post.sound.title} · ${post.sound.artist}`
              : post.sound.title}
          </ThemedText>
        </Pressable>
      ) : hasPlayableVideo(post) ? (
        <View style={styles.soundRow}>
          <SoundDisc />
          <ThemedText numberOfLines={1} style={[feedText.sound, OnMediaShadow, styles.soundText]}>
            {fr.social.originalSoundOf(post.author.displayName)}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
});

/** Égaliseur multicolore de la ligne « son », sans cercle. */
function SoundDisc() {
  return <EqualizerBars />;
}

/** Hauteur min d'une barre ; le max varie par barre pour un rendu organique. */
const EQ_MIN_HEIGHT = Spacing.one;
/** Hauteur de la rangée : au niveau de la ligne de texte, pour un bon alignement. */
const EQ_ROW_HEIGHT = Spacing.threeHalf;

/**
 * Barres de l'égaliseur : couleurs vert/jaune/bleu alternées, durées et
 * hauteurs max différentes pour que les pulsations ne soient jamais synchrones.
 */
const EQ_BARS = [
  { color: FeedSurface.eqGreen, duration: 640, max: Spacing.threeHalf },
  { color: FeedSurface.like, duration: 860, max: Spacing.two },
  { color: FeedSurface.accent, duration: 560, max: Spacing.threeHalf },
  { color: FeedSurface.eqGreen, duration: 780, max: Spacing.two + Spacing.one },
  { color: FeedSurface.like, duration: 700, max: Spacing.two },
] as const;

/** Barres d'égaliseur animées, comme un « audio en lecture ». */
function EqualizerBars() {
  return (
    <View style={styles.eqRow}>
      {EQ_BARS.map((bar, index) => (
        <EqBar
          key={index}
          color={bar.color}
          duration={bar.duration}
          maxHeight={bar.max}
        />
      ))}
    </View>
  );
}

function EqBar({
  color,
  duration,
  maxHeight,
}: {
  color: string;
  duration: number;
  maxHeight: number;
}) {
  const progress = useMemo(() => new Animated.Value(0), []);
  const easing = useMemo(() => Easing.inOut(Easing.sin), []);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, {
          toValue: 1,
          duration,
          easing,
          useNativeDriver: false,
        }),
        Animated.timing(progress, {
          toValue: 0,
          duration: Math.round(duration * 0.65),
          easing,
          useNativeDriver: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, duration, easing]);

  const height = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [EQ_MIN_HEIGHT, maxHeight],
  });

  return (
    <Animated.View
      style={[
        styles.eqBar,
        { height, backgroundColor: color },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  root: {
    gap: Spacing.half,
    alignItems: 'flex-start',
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  authorIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexShrink: 1,
  },
  authorName: {
    ...Type.body,
    fontWeight: '700',
    color: FeedSurface.onMedia,
    flexShrink: 1,
  },
  // « Suivre » des Reels : texte blanc dans un cadre fin, sans fond.
  followOutline: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: FeedSurface.onMediaSoft,
  },
  followText: {
    color: FeedSurface.onMedia,
  },
  // « Suivre » actif : texte jaune de la marque, comme les suggestions.
  followTextButton: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  token: {
    ...feedText.caption,
    fontWeight: '700',
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  captionText: {
    flexShrink: 1,
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    maxWidth: '100%',
  },
  eqRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.half,
    height: EQ_ROW_HEIGHT,
  },
  eqBar: {
    width: Spacing.half,
    borderRadius: Spacing.half,
  },
  soundText: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.75,
  },
  quotedFrom: {
    fontWeight: '600',
  },
  quotedCaption: {
    opacity: 0.85,
  },
});
