import {
  Redirect,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Lock, MoreHorizontal, Share2, Flag } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ActionSheet } from '@/components/action-sheet';
import { Icon } from '@/components/icon';
import { PopoverMenu, type AnchorRect } from '@/components/popover-menu';
import { ProfileAction, ProfileActionsRow, ProfileHeader } from '@/components/profile-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ProfileMetrics, Spacing } from '@/constants/theme';
import { useCalls } from '@/features/calls/CallProvider';
import { ConnectionsSheet } from '@/features/social/connections/connections-sheet';
import type { ConnectionKind } from '@/features/social/connections/connections-list';
import { followAction, followLabelKey } from '@/features/social/follow/follow-state';
import { REPORT_REASONS } from '@/features/social/report-reasons';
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
import { userDeepLink } from '@/lib/deep-link';
import type { Gender, UserProfile } from '@/lib/types';

export default function UserProfileScreen() {
  // Le nom et la photo sont passés par l'écran appelant (liste, chat) : le
  // profil s'affiche ainsi instantanément, avant même la réponse du serveur.
  const { id, name, username, avatar, gender: genderParam } = useLocalSearchParams<{
    id: string;
    name?: string;
    username?: string;
    avatar?: string;
    gender?: string;
  }>();
  const initialGender: Gender | null =
    genderParam === 'MALE' || genderParam === 'FEMALE' || genderParam === 'CUSTOM'
      ? genderParam
      : null;
  const { token, user } = useAuth();
  const calls = useCalls();
  const router = useRouter();
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const gridHeight = windowHeight * ProfileMetrics.gridHeightRatio;

  const [profile, setProfile] = useState<UserProfile | null>(() => {
    if (!id) {
      return null;
    }
    const cached = cache.getProfile(id);
    if (cached) {
      return cached;
    }
    if (!name || !username) {
      return null;
    }
    return {
      id,
      username,
      displayName: name,
      bio: null,
      avatarUrl: avatar ? avatar : null,
      coverUrl: null,
      gender: initialGender,
      genderCustom: null,
      pronouns: null,
      work: null,
      education: null,
      relationship: null,
      website: null,
      notificationsEnabled: true,
      notificationSound: true,
      notificationPreview: true,
      createdAt: '',
      isMe: false,
      age: null,
      city: null,
      country: null,
      birthdateSet: false,
      stats: { messages: 0, conversations: 0 },
    };
  });
  const [starting, setStarting] = useState(false);
  const [calling, setCalling] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [following, setFollowing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Vrai pendant un geste commencé dans la zone vignettes de la grille :
  // la page ne doit alors pas défiler, la grille garde le geste à elle seule.
  const [gridTouch, setGridTouch] = useState(false);
  const [connections, setConnections] = useState<{
    userId: string;
    kind: ConnectionKind;
  } | null>(null);
  // Menu « ⋯ » de l'en-tête : ancré au bouton (position mesurée à l'écran),
  // puis motifs de signalement dans une feuille du bas.
  const menuButtonRef = useRef<React.ComponentRef<typeof View>>(null);
  const [menuAnchor, setMenuAnchor] = useState<AnchorRect | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  // Confirmation éphémère (lien copié), effacée au bout de 2,5 s.
  const [notice, setNotice] = useState<string | null>(null);
  // Pages des onglets de la grille + visionneuse plein écran ouverte sur
  // une vignette : même liste des deux côtés, comme Découvrir.
  const gridPages = useProfileGridPages({
    userId: profile?.id ?? id ?? '',
    token: token ?? '',
  });
  const [gridViewer, setGridViewer] = useState<{
    kind: GridTabKey;
    index: number;
  } | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) {
      return;
    }
    try {
      const [result, blockedUsers] = await Promise.all([
        api.getUserProfile(token, id),
        api.listBlockedUsers(token),
      ]);
      setProfile(result);
      cache.setProfile(result);
      setBlocked(blockedUsers.some((item) => item.id === id));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.profileError);
    }
  }, [token, id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Même règle que sur son propre profil : une publication ou une suppression
  // relit la grille au retour, au lieu d'attendre un geste manuel.
  useSocialRefresh(
    useCallback(() => {
      void load();
      void gridPages.refreshLoaded();
    }, [load, gridPages]),
  );

  // Les confirmations (lien copié, signalement envoyé) sont éphémères.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const startConversation = async () => {
    if (!token || !profile) {
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const conversation = await api.createConversation(token, {
        memberIds: [profile.id],
      });
      router.replace({
        pathname: '/chat/[id]',
        params: { id: conversation.id },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.actionError);
      setStarting(false);
    }
  };

  const callUser = async () => {
    if (!token || !profile || calling) {
      return;
    }
    setCalling(true);
    setError(null);
    try {
      const conversation = await api.createConversation(token, {
        memberIds: [profile.id],
      });
      await calls.startCall(conversation.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.actionError);
    } finally {
      setCalling(false);
    }
  };

  const toggleBlock = async () => {
    if (!token || !profile) {
      return;
    }
    try {
      if (blocked) {
        await api.unblockUser(token, profile.id);
      } else {
        await api.blockUser(token, profile.id);
      }
      setBlocked(!blocked);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.actionError);
    }
  };

  /** Partage du profil : pour l'instant, on copie le lien (l'app n'a pas
   *  encore d'adresse web publique de profil). */
  const shareProfile = async () => {
    if (!profile) return;
    await Clipboard.setStringAsync(userDeepLink(profile.id)).catch(() => undefined);
    setNotice(fr.profile.shareProfileCopied);
  };

  /** Signalement du compte : le motif d'abord, l'envoi ensuite. */
  const reportProfile = async (reason: (typeof REPORT_REASONS)[number]['reason']) => {
    if (!token || !profile) return;
    setReportOpen(false);
    try {
      await api.report(token, 'user', profile.id, reason);
      setError(null);
      setNotice(fr.social.reportSent);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.social.reportError);
    }
  };

  /** Monte le menu sous le bouton « ⋯ », à sa position réelle à l'écran. */
  const openMenu = () => {
    const node = menuButtonRef.current;
    if (!node) return;
    node.measureInWindow((x, y, width, height) =>
      setMenuAnchor({ x, y, width, height }),
    );
  };

  const social = profile?.social;
  const followStatus = social?.followStatus ?? 'none';
  // « Suivre en retour » quand c'est ce compte qui suit le visiteur.
  const followLabel =
    followStatus === 'none' && social?.followsViewer
      ? fr.social.followBack
      : fr.social[followLabelKey(followStatus)];

  const toggleFollow = async () => {
    if (!token || !profile || !social || following) {
      return;
    }
    const action = followAction(social.followStatus);
    setFollowing(true);
    setError(null);
    try {
      const result =
        action === 'follow'
          ? await api.followUser(token, profile.id)
          : await api.unfollowUser(token, profile.id);
      setProfile((current) =>
        current
          ? {
              ...current,
              social: {
                ...(current.social ?? social),
                followStatus: result.status,
                followerCount: result.followerCount,
              },
            }
          : current,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.actionError);
    } finally {
      setFollowing(false);
    }
  };

  const openConnections = (kind: ConnectionKind) => {
    if (!profile) return;
    setConnections({ userId: profile.id, kind });
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen
        options={{
          // Le nom d'usage vit dans la barre de navigation, à côté du retour :
          // il n'est donc plus répété dans le corps du profil.
          title: profile?.username
            ? `@${profile.username}`
            : username
              ? `@${username}`
              : fr.tabs.profile,
          // Centré, comme le titre de toutes les barres de l'app.
          headerTitleAlign: 'center',
          headerRight: () =>
            profile && !profile.isMe ? (
              <Pressable
                ref={menuButtonRef}
                onPress={openMenu}
                hitSlop={Spacing.three}
                accessibilityRole="button"
                accessibilityLabel={fr.profile.menu}
                style={({ pressed }) => pressed && { opacity: 0.6 }}>
                <Icon icon={MoreHorizontal} size={22} color={theme.text} />
              </Pressable>
            ) : null,
        }}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        scrollEnabled={!gridTouch}>
        {profile ? (
          <ProfileHeader
            profile={profile}
            showUsername={false}
            onPressEdit={profile.isMe ? () => router.push('/profile/edit') : undefined}
            onPressFollowers={() => openConnections('followers')}
            onPressFollowing={() => openConnections('following')}
          />
        ) : null}

        {/* Actions sous les compteurs, comme Instagram : Suivre, Écrire,
            Appeler. « Bloquer » et les autres options d'un compte vivent dans
            le menu « ⋯ » de la barre du haut. */}
        {profile && !profile.isMe ? (
          <ProfileActionsRow>
            {blocked ? (
              <ProfileAction
                label={fr.profile.unblock}
                onPress={() => void toggleBlock()}
                primary
              />
            ) : (
              <>
                {social ? (
                  <ProfileAction
                    label={followLabel}
                    onPress={() => void toggleFollow()}
                    loading={following}
                    primary={followStatus === 'none'}
                  />
                ) : null}
                <ProfileAction
                  label={fr.profile.write}
                  onPress={() => void startConversation()}
                  loading={starting}
                  primary
                />
                <ProfileAction
                  label={fr.profile.call}
                  onPress={() => void callUser()}
                  loading={calling}
                />
              </>
            )}
          </ProfileActionsRow>
        ) : null}

        {social && social.privateAccount && !social.contentVisible && !profile?.isMe ? (
          <View style={[styles.privateBox, { borderColor: theme.border }]}>
            <Icon icon={Lock} size={20} color={theme.textSecondary} />
            <View style={styles.privateText}>
              <ThemedText style={styles.privateTitle}>{fr.social.privateTitle}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {fr.social.privateBody}
              </ThemedText>
            </View>
          </View>
        ) : null}

        {error ? (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        ) : null}

        {/* Confirmation éphémère (lien copié, signalement envoyé). */}
        {notice ? (
          <ThemedText type="small" themeColor="textSecondary">
            {notice}
          </ThemedText>
        ) : null}

        {/* La grille est le dernier élément du flux : elle remonte avec le
            scroll jusqu'à sa position limite (60 % en bas), puis son scroll
            interne prend le relais. Masquée si le profil est privé. */}
        {profile &&
        (!social || !social.privateAccount || social.contentVisible || profile.isMe) ? (
          <View style={[styles.gridSlot, { minHeight: gridHeight }]}>
            <ProfileGrid
              grid={gridPages}
              isOwn={profile.isMe}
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

      {/* Menu « ⋯ » ancré sous le bouton : trois options — partager,
          signaler, bloquer. Le motif de signalement vient ensuite dans une
          feuille du bas, pour qu'un tap mal placé n'envoie pas un signalement
          définitif. */}
      <PopoverMenu
        anchor={menuAnchor}
        onClose={() => setMenuAnchor(null)}
        items={[
          {
            key: 'share',
            label: fr.profile.shareProfile,
            icon: Share2,
            onPress: () => void shareProfile(),
          },
          {
            key: 'report',
            label: fr.profile.reportProfile,
            icon: Flag,
            onPress: () => setReportOpen(true),
          },
          {
            key: 'block',
            label: blocked ? fr.profile.unblock : fr.profile.block,
            destructive: !blocked,
            onPress: () => void toggleBlock(),
          },
        ]}
      />
      <ActionSheet
        visible={reportOpen}
        title={fr.profile.reportProfile}
        onClose={() => setReportOpen(false)}
        actions={REPORT_REASONS.map((entry) => ({
          key: entry.reason,
          label: entry.label,
          onPress: () => void reportProfile(entry.reason),
        }))}
      />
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
  privateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.threeHalf,
    padding: Spacing.three,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  privateText: { flex: 1, gap: Spacing.half },
  privateTitle: { fontWeight: '600' },
});
