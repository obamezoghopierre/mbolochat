import { BadgeCheck, X } from 'lucide-react-native';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { CompactButton, FeedMetrics, FeedSurface, Radii, Spacing, Type } from '@/constants/theme';
import { fr } from '@/i18n/fr';
import { api, type SuggestedAccount } from '@/lib/api';
import { resolveMediaUrl } from '@/lib/media-url';
import type { FollowState } from '@/lib/types';
import { useTextPostTones } from './pager/feed-tokens';

/**
 * Carte « Suggestions pour toi » glissée dans le fil, comme Instagram :
 * rangée horizontale de comptes avec « Suivre » et ✕ pour écarter.
 * Masquée s'il n'y a rien à proposer.
 */
export function SuggestedAccountsCard({ token }: { token: string }) {
  const tones = useTextPostTones();
  const [items, setItems] = useState<SuggestedAccount[] | null>(null);
  const [followStates, setFollowStates] = useState<
    Map<string, FollowState['status'] | 'sending'>
  >(() => new Map());

  useEffect(() => {
    let alive = true;
    api
      .suggestedAccounts(token)
      .then((list) => alive && setItems(list))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [token]);

  if (!items || items.length === 0) {
    return null;
  }

  const follow = async (account: SuggestedAccount) => {
    setFollowStates((current) => new Map(current).set(account.id, 'sending'));
    try {
      const result = await api.followUser(token, account.id);
      setFollowStates((current) =>
        new Map(current).set(account.id, result.status === 'accepted' ? 'accepted' : 'pending'),
      );
    } catch {
      setFollowStates((current) => new Map(current).set(account.id, 'none'));
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: tones.surface, borderColor: tones.cardBorder }]}>
      <ThemedText style={[styles.title, { color: tones.text }]}>{fr.social.suggestedTitle}</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((account) => {
          const followState = followStates.get(account.id) ?? 'none';
          const isFollowed = followState === 'accepted';
          const followDisabled = followState !== 'none';
          // `?? []` : une API pas encore redémarrée peut répondre sans
          // `mutuals` — on retombe sur le libellé « Populaire ».
          const mutuals = account.mutuals ?? [];
          const mutualNames = mutuals.map((mutual) => mutual.name);
          // Comme Facebook : 1-2 amis en commun → leurs prénoms, au-delà →
          // « N amis en commun » sous les visages qui se chevauchent.
          const reason =
            account.mutualCount > 0 &&
            mutualNames.length > 0 &&
            account.mutualCount <= 2
              ? fr.social.suggestedFollowedBy(mutualNames, 0)
              : account.mutualCount > 0
                ? fr.social.suggestedFriends(account.mutualCount)
                : fr.social.suggestedPopular;
          return (
            <View key={account.id} style={[styles.item, { borderColor: tones.cardBorder }]}>
              <Pressable
                onPress={() => {
                  // « Ne plus suggérer » est mémorisé côté serveur : le
                  // compte ne réapparaîtra pas aux prochains chargements.
                  void api.dismissSuggestedAccount(token, account.id).catch(() => {});
                  setItems((current) => (current ?? []).filter((x) => x.id !== account.id));
                }}
                hitSlop={Spacing.four}
                accessibilityRole="button"
                accessibilityLabel={fr.social.suggestedDismiss}
                style={styles.dismiss}>
                <Icon icon={X} size={14} color={tones.textFaint} />
              </Pressable>
              <Pressable
                onPress={() => router.push(`/user/${account.id}`)}
                accessibilityRole="button"
                style={styles.identity}>
                <Avatar name={account.displayName} uri={resolveMediaUrl(account.avatarUrl)} size={64} />
                <View style={styles.nameRow}>
                  <ThemedText numberOfLines={1} style={[styles.name, { color: tones.text }]}>
                    {account.displayName}
                  </ThemedText>
                  {account.verified ? (
                    <Icon icon={BadgeCheck} size={13} color={tones.verified} strokeWidth={2.4} />
                  ) : null}
                </View>
                {mutuals.length > 0 ? (
                  <View style={styles.mutualFaces}>
                    {mutuals.slice(0, 3).map((mutual, index) => (
                      <View
                        key={`${mutual.name}-${index}`}
                        style={[
                          styles.mutualFace,
                          { borderColor: tones.surface },
                          index > 0 && styles.mutualFaceOverlap,
                        ]}>
                        <Avatar
                          name={mutual.name}
                          uri={resolveMediaUrl(mutual.avatarUrl)}
                          size={FeedMetrics.mutualAvatar}
                          shape="rounded"
                        />
                      </View>
                    ))}
                  </View>
                ) : null}
                <ThemedText type="caption" numberOfLines={1} style={{ color: tones.textSoft }}>
                  {reason}
                </ThemedText>
              </Pressable>
              <Pressable
                onPress={() => void follow(account)}
                disabled={followDisabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: followDisabled }}
                hitSlop={CompactButton.hitSlop}
                style={({ pressed }) => [
                  styles.follow,
                  followState !== 'none'
                    ? { backgroundColor: tones.badge }
                    : { backgroundColor: FeedSurface.follow },
                  pressed && styles.followPressed,
                ]}>
                <ThemedText
                  style={[
                    styles.followText,
                    { color: followState === 'none' ? FeedSurface.onFollow : tones.text },
                  ]}>
                  {followState === 'pending'
                    ? fr.social.requested
                    : isFollowed
                      ? fr.social.suggestedFollowing
                      : fr.social.follow}
                </ThemedText>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.three,
    marginBottom: Spacing.four,
    gap: Spacing.two,
  },
  title: { ...Type.body, fontWeight: '700', paddingHorizontal: Spacing.three },
  row: { gap: Spacing.two, paddingHorizontal: Spacing.three },
  item: {
    width: FeedMetrics.suggestedCardWidth,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.md,
    padding: Spacing.three,
    alignItems: 'center',
    gap: Spacing.two,
  },
  dismiss: { position: 'absolute', right: Spacing.two, top: Spacing.two, zIndex: 1 },
  identity: { alignItems: 'center', gap: Spacing.half, width: '100%' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.half, marginTop: Spacing.one, maxWidth: '100%' },
  // Visages des amis en commun, façon Facebook : vignettes arrondies qui se
  // chevauchent, cerclées de la couleur de la carte pour détacher le collage.
  mutualFaces: { flexDirection: 'row', marginTop: Spacing.one },
  mutualFace: {
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  mutualFaceOverlap: { marginLeft: -Spacing.two },
  name: { ...Type.caption, fontWeight: '700', flexShrink: 1 },
  // Pilule compacte centrée, comme le « Follow » d'Instagram dans les
  // suggestions : jaune au repos, grisée une fois le suivi fait.
  follow: {
    alignSelf: 'center',
    height: CompactButton.height,
    paddingHorizontal: CompactButton.paddingHorizontal,
    borderRadius: CompactButton.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followPressed: { opacity: 0.75 },
  followText: { ...Type.caption, fontWeight: '700' },
});
