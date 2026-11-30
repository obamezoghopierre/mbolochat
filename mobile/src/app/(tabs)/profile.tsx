import {
  Redirect,
  useFocusEffect,
  useNavigation,
  useRouter,
} from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { ProfileHeader } from '@/components/profile-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ProfileMetrics, Spacing } from '@/constants/theme';
import { ConnectionsSheet } from '@/features/social/connections/connections-sheet';
import type { ConnectionKind } from '@/features/social/connections/connections-list';
import { ProfileGrid } from '@/features/social/profile/profile-grid';
import { ProfileGridViewer } from '@/features/social/profile/profile-grid-viewer';
import type { GridTabKey } from '@/features/social/profile/use-profile-grid-pages';
import { useProfileGridPages } from '@/features/social/profile/use-profile-grid-pages';
import { useSocialRefresh } from '@/hooks/use-social-refresh';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { cache } from '@/lib/cache';
import type { UserProfile } from '@/lib/types';

export default function ProfileScreen() {
  const { token, user } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const gridHeight = windowHeight * ProfileMetrics.gridHeightRatio;
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    if (!user) {
      return null;
    }
    const cached = cache.getProfile(user.id);
    if (cached) {
      return cached;
    }
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
      coverUrl: user.coverUrl,
      gender: user.gender,
      genderCustom: user.genderCustom,
      pronouns: user.pronouns ?? null,
      work: user.work ?? null,
      education: user.education ?? null,
      relationship: user.relationship ?? null,
      website: user.website ?? null,
      notificationsEnabled: user.notificationsEnabled,
      notificationSound: user.notificationSound ?? true,
      notificationPreview: user.notificationPreview ?? true,
      createdAt: user.createdAt,
      isMe: true,
      age: null,
      city: null,
      country: null,
      birthdateSet: false,
      stats: { messages: 0, conversations: 0 },
    };
  });
  const [error, setError] = useState<string | null>(null);
  // Vrai pendant un geste commencé dans la zone vignettes de la grille :
  // la page ne doit alors pas défiler, la grille garde le geste à elle seule.
  const [gridTouch, setGridTouch] = useState(false);
  const [connections, setConnections] = useState<{
    userId: string;
    kind: ConnectionKind;
  } | null>(null);
  // Pages des onglets de la grille + visionneuse plein écran ouverte sur
  // une vignette : même liste des deux côtés, comme Découvrir.
  const gridPages = useProfileGridPages({
    userId: user?.id ?? '',
    token: token ?? '',
  });
  const [gridViewer, setGridViewer] = useState<{
    kind: GridTabKey;
    index: number;
  } | null>(null);
  const navigation = useNavigation();

  // La feuille « Abonnés / Abonnements » et la visionneuse de la grille
  // doivent s'imposer comme celle des commentaires : la barre du bas est
  // masquée pendant qu'elles sont ouvertes. La visionneuse plein écran masque
  // aussi la barre du haut, comme sur l'écran publication d'Instagram ; la
  // feuille Connexions garde la barre du haut.
  useEffect(() => {
    const hidden = connections !== null || gridViewer !== null;
    const gridViewerOpen = gridViewer !== null;
    navigation.setOptions({
      headerShown: !gridViewerOpen,
      tabBarHidden: hidden,
      tabBarStyle: hidden ? { display: 'none', height: 0 } : undefined,
    } as never);
    return () => {
      navigation.setOptions({
        headerShown: true,
        tabBarHidden: false,
        tabBarStyle: undefined,
      } as never);
    };
  }, [connections, gridViewer, navigation]);

  const load = useCallback(async () => {
    if (!token || !user) {
      return;
    }
    try {
      const result = await api.getUserProfile(token, user.id);
      setProfile(result);
      cache.setProfile(result);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.profileError);
    }
  }, [token, user]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Le profil reste monté : après une publication, la grille est relue dès
  // qu'on revient dessus, sans geste de rafraîchissement.
  useSocialRefresh(
    useCallback(() => {
      void load();
      void gridPages.refreshLoaded();
    }, [load, gridPages]),
  );

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const openConnections = (kind: ConnectionKind) => {
    if (!profile) return;
    setConnections({ userId: profile.id, kind });
  };

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!gridTouch}>
        {profile ? (
          <ProfileHeader
            profile={profile}
            showUsername={false}
            // La pastille caméra ouvre l'écran qui gère les deux photos du
            // profil : couverture et photo de profil au même endroit.
            onPressCover={() => router.push('/profile/photos')}
            onPressEdit={() => router.push('/profile/edit')}
            onPressFollowers={() => openConnections('followers')}
            onPressFollowing={() => openConnections('following')}
          />
        ) : null}

        {error ? (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        ) : null}

        {/* La grille est le dernier élément du flux : elle remonte avec le
            scroll jusqu'à sa position limite (60 % en bas de l'écran), puis
            son scroll interne prend le relais. Le slot la plaque en bas quand
            les infos sont trop courtes pour remplir l'écran. */}
        {profile ? (
          <View style={[styles.gridSlot, { minHeight: gridHeight }]}>
            <ProfileGrid
              grid={gridPages}
              isOwn
              onOpenPost={(kind, index) => setGridViewer({ kind, index })}
              onContentTouchChange={setGridTouch}
            />
          </View>
        ) : null}
      </ScrollView>

      {/* Visionneuse plein écran de la grille, en calque comme celle de
          Découvrir : même liste que l'onglet, actions partagées. */}
      {gridViewer ? (
        <ProfileGridViewer
          token={token}
          kind={gridViewer.kind}
          index={gridViewer.index}
          page={gridPages.pageOf(gridViewer.kind)}
          setTabItems={gridPages.setTabItems}
          onLoadMore={() => void gridPages.loadMoreTab(gridViewer.kind)}
          onRefresh={() => void gridPages.loadTab(gridViewer.kind)}
          onClose={() => setGridViewer(null)}
        />
      ) : null}

      {/* La feuille reste HORS du ScrollView : une VirtualizedList imbriquée
          dans un ScrollView de même orientation casserait le défilement. */}
      {connections ? (
        <ConnectionsSheet
          userId={connections.userId}
          initialKind={connections.kind}
          onClose={() => setConnections(null)}
        />
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    gap: Spacing.four,
  },
  gridSlot: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    // La grille va bord à bord comme Instagram : on annule le padding
    // horizontal du contenu de la page.
    marginHorizontal: -Spacing.three,
  },
});
