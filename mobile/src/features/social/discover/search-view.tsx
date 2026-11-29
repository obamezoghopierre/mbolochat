import { Bookmark, ChevronLeft, Compass, Flag, EyeOff, Repeat2, Search, X } from 'lucide-react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useNetworkState } from 'expo-network';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet } from '@/components/action-sheet';
import { EmptyState } from '@/components/empty-state';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SkeletonBox } from '@/components/skeleton';
import { DiscoverMetrics, Radii, Spacing, Type } from '@/constants/theme';
import { DiscoverViewer } from '@/features/social/discover/discover-viewer';
import { SearchHistoryPanel } from '@/features/social/discover/search-history-panel';
import { SearchResultsList } from '@/features/social/discover/search-results-list';
import { SearchFilterTabs } from '@/features/social/discover/search-filter-tabs';
import {
  blockForFilter,
  buildSearchEntries,
  hasSearchContent,
  normalizeSearchQuery,
  type SearchBlockKey,
  type SearchFilter,
} from '@/features/social/discover/search-model';
import {
  clearSearchHistory,
  hydrateSearchHistory,
  readSearchHistory,
  removeSearchHistory,
  saveSearchHistory,
} from '@/features/social/discover/search-history';
import { useSearchResults } from '@/features/social/discover/use-search-results';
import { useReportPublication } from '@/features/social/feed/use-report-publication';
import { useTheme } from '@/hooks/use-theme';
import { discoverFr } from '@/i18n/discover-fr';
import { fr } from '@/i18n/fr';
import { apiReachable, subscribeApiHealth } from '@/lib/api-health';
import { useAuth } from '@/lib/auth-context';
import type { FeedPost } from '@/lib/types';

/**
 * Page « Recherche » : ouverte par la loupe du fil et par les liens
 * `/search?q=…` (hashtags). Recherche unifiée (comptes, publications,
 * hashtags) avec historique des recherches récentes, suggestions pendant la
 * saisie et onglets de filtre sur les résultats.
 *
 * L'historique n'enregistre que les recherches menées à leur terme (Entrée,
 * résultat ouvert, entrée reprise), jamais les préfixes d'une frappe. La
 * visionneuse lit la liste vivante des résultats : une réaction ou un
 * « Pas intéressé » pris dedans met à jour la source au retour.
 */
