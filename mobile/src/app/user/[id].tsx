import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ban, Images, Lock, MoreHorizontal, Phone, Repeat2, UserRound } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { Icon } from '@/components/icon';
import { ProfileAction, ProfileHeader, ProfileStats } from '@/components/profile-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontWeight, Radii, Spacing } from '@/constants/theme';
import { useCalls } from '@/features/calls/CallProvider';
import { ProfileGrid } from '@/features/profile/profile-grid';
import { ProfileTabs, type ProfileTabOption } from '@/features/profile/profile-tabs';
import { AboutAccountSheet } from '@/features/social/feed/about-account-sheet';
import { followAction } from '@/features/social/follow/follow-state';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { cache } from '@/lib/cache';
import type { Gender, UserProfile } from '@/lib/types';

type ProfileTab = 'publications' | 'reposts';

/** Libellé du bouton d'abonnement, aux mots d'Instagram. */
function followLabel(profile: UserProfile | null): string {
  const social = profile?.social;
  if (!social) {
    return fr.social.follow;
  }
  if (social.followStatus === 'accepted') {
    return fr.social.followingCompact;
  }
  if (social.followStatus === 'pending') {
    return fr.social.requested;
  }
  return social.followsViewer ? fr.social.followBack : fr.social.follow;
}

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
  const insets = useSafeAreaInsets();
  const theme = useTheme();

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
  const [tab, setTab] = useState<ProfileTab>('publications');
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** `null` = feuille « À propos de ce compte » fermée. */
  const [aboutId, setAboutId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshKey((key) => key + 1);
    setRefreshing(false);
  }, [load]);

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
      const conversation = await api.createConversation(token, { memberIds: [profile.id] });
      router.replace({ pathname: '/chat/[id]', params: { id: conversation.id } });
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
      const conversation = await api.createConversation(token, { memberIds: [profile.id] });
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
        // Le contenu n'est plus accessible dans un sens comme dans l'autre :
        // on revient sur la grille de publications plutôt que de laisser des
        // vignettes qu'un appui ne peut plus ouvrir.
        setTab('publications');
      }
      setBlocked(!blocked);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.actionError);
    }
  };

  /** Bloquer ou débloquer demande toujours une confirmation, comme Instagram. */
  const confirmBlock = () => {
    if (!profile) {
      return;
    }
    if (blocked) {
      Alert.alert(fr.profile.unblockTitle(profile.displayName), fr.profile.unblockBody, [
        { text: fr.common.cancel, style: 'cancel' },
        { text: fr.profile.unblock, onPress: () => void toggleBlock() },
      ]);
      return;
    }
    Alert.alert(fr.profile.blockTitle(profile.displayName), fr.profile.blockBody, [
      { text: fr.common.cancel, style: 'cancel' },
      { text: fr.profile.block, style: 'destructive', onPress: () => void toggleBlock() },
    ]);
  };

  const social = profile?.social;
  const isMe = profile?.isMe === true;
  const contentVisible = social?.contentVisible ?? false;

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

  const openConnections = (kind: 'followers' | 'following') => {
    if (!profile) return;
    router.push({ pathname: '/profile/connections/[id]', params: { id: profile.id, kind } });
  };

  const tabs: ProfileTabOption<ProfileTab>[] = [
    { key: 'publications', label: fr.profile.tabPublications, icon: Images },
    { key: 'reposts', label: fr.profile.tabReposts, icon: Repeat2 },
  ];

  // Les actions secondaires vivent dans « ⋯ », comme sur Instagram : les
  // quatre boutons alignés d'avant débordaient sur deux lignes.
  const menuActions: SheetAction[] = profile
    ? [
        { key: 'call', label: fr.profile.call, icon: Phone, onPress: () => void callUser() },
        {
          key: 'about',
          label: fr.profile.aboutAccount,
          icon: UserRound,
          onPress: () => setAboutId(profile.id),
        },
        {
          key: 'block',
          label: fr.profile.block,
          icon: Ban,
          destructive: true,
          onPress: confirmBlock,
        },
      ]
    : [];

  const infoBox = (icon: typeof Lock, title: string, body: string) => (
    <View style={[styles.infoBox, { borderColor: theme.border }]}>
      <Icon icon={icon} size={20} color={theme.textSecondary} />
      <View style={styles.infoText}>
        <ThemedText style={styles.infoTitle}>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {body}
        </ThemedText>
      </View>
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: profile?.displayName ?? name ?? 'Profil' }} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + Spacing.four },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }>
        {profile ? (
          <>
            <ProfileHeader
              profile={profile}
              onPressCover={isMe ? () => router.push('/profile/photos') : undefined}
              onPressAvatar={isMe ? () => router.push('/profile/photos') : undefined}
              stats={
                social ? (
                  <ProfileStats
                    followers={social.followerCount}
                    following={social.followingCount}
                    publications={social.publicationCount}
                    onPressFollowers={() => openConnections('followers')}
                    onPressFollowing={() => openConnections('following')}
                  />
                ) : undefined
              }
              actions={
                isMe ? (
                  <ProfileAction
                    label={fr.profile.edit}
                    onPress={() => router.push('/profile/edit')}
                    grow
                  />
                ) : blocked ? (
                  <ProfileAction
                    label={fr.profile.unblock}
                    onPress={() => void confirmBlock()}
                    primary
                    grow
                  />
                ) : (
                  <>
                    {social ? (
                      <ProfileAction
                        label={followLabel(profile)}
                        onPress={() => void toggleFollow()}
                        loading={following}
                        primary={social.followStatus === 'none'}
                        grow
                      />
                    ) : null}
                    <ProfileAction
                      label={fr.profile.write}
                      onPress={() => void startConversation()}
                      loading={starting}
                      grow
                    />
                    <Pressable
                      onPress={() => setMenuOpen(true)}
                      accessibilityRole="button"
                      accessibilityLabel={fr.profile.menu}
                      style={({ pressed }) => [
                        styles.moreButton,
                        { backgroundColor: theme.backgroundElement },
                        pressed && { opacity: 0.6 },
                      ]}>
                      <Icon icon={MoreHorizontal} size={20} color={theme.text} />
                    </Pressable>
                  </>
                )
              }
            />

            {blocked
              ? infoBox(Lock, fr.profile.blockedTitle, fr.profile.blockedBody)
              : social && social.privateAccount && !contentVisible && !isMe
                ? infoBox(Lock, fr.social.privateTitle, fr.social.privateBody)
                : (
                    <>
                      <ProfileTabs options={tabs} value={tab} onChange={setTab} />
                      <ProfileGrid
                        key={tab}
                        userId={profile.id}
                        token={token}
                        source={tab === 'publications' ? 'authored' : 'reposts'}
                        isMe={isMe}
                        refreshKey={refreshKey}
                      />
                    </>
                  )}

            {error ? (
              <View style={styles.errorRow}>
                <ThemedText type="small" style={{ color: theme.danger }}>
                  {error}
                </ThemedText>
                <Pressable onPress={() => void load()} accessibilityRole="button">
                  <ThemedText type="link">{fr.common.retry}</ThemedText>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : error ? (
          <View style={styles.errorRow}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
              {error}
            </ThemedText>
            <Pressable onPress={() => void load()} accessibilityRole="button">
              <ThemedText type="link">{fr.common.retry}</ThemedText>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <ActionSheet
        visible={menuOpen}
        title={profile?.displayName}
        actions={menuActions}
        onClose={() => setMenuOpen(false)}
      />

      <AboutAccountSheet
        token={token}
        userId={aboutId}
        onClose={() => setAboutId(null)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.four,
  },
  moreButton: {
    width: Spacing.five + Spacing.two,
    minHeight: Spacing.five + Spacing.two,
    borderRadius: Radii.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.threeHalf,
    padding: Spacing.three,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  infoText: {
    flex: 1,
    gap: Spacing.half,
  },
  infoTitle: {
    fontWeight: FontWeight.semibold,
  },
  stateText: { textAlign: 'center' },
  errorRow: { alignItems: 'center', gap: Spacing.two },
});
