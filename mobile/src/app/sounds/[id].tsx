import { router, useLocalSearchParams } from 'expo-router';
import { Heart, Music2, Video } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import {
  DiscoverMetrics,
  FontWeight,
  Gutter,
  PressOpacity,
  Radii,
  SoundPageMetrics,
  Spacing,
  Type,
} from '@/constants/theme';
import { SoundDisc } from '@/features/sound/sound-row';
import { SoundVideoGrid } from '@/features/sound/sound-video-grid';
import { useBottomInset } from '@/hooks/use-bottom-inset';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { resolveMediaUrl } from '@/lib/media-url';
import { setPendingSound } from '@/lib/pending-sound';
import { toggleSoundPreview, useSoundPreview } from '@/lib/sound-preview';
import type { Sound, SoundUse, SoundUseSort } from '@/lib/types';

/** Tris proposés, dans l'ordre de la page de son de TikTok. */
const SORTS: readonly { key: SoundUseSort; label: string }[] = [
  { key: 'trending', label: fr.sound.sortTrending },
  { key: 'recent', label: fr.sound.sortRecent },
];

/**
 * Page d'une piste, façon TikTok : pochette à gauche avec le titre, l'auteur
 * et le nombre de vidéos à sa droite ; action principale « Utiliser ce son » ;
 * puis les vidéos qui l'utilisent en grille, triées par « Tendances » ou
 * « Récents ».
 *
 * C'est le point d'entrée de la ligne « son » du fil : on y voit d'où vient la
 * piste, qui l'a créée et qui l'a reprise.
 */