export function SearchView() {
  const { token, loading, user } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const network = useNetworkState();
  const params = useLocalSearchParams<{ q?: string | string[] }>();
  // `params.q` peut arriver en tableau quand le paramètre est dupliqué à la
  // navigation : une référence instable casserait la comparaison ci-dessous
  // et bouclerait le render. On le normalise en chaîne, stable par valeur.
  const paramQuery =
    typeof params.q === 'string'
      ? params.q
      : Array.isArray(params.q)
        ? params.q[0]
        : undefined;

  const [query, setQuery] = useState(paramQuery ?? '');
  // Un hashtag touché dans le fil ouvre cette page avec `?q=#tag` : la page
  // peut déjà être montée, donc on suit le paramètre et pas seulement sa
  // valeur initiale (ajustement d'état au render, sans effet en cascade).
  const [seenQuery, setSeenQuery] = useState(paramQuery);
  if (paramQuery !== seenQuery) {
    setSeenQuery(paramQuery);
    if (paramQuery !== undefined) {
      setQuery(paramQuery);
    }
  }
  // Historique des recherches récentes du compte.
  const [history, setHistory] = useState<string[]>([]);
  const [historyOwner, setHistoryOwner] = useState<string | null>(user?.id ?? null);
  if (user?.id !== historyOwner) {
    // Changement de compte (ou déconnecté) : l'historique du précédent ne
    // s'applique pas, on repart d'une liste vide (ajustement au render).
    setHistoryOwner(user?.id ?? null);
    setHistory([]);
  }
  // Onglet de filtre actif sur les résultats.
  const [filter, setFilter] = useState<SearchFilter>('all');
  const searching = normalizeSearchQuery(query) !== '';
  // Même logique que le fil : `expo-network` peut annoncer « hors ligne »
  // à tort ; la bannière suit la joignabilité réelle de l'API.
  const [apiHealth, setApiHealth] = useState<boolean | null>(apiReachable());
  useEffect(() => subscribeApiHealth(setApiHealth), []);
  const offline =
    apiHealth === false ||
    ((network.isConnected === false || network.isInternetReachable === false) &&
      apiHealth !== true);

  // L'API de la grille ne renvoie pas l'état du lecteur : les résultats
  // démarrent sans réaction ni signet, et la visionneuse récupère le détail
  // exact de la publication ouverte.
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

  const search = useSearchResults({
    token: token ?? '',
    query,
    filter,
    hydrate,
    onError: setNotice,
  });
  const entries = useMemo(
    () =>
      search.result
        ? buildSearchEntries(search.result, search.posts, filter)
        : [],
    [search.result, search.posts, filter],
  );

  // Visionneuse sur les publications trouvées : seule la position est
  // gardée ici, la liste reste celle du hook de recherche.
  const [viewer, setViewer] = useState<{ index: number } | null>(null);
  // Publication sur laquelle la longue-pression a ouvert le menu rapide.
  const [menu, setMenu] = useState<{ post: FeedPost; index: number } | null>(null);
  const report = useReportPublication((message) => setNotice(message));

  // Liste réellement affichée par la visionneuse, et index borné : un
  // « Pas intéressé » peut raccourcir la liste pendant qu'elle est ouverte.
  const viewerItems = viewer ? search.posts : [];
  const viewerIndex = viewer
    ? Math.min(viewer.index, Math.max(0, viewerItems.length - 1))
    : 0;

  // Chargement de l'historique au changement de compte. La liste démarre
  // vide ; l'asynchrone remplit l'état, sans setState synchrone dans l'effet.
  useEffect(() => {
    const accountId = user?.id;
    if (!accountId) {
      return;
    }
    let active = true;
    void hydrateSearchHistory(accountId).then(() => {
      if (active) {
        setHistory(readSearchHistory(accountId));
      }
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const changeQuery = (value: string) => {
    // Une nouvelle saisie repart du filtre « Tout » : un onglet laissé actif
    // ne doit pas masquer les résultats de la recherche suivante.
    if (normalizeSearchQuery(value) !== normalizeSearchQuery(query)) {
      setFilter('all');
    }
    setQuery(value);
  };

  /**
   * Retient la recherche courante dans l'historique. Appelé quand la
   * recherche est réellement engagée (Entrée, résultat ouvert, entrée
   * reprise) et non à chaque frappe : sinon chaque pause de saisie y
   * laisserait un préfixe.
   */
  const rememberQuery = useCallback(() => {
    const normalized = normalizeSearchQuery(query);
    if (normalized !== '') {
      setHistory(saveSearchHistory(user?.id ?? null, normalized));
    }
  }, [query, user?.id]);

  /** Entrée au clavier : la recherche est retenue, le clavier se referme. */
  const submitSearch = () => {
    rememberQuery();
    Keyboard.dismiss();
  };

  const pickHistory = (entry: string) => {
    setQuery(entry);
    setHistory(saveSearchHistory(user?.id ?? null, entry));
    Keyboard.dismiss();
  };

  const removeHistory = (entry: string) => {
    setHistory(removeSearchHistory(user?.id ?? null, entry));
  };

  const clearHistory = () => {
    setHistory(clearSearchHistory(user?.id ?? null));
  };

  const openSearchPost = useCallback(
    (_post: FeedPost, index: number) => {
      rememberQuery();
      setViewer({ index });
    },
    [rememberQuery],
  );

  // Double-tap sur une vignette de résultat : la liste de recherche.
  const handleSearchDoubleTapLike = useCallback(
    (post: FeedPost) => {
      search.actions.toggleLike(post);
    },
    [search.actions],
  );

  const closeTileMenu = () => {
    setMenu(null);
  };

  const onSeeAll = (block: SearchBlockKey) => setFilter(block);

  const onPickHashtag = (tag: { tag: string }) => {
    rememberQuery();
    changeQuery(tag.tag);
  };

  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

  if (loading) {
    return <ThemedView style={{ flex: 1 }} />;
  }
  if (!token) {
    return <Redirect href="/login" />;
  }

  const filterLabels = {
    all: fr.social.searchFilterAll,
    users: fr.social.searchFilterUsers,
    publications: fr.social.searchFilterPublications,
    hashtags: fr.social.searchFilterHashtags,
  };
  const showTabs = search.status === 'ready' && hasSearchContent(entries);
  // Un onglet de type précis charge la suite par curseur ; « Tous » reste un
  // aperçu, donc sa fin de liste ne demande rien.
  const canLoadMore = blockForFilter(filter) !== null;

  return (
    <ThemedView style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + Spacing.two }]}>
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={fr.social.back}
            onPress={goBack}
            hitSlop={Spacing.two}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
            <Icon icon={ChevronLeft} size={Spacing.five} color={theme.text} />
          </Pressable>
          <View style={[styles.searchBox, { backgroundColor: theme.backgroundSelected }]}>
            <Icon icon={Search} size={Spacing.four} color={theme.textSecondary} />
            <TextInput
              value={query}
              onChangeText={changeQuery}
              onSubmitEditing={submitSearch}
              placeholder={fr.social.discoverPlaceholder}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { color: theme.text }]}
              autoCorrect={false}
              autoCapitalize="none"
              autoFocus
              returnKeyType="search"
              accessibilityLabel={fr.social.discoverPlaceholder}
            />
            {query !== '' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={discoverFr.clearSearch}
                onPress={() => changeQuery('')}
                style={styles.iconButton}>
                <Icon icon={X} size={Spacing.three} color={theme.textSecondary} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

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

      {searching ? (
        search.status === 'loading' ? (
          <SearchResultsSkeleton />
        ) : search.status === 'error' ? (
          <View style={styles.errorBlock}>
            <ThemedText type="small" style={{ color: theme.danger }}>
              {fr.social.discoverError}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              onPress={search.retry}
              style={styles.retryButton}>
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                {discoverFr.retry}
              </ThemedText>
            </Pressable>
          </View>
        ) : !hasSearchContent(entries) ? (
          <EmptyState
            icon={Compass}
            title={fr.social.discoverNoResults}
            description={discoverFr.noResultsBody}
          />
        ) : showTabs ? (
          <SearchResultsList
            entries={entries}
            header={
              <View style={styles.tabsWrap}>
                <SearchFilterTabs
                  value={filter}
                  onChange={setFilter}
                  labels={filterLabels}
                />
              </View>
            }
            bottomInset={insets.bottom + Spacing.three}
            loadingMore={search.loadingMore}
            moreError={search.moreError}
            onEndReached={canLoadMore ? search.loadMore : () => undefined}
            onOpenProfile={(id) => {
              rememberQuery();
              router.push(`/user/${id}`);
            }}
            onOpenPost={openSearchPost}
            onPickHashtag={onPickHashtag}
            onSeeAll={onSeeAll}
            onTileDoubleTapLike={handleSearchDoubleTapLike}
            onTileLongPress={(post, index) => setMenu({ post, index })}
          />
        ) : null
      ) : (
        // Pas de saisie : les recherches récentes, comme à l'ouverture de la
        // recherche Instagram.
        <ScrollView
          contentContainerStyle={[
            styles.searchContent,
            { paddingBottom: insets.bottom + Spacing.five },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}>
          <SearchHistoryPanel
            entries={history}
            query={query}
            onPick={pickHistory}
            onRemove={removeHistory}
            onClear={clearHistory}
          />
        </ScrollView>
      )}

      {viewer && viewerItems.length > 0 ? (
        <DiscoverViewer
          items={viewerItems}
          initialIndex={viewerIndex}
          hasMore={search.postsCursor !== null}
          onLoadMore={search.loadMore}
          onRefresh={search.retry}
          actions={search.actions}
          onClose={() => setViewer(null)}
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
                openSearchPost(menu.post, menu.index);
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
                search.actions.toggleSave(menu.post);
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
                search.actions.toggleRepost(menu.post);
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
                search.actions.dismiss(menu.post);
              },
            },
          ]}
        />
      ) : null}
      {report.sheet}
    </ThemedView>
  );
}

