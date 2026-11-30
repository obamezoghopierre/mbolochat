import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Bookmark, CalendarDays, ChevronRight, Images, Repeat2 } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ProfileAction, ProfileHeader, ProfileNotice, ProfileStats } from '@/components/profile-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontWeight, Radii, Spacing, TabBarHeight } from '@/constants/theme';
import { ProfileGrid } from '@/features/profile/profile-grid';
import { ProfileTabs, type ProfileTabOption } from '@/features/profile/profile-tabs';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { cache } from '@/lib/cache';
import type { UserProfile } from '@/lib/types';

type ProfileTab = 'publications' | 'reposts';

export default function ProfileScreen() {
  const { token, user } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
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
      coverUrl: user.coverUrl ?? null,
      gender: user.gender,
      genderCustom: user.genderCustom,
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
  const [tab, setTab] = useState<ProfileTab>('publications');
  /** Incrémenté au tirer-pour-actualiser : la grille se recharge sans remonter. */
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshKey((key) => key + 1);
    setRefreshing(false);
  }, [load]);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const openConnections = (kind: 'followers' | 'following') => {
    if (!profile) return;
    router.push({ pathname: '/profile/connections/[id]', params: { id: profile.id, kind } });
  };

  const tabs: ProfileTabOption<ProfileTab>[] = [
    { key: 'publications', label: fr.profile.tabPublications, icon: Images },
    { key: 'reposts', label: fr.profile.tabReposts, icon: Repeat2 },
  ];

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: TabBarHeight + insets.bottom + Spacing.four },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={theme.accent}
            colors={[theme.accent]}
          />
        }
        keyboardShouldPersistTaps="handled">
        {profile ? (
          <>
            <ProfileHeader
              profile={profile}
              onPressCover={() => router.push('/profile/photos')}
              onPressAvatar={() => router.push('/profile/photos')}
              stats={
                <ProfileStats
                  followers={profile.social?.followerCount ?? 0}
                  following={profile.social?.followingCount ?? 0}
                  publications={profile.social?.publicationCount ?? 0}
                  onPressFollowers={() => openConnections('followers')}
                  onPressFollowing={() => openConnections('following')}
                />
              }
              actions={
                <ProfileAction
                  label={fr.profile.edit}
                  onPress={() => router.push('/profile/edit')}
                  grow
                />
              }
            />

            {!profile.birthdateSet ? (
              <ProfileNotice
                icon={CalendarDays}
                text={fr.profile.birthdateNotice}
                onPress={() => router.push('/profile/birthdate')}
                accessibilityLabel={fr.profile.birthdateOnce}
              />
            ) : null}

            <Pressable
              onPress={() => router.push('/saved')}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.savedRow,
                { backgroundColor: theme.backgroundElement },
                pressed && { opacity: 0.7 },
              ]}>
              <Icon icon={Bookmark} size={20} color={theme.text} />
              <ThemedText style={styles.savedLabel}>{fr.social.savedTitle}</ThemedText>
              <Icon icon={ChevronRight} size={18} color={theme.textSecondary} />
            </Pressable>

            <ProfileTabs options={tabs} value={tab} onChange={setTab} />

            <ProfileGrid
              key={tab}
              userId={profile.id}
              token={token}
              source={tab === 'publications' ? 'authored' : 'reposts'}
              isMe
              refreshKey={refreshKey}
            />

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
          <View style={styles.state}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
              {error}
            </ThemedText>
            <Pressable onPress={() => void load()} accessibilityRole="button">
              <ThemedText type="link">{fr.common.retry}</ThemedText>
            </Pressable>
          </View>
        ) : (
          <View style={styles.state}>
            <ActivityIndicator color={theme.accent} />
          </View>
        )}
      </ScrollView>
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
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.threeHalf,
    minHeight: Spacing.five,
  },
  savedLabel: { flex: 1, fontWeight: FontWeight.semibold },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.five,
  },
  stateText: { textAlign: 'center' },
  errorRow: { alignItems: 'center', gap: Spacing.two },
});