export default function SoundDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const theme = useTheme();
  const bottomInset = useBottomInset();
  const [sound, setSound] = useState<Sound | null>(null);
  const [sort, setSort] = useState<SoundUseSort>('trending');
  const [uses, setUses] = useState<SoundUse[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Charge la première page des vidéos pour un tri donné. */
  const load = useCallback(
    async (nextSort: SoundUseSort) => {
      if (!token || !id) return;
      setLoading(true);
      try {
        const [soundRow, page] = await Promise.all([
          api.getSound(token, id),
          api.soundPublications(token, id, undefined, nextSort),
        ]);
        setSound(soundRow);
        setUses(page.items);
        setCursor(page.nextCursor);
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : fr.sound.error);
      } finally {
        setLoading(false);
      }
    },
    [id, token],
  );

  useEffect(() => {
    // La requête part après le montage ; les états suivent la réponse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(sort);
  }, [load, sort]);

  const loadMore = useCallback(async () => {
    if (!token || !id || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.soundPublications(token, id, cursor, sort);
      setUses((current) => {
        const known = new Set(current.map((entry) => entry.id));
        return [...current, ...page.items.filter((entry) => !known.has(entry.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      // La page suivante reste accessible en réessayant.
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, id, loadingMore, sort, token]);

  const toggleFavorite = useCallback(async () => {
    if (!token || !sound) return;
    try {
      const next = await api.setSoundFavorite(token, sound.id, !sound.favorite);
      setSound({ ...sound, favorite: next.favorite, usageCount: next.usageCount });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.sound.error);
    }
  }, [sound, token]);

  const preview = useSoundPreview(sound?.id ?? '');
  const playing = Boolean(sound && preview.id === sound.id && preview.playing);

  if (loading && !sound) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator color={theme.accent} />
      </ThemedView>
    );
  }

  if (!sound) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          {error ?? fr.sound.error}
        </ThemedText>
        <Pressable onPress={() => void load(sort)} accessibilityRole="button">
          <ThemedText type="link">{fr.sound.retry}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      {/* En-tête aligné à gauche : la pochette et son texte se lisent sur une
          seule ligne de regard, comme sur la page de son de TikTok. */}
      <View style={styles.header}>
        <View style={styles.coverRow}>
          <SoundDisc sound={sound} size={SoundPageMetrics.coverSize} />
          <View style={styles.copy}>
            <ThemedText style={styles.title} numberOfLines={2}>
              {sound.title}
            </ThemedText>
            {sound.creator ? (
              // L'auteur mène à son profil, comme le lien d'un son de TikTok.
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/u/[username]', params: { username: sound.creator!.username } })
                }
                accessibilityRole="link"
                accessibilityLabel={fr.sound.creatorProfile(sound.creator.displayName)}
                hitSlop={Spacing.one}
                style={({ pressed }) => [pressed && styles.pressed]}>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {sound.creator.displayName}
                </ThemedText>
              </Pressable>
            ) : sound.artist ? (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {sound.artist}
              </ThemedText>
            ) : null}
            <ThemedText type="small" themeColor="textSecondary">
              {fr.sound.uses(sound.usageCount)}
            </ThemedText>
          </View>
        </View>

        {/* Reprendre la piste est l'action principale : la page « son » est le
            point d'entrée de la création, pas un lecteur. */}
        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              setPendingSound(sound);
              router.push({ pathname: '/create/camera', params: { mode: 'video' } });
            }}
            accessibilityRole="button"
            accessibilityLabel={fr.sound.useThis}
            style={({ pressed }) => [
              styles.primary,
              { backgroundColor: theme.accent },
              pressed && styles.pressed,
            ]}>
            <Icon icon={Video} size={SoundPageMetrics.actionIconSize} color={theme.onAccent} />
            <ThemedText type="small" style={[styles.actionLabel, { color: theme.onAccent }]}>
              {fr.sound.useThis}
            </ThemedText>
          </Pressable>

          <Pressable
            onPress={() =>
              void toggleSoundPreview(
                sound.id,
                resolveMediaUrl(sound.audioUrl),
                sound.durationMs ?? 0,
              )
            }
            disabled={!sound.audioUrl}
            accessibilityRole="button"
            accessibilityLabel={playing ? fr.sound.pause : fr.sound.play}
            accessibilityState={{ disabled: !sound.audioUrl }}
            style={({ pressed }) => [
              styles.secondary,
              { backgroundColor: theme.backgroundElement },
              (pressed || !sound.audioUrl) && styles.pressed,
            ]}>
            <Icon icon={Music2} size={SoundPageMetrics.actionIconSize} color={theme.text} />
            <ThemedText type="small" style={styles.actionLabel}>
              {sound.audioUrl ? (playing ? fr.sound.pause : fr.sound.play) : fr.sound.audioPending}
            </ThemedText>
          </Pressable>

          <Pressable
            onPress={() => void toggleFavorite()}
            accessibilityRole="button"
            accessibilityLabel={sound.favorite ? fr.sound.unfavorite : fr.sound.favorite}
            accessibilityState={{ selected: sound.favorite }}
            style={({ pressed }) => [
              styles.secondary,
              { backgroundColor: theme.backgroundElement },
              pressed && styles.pressed,
            ]}>
            <Icon
              icon={Heart}
              size={SoundPageMetrics.actionIconSize}
              color={sound.favorite ? theme.accent : theme.text}
              fill={sound.favorite ? theme.accent : 'transparent'}
            />
            <ThemedText type="small" style={styles.actionLabel}>
              {sound.favorite ? fr.sound.unfavorite : fr.sound.favorite}
            </ThemedText>
          </Pressable>
        </View>
      </View>

      {/* Onglets de tri : texte simple, trait sous l'onglet actif. */}
      <View style={styles.sorts}>
        {SORTS.map((entry) => {
          const active = entry.key === sort;
          return (
            <Pressable
              key={entry.key}
              onPress={() => setSort(entry.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={entry.label}
              style={({ pressed }) => [
                styles.sortTab,
                { borderBottomColor: active ? theme.text : 'transparent' },
                pressed && styles.pressed,
              ]}>
              <ThemedText
                type="small"
                style={[styles.sortLabel, { color: active ? theme.text : theme.textSecondary }]}>
                {entry.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.state}>
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : (
        <SoundVideoGrid
          items={uses.map((use) => ({
            id: use.id,
            thumbnailUrl: use.thumbnailUrl,
            authorName: use.author.displayName,
          }))}
          loadingMore={loadingMore}
          onOpen={(publicationId) => router.push(`/post/${publicationId}`)}
          onEndReached={() => void loadMore()}
          bottomInset={bottomInset + Spacing.three}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    padding: Spacing.four,
  },
  header: {
    gap: Spacing.three,
    paddingHorizontal: Gutter,
    paddingTop: Spacing.three,
  },
  coverRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SoundPageMetrics.coverGap,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.one,
  },
  title: { ...Type.sectionTitle, fontWeight: FontWeight.semibold },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    minHeight: Spacing.five + Spacing.one,
    borderRadius: Radii.button,
  },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    minHeight: Spacing.five + Spacing.one,
    borderRadius: Radii.button,
  },
  actionLabel: { fontWeight: FontWeight.semibold },
  sorts: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Gutter,
    marginTop: Spacing.two,
  },
  sortTab: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: SoundPageMetrics.sortTabMinWidth,
    minHeight: SoundPageMetrics.sortTabHeight,
    borderBottomWidth: DiscoverMetrics.filterIndicator,
    borderRadius: Radii.dot,
  },
  sortLabel: { fontWeight: FontWeight.semibold },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  centerText: { textAlign: 'center' },
  pressed: { opacity: PressOpacity },
});