/**
 * Squelette des résultats de recherche : titre de section, lignes de comptes
 * et rangée de vignettes, comme la liste réelle — plutôt qu'un spinner.
 */
function SearchResultsSkeleton() {
  return (
    <View
      style={styles.skeletonFill}
      accessible
      accessibilityLabel={fr.social.searchLoading}
      accessibilityRole="progressbar">
      <View
        style={styles.skeletonFill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <SkeletonBox
          width="32%"
          height={Spacing.four}
          radius={Radii.xs}
          style={styles.skeletonSection}
        />
        {[0, 1, 2].map((index) => (
          <View key={index} style={styles.skeletonUserRow}>
            <SkeletonBox width={Spacing.five} height={Spacing.five} radius={Radii.full} delay={index * 90} />
            <View style={styles.skeletonUserText}>
              <SkeletonBox width="42%" height={Spacing.three} radius={Radii.xs} delay={index * 90 + 40} />
              <SkeletonBox width="26%" height={Spacing.two} radius={Radii.xs} delay={index * 90 + 80} />
            </View>
          </View>
        ))}
        <SkeletonBox
          width="32%"
          height={Spacing.four}
          radius={Radii.xs}
          style={styles.skeletonSection}
        />
        <View style={styles.skeletonTilesRow}>
          {[0, 1, 2].map((index) => (
            <SkeletonBox
              key={index}
              style={styles.skeletonTile}
              radius={Radii.sm}
              delay={300 + index * 90}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  backButton: {
    padding: Spacing.one,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    height: Spacing.five,
    borderRadius: Radii.full,
  },
  input: {
    flex: 1,
    ...Type.body,
    height: '100%',
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  iconButton: {
    padding: Spacing.one,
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
  searchContent: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.three,
  },
  tabsWrap: {
    paddingHorizontal: Spacing.three,
  },
  centered: {
    paddingVertical: Spacing.five,
    alignItems: 'center',
    gap: Spacing.two,
  },
  skeletonFill: {
    flex: 1,
  },
  skeletonSection: {
    marginHorizontal: Spacing.three,
    marginTop: Spacing.three,
  },
  skeletonUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  skeletonUserText: {
    flex: 1,
    gap: Spacing.one,
  },
  skeletonTilesRow: {
    flexDirection: 'row',
    gap: DiscoverMetrics.tileGutter,
    marginHorizontal: Spacing.three,
    marginTop: Spacing.two,
  },
  skeletonTile: {
    flex: 1,
    aspectRatio: 1,
  },
  errorBlock: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingTop: Spacing.five,
  },
  retryButton: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.7,
  },
});
