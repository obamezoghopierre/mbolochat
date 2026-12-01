import { router, useLocalSearchParams } from 'expo-router';
import { Heart, Music2 } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontWeight, Radii, Spacing, Type } from '@/constants/theme';
import { SoundDisc } from '@/features/sound/sound-row';
import { useBottomInset } from '@/hooks/use-bottom-inset';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { resolveMediaUrl } from '@/lib/media-url';
import { toggleSoundPreview, useSoundPreview } from '@/lib/sound-preview';
import type { Sound, SoundUse } from '@/lib/types';

/**
 * Page d'une piste, façon TikTok : pochette, titre, artiste, nombre de vidéos,
 * extrait de quinze secondes, favori, puis les publications qui l'utilisent.
 *
 * C'est le point d'entrée de la ligne « son » du fil : on y voit d'où vient la
 * piste et qui l'a reprise, sans quitter le produit.
 */
export default function SoundDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const theme = useTheme();
  const bottomInset = useBottomInset();
  const [sound, setSound] = useState<Sound | null>(null);
  const [uses, setUses] = useState<SoundUse[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true);
    try {
      const [soundRow, page] = await Promise.all([
        api.getSound(token, id),
        api.soundPublications(token, id),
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
  }, [id, token]);

  useEffect(() => {
    // La requête part après le montage ; les états suivent la réponse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!token || !id || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.soundPublications(token, id, cursor);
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
  }, [cursor, id, loadingMore, token]);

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
        <Pressable onPress={() => void load()} accessibilityRole="button">
          <ThemedText type="link">{fr.sound.retry}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <View style={styles.header}>
        <SoundDisc sound={sound} size={96} />
        <ThemedText style={styles.title} numberOfLines={2}>
          {sound.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {sound.artist ?? fr.sound.originalSound(sound.title)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {fr.sound.uses(sound.usageCount)}
        </ThemedText>

        <View style={styles.actions}>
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
            style={({ pressed }) => [
              styles.primary,
              { backgroundColor: theme.accent },
              (pressed || !sound.audioUrl) && styles.pressed,
            ]}>
            <Icon icon={Music2} size={18} color={theme.onAccent} />
            <ThemedText type="small" style={[styles.primaryLabel, { color: theme.onAccent }]}>
              {playing ? fr.sound.pause : fr.sound.play}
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
              size={18}
              color={sound.favorite ? theme.accent : theme.text}
              fill={sound.favorite ? theme.accent : 'transparent'}
            />
            <ThemedText type="small" style={styles.secondaryLabel}>
              {sound.favorite ? fr.sound.unfavorite : fr.sound.favorite}
            </ThemedText>
          </Pressable>
        </View>
      </View>

      <ThemedText style={styles.sectionTitle}>{fr.sound.usesTitle}</ThemedText>

      <FlatList
        data={uses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: bottomInset + Spacing.four }}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/post/${item.id}`)}
            accessibilityRole="button"
            accessibilityLabel={item.author.displayName}
            style={({ pressed }) => [styles.useRow, pressed && styles.pressed]}>
            <Avatar
              name={item.author.displayName}
              uri={item.author.avatarUrl}
              size={40}
              shape="circle"
            />
            <View style={styles.useCopy}>
              <ThemedText numberOfLines={1} style={styles.useName}>
                {item.author.displayName}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {item.caption?.trim() || `@${item.author.username}`}
              </ThemedText>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
            {fr.sound.empty}
          </ThemedText>
        }
        ListFooterComponent={
          // Pied de page toujours rendu (convention du dépôt) : `null` n'est
          // pas accepté par `ListFooterComponent` en RN 0.88.
          <View style={styles.footer}>{loadingMore ? <ActivityIndicator color={theme.accent} /> : null}</View>
        }
      />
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
    alignItems: 'center',
    gap: Spacing.half,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.three,
  },
  title: { ...Type.sectionTitle, textAlign: 'center', marginTop: Spacing.two },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    minHeight: Spacing.five + Spacing.one,
    borderRadius: Radii.button,
  },
  primaryLabel: { fontWeight: FontWeight.semibold },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    minHeight: Spacing.five + Spacing.one,
    borderRadius: Radii.button,
  },
  secondaryLabel: { fontWeight: FontWeight.semibold },
  sectionTitle: {
    ...Type.sectionTitle,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  useRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    minHeight: Spacing.six,
  },
  useCopy: { flex: 1, minWidth: 0, gap: Spacing.half },
  useName: { fontWeight: FontWeight.semibold },
  centerText: { textAlign: 'center' },
  footer: { paddingVertical: Spacing.three },
  pressed: { opacity: 0.7 },
});
