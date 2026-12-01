import { router, useLocalSearchParams } from 'expo-router';
import { Music2, Search, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import { SoundRow } from '@/features/sound/sound-row';
import { useBottomInset } from '@/hooks/use-bottom-inset';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { setPendingSound } from '@/lib/pending-sound';
import type { Sound } from '@/lib/types';

type Tab = 'trending' | 'favorites';

/**
 * Bibliothèque musicale, façon TikTok : on cherche une piste ou un artiste, on
 * écoute un extrait de quinze secondes, on met de côté, puis on ouvre la piste.
 *
 * Deux listes seulement : « Tendances » (sélection éditoriale puis usages) et
 * « Favoris » du compte. La recherche interroge tout le catalogue publié.
 */
export default function SoundLibraryScreen() {
  /** `pick=1` : la bibliothèque est ouverte depuis le compositeur. */
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const picking = pick === '1';
  const { token } = useAuth();
  const theme = useTheme();
  const bottomInset = useBottomInset();
  const [tab, setTab] = useState<Tab>('trending');
  const [query, setQuery] = useState('');
  const [trending, setTrending] = useState<Sound[] | null>(null);
  const [favorites, setFavorites] = useState<Sound[] | null>(null);
  const [results, setResults] = useState<Sound[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [top, saved] = await Promise.all([
        api.trendingSounds(token),
        api.favoriteSounds(token),
      ]);
      setTrending(top);
      setFavorites(saved);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.sound.error);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // La requête part après le montage ; les états suivent la réponse.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const search = useCallback(
    async (text: string) => {
      if (!token) return;
      try {
        const page = await api.sounds(token, { q: text });
        setResults(page.items);
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : fr.sound.error);
      }
    },
    [token],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setResults(null);
      return;
    }
    // La frappe ne relance pas la requête à chaque caractère.
    const timer = setTimeout(() => void search(trimmed), 300);
    return () => clearTimeout(timer);
  }, [query, search]);

  /** Le favori est appliqué aux deux listes et au résultat courant. */
  const toggleFavorite = useCallback(
    async (sound: Sound) => {
      if (!token) return;
      try {
        const next = await api.setSoundFavorite(token, sound.id, !sound.favorite);
        const patch = (list: Sound[] | null) =>
          list?.map((entry) =>
            entry.id === sound.id ? { ...entry, favorite: next.favorite } : entry,
          ) ?? null;
        setTrending(patch);
        setFavorites(patch);
        setResults(patch);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : fr.sound.error);
      }
    },
    [token],
  );

  const searching = query.trim().length > 0;
  const list = searching ? results : tab === 'favorites' ? favorites : trending;

  return (
    <ThemedView style={styles.container}>
      <View style={[styles.searchBox, { backgroundColor: theme.backgroundElement }]}>
        <Icon icon={Search} size={18} color={theme.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={fr.sound.searchPlaceholder}
          placeholderTextColor={theme.textSecondary}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={fr.sound.searchPlaceholder}
          style={[styles.searchInput, { color: theme.text }]}
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={fr.common.cancel}>
            <Icon icon={X} size={16} color={theme.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {searching ? null : (
        <View style={styles.tabs}>
          {(
            [
              { key: 'trending' as const, label: fr.sound.trending },
              { key: 'favorites' as const, label: fr.sound.favorites },
            ]
          ).map((entry) => {
            const active = tab === entry.key;
            return (
              <Pressable
                key={entry.key}
                onPress={() => setTab(entry.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={entry.label}
                style={({ pressed }) => [
                  styles.tab,
                  { backgroundColor: active ? theme.text : theme.backgroundElement },
                  pressed && styles.pressed,
                ]}>
                <ThemedText
                  type="small"
                  style={{ color: active ? theme.background : theme.text, fontWeight: '600' }}>
                  {entry.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      )}

      {loading && (!list || list.length === 0) ? (
        <View style={styles.state}>
          <ActivityIndicator color={theme.accent} />
          <ThemedText type="small" themeColor="textSecondary">
            {fr.sound.loading}
          </ThemedText>
        </View>
      ) : error ? (
        <View style={styles.state}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
            {error}
          </ThemedText>
          <Pressable onPress={() => void load()} accessibilityRole="button">
            <ThemedText type="link">{fr.sound.retry}</ThemedText>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={list ?? []}
          keyExtractor={(sound) => sound.id}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: bottomInset + Spacing.four },
          ]}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <SoundRow
              sound={item}
              onPress={() => {
                if (picking) {
                  // La piste revient au compositeur par la valeur de passage.
                  setPendingSound(item);
                  router.back();
                  return;
                }
                router.push(`/sounds/${item.id}`);
              }}
              onToggleFavorite={() => void toggleFavorite(item)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.state}>
              <Icon icon={Music2} size={26} color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
                {searching
                  ? fr.sound.emptySearch
                  : tab === 'favorites'
                    ? fr.sound.emptyFavorites
                    : fr.sound.empty}
              </ThemedText>
            </View>
          }
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.threeHalf,
    marginHorizontal: Spacing.three,
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.threeHalf,
    borderRadius: Radii.md,
    minHeight: Spacing.five + Spacing.one,
  },
  searchInput: { flex: 1, fontSize: 16 },
  tabs: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  tab: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + Spacing.half,
    borderRadius: Radii.button,
  },
  list: { paddingHorizontal: Spacing.three },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    padding: Spacing.four,
  },
  stateText: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
