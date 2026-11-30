import { Image } from 'expo-image';
import { BadgeCheck, ChevronRight, ImagePlus, type LucideIcon } from 'lucide-react-native';
import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FontWeight,
  Gutter,
  ProfileMetrics,
  Radii,
  Scrim,
  Spacing,
  Type,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { resolveMediaUrl } from '@/lib/media-url';
import type { UserProfile } from '@/lib/types';

/**
 * Compteurs compacts, comme Instagram : « 1,2 k » au-delà du millier, pour que
 * trois colonnes tiennent à côté de la photo sans jamais tronquer un chiffre.
 */
function compactCount(value: number): string {
  if (value < 1000) {
    return String(value);
  }
  const thousands = value / 1000;
  const rounded = thousands >= 10 ? Math.round(thousands) : Math.round(thousands * 10) / 10;
  return `${String(rounded).replace('.', ',')} k`;
}

interface ProfileHeaderProps {
  profile: UserProfile;
  /** Statistiques posées à droite de la photo, comme sur un profil Instagram. */
  stats?: ReactNode;
  /** Boutons d'action (modifier, suivre, écrire…), sous l'identité. */
  actions?: ReactNode;
  /** @pseudo sous le nom ; masqué pour un compte sans pseudo public. */
  showUsername?: boolean;
  onPressAvatar?: () => void;
  /** Ouvre l'écran qui gère les deux photos ; absent sur le profil d'autrui. */
  onPressCover?: () => void;
  /** Affiche un voile pendant un changement de photo. */
  avatarBusy?: boolean;
}

/**
 * En-tête partagé des profils : couverture plein bord, puis photo et
 * statistiques sur une ligne, identité en pleine largeur, puis les actions.
 *
 * La couverture est la différence assumée avec Instagram — qui n'en a pas :
 * Mbolo donne à chaque compte un bandeau large, et la photo vient s'y poser à
 * cheval plutôt que sous lui.
 */
export function ProfileHeader({
  profile,
  stats,
  actions,
  showUsername = true,
  onPressAvatar,
  onPressCover,
  avatarBusy = false,
}: ProfileHeaderProps) {
  const theme = useTheme();
  const cover = resolveMediaUrl(profile.coverUrl);
  const meta =
    profile.city && profile.age !== null
      ? fr.profile.cityAge(profile.city, profile.age)
      : profile.city
        ? profile.city
        : profile.age !== null
          ? fr.profile.ageOnly(profile.age)
          : null;

  return (
    <View style={styles.header}>
      {/* Le bandeau sort de la marge latérale que l'écran applique au contenu :
          une couverture qui ne toucherait pas les bords ne serait pas une
          couverture. */}
      <Pressable
        onPress={onPressCover}
        disabled={!onPressCover}
        accessibilityRole={onPressCover ? 'button' : 'image'}
        accessibilityLabel={
          onPressCover ? fr.profile.coverChange : `Couverture de ${profile.displayName}`
        }
        style={({ pressed }) => [
          styles.cover,
          { backgroundColor: theme.backgroundSelected },
          pressed && onPressCover ? styles.pressed : null,
        ]}>
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={140}
            recyclingKey={cover}
            accessibilityLabel={`Photo de couverture de ${profile.displayName}`}
          />
        ) : null}
        {onPressCover ? (
          <View style={[styles.coverBadge, { backgroundColor: theme.backgroundElement }]}>
            <Icon icon={ImagePlus} size={16} color={theme.text} />
          </View>
        ) : null}
      </Pressable>

      <View style={styles.topRow}>
        <View style={[styles.avatarFrame, { backgroundColor: theme.background }]}>
          <Pressable
            onPress={onPressAvatar}
            disabled={!onPressAvatar}
            accessibilityRole="imagebutton"
            accessibilityLabel={
              onPressAvatar ? fr.profile.changePhoto : `Photo de profil de ${profile.displayName}`
            }>
            <View>
              <Avatar
                name={profile.displayName}
                uri={profile.avatarUrl}
                size={ProfileMetrics.avatar}
                gender={profile.gender}
              />
              {avatarBusy ? (
                <View style={[styles.avatarOverlay, { borderRadius: Radii.full }]}>
                  <ActivityIndicator color={theme.onAccent} />
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>

        {stats ? <View style={styles.statsSlot}>{stats}</View> : null}
      </View>

      <View style={styles.identity}>
        <View style={styles.nameRow}>
          <ThemedText style={styles.name} numberOfLines={1}>
            {profile.displayName}
          </ThemedText>
          {profile.social?.verified ? (
            <Icon
              icon={BadgeCheck}
              size={ProfileMetrics.verified}
              color={theme.accent}
              strokeWidth={2.4}
            />
          ) : null}
        </View>
        {showUsername ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            @{profile.username}
          </ThemedText>
        ) : null}
        {meta ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {meta}
          </ThemedText>
        ) : null}
        {profile.bio ? (
          <ThemedText themeColor="textSecondary" style={styles.bio}>
            {profile.bio}
          </ThemedText>
        ) : null}
      </View>

      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

export function ProfileStats({
  followers,
  following,
  publications,
  onPressFollowers,
  onPressFollowing,
}: {
  followers: number;
  following: number;
  publications: number;
  onPressFollowers?: () => void;
  onPressFollowing?: () => void;
}) {
  return (
    <View style={styles.stats} accessibilityRole="summary">
      <Stat label={fr.social.publications} value={publications} />
      <Stat label={fr.social.followers} value={followers} onPress={onPressFollowers} />
      <Stat label={fr.social.following} value={following} onPress={onPressFollowing} />
    </View>
  );
}

function Stat({ label, value, onPress }: { label: string; value: number; onPress?: () => void }) {
  const theme = useTheme();
  const content = (
    <>
      <ThemedText style={styles.statValue}>{compactCount(value)}</ThemedText>
      <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
        {label}
      </ThemedText>
    </>
  );
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${value} ${label}`}
      style={({ pressed }) => [styles.stat, pressed && { opacity: 0.6 }]}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.stat} accessibilityLabel={`${value} ${label}`}>
      {content}
    </View>
  );
}

interface ProfileActionProps {
  label: string;
  onPress: () => void;
  /** Style « plein » pour l'action principale. */
  primary?: boolean;
  /** Style « destructif » (bloquer un compte). */
  danger?: boolean;
  loading?: boolean;
  icon?: LucideIcon;
  /** Remplit la largeur disponible : rangée d'actions à parts égales. */
  grow?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Bouton d'action compact, rayon md, hauteur tactile conservée. */
export function ProfileAction({
  label,
  onPress,
  primary = false,
  danger = false,
  loading = false,
  icon,
  grow = false,
  style,
}: ProfileActionProps) {
  const theme = useTheme();
  const contentColor = primary ? theme.onAccent : danger ? theme.danger : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: loading, busy: loading }}
      style={({ pressed }) => [
        styles.action,
        grow && styles.actionGrow,
        { backgroundColor: primary ? theme.accent : theme.backgroundElement },
        (pressed || loading) && { opacity: 0.6 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={contentColor} />
      ) : (
        <>
          {icon ? <Icon icon={icon} size={ProfileMetrics.rowIcon} color={contentColor} /> : null}
          <ThemedText style={[styles.actionLabel, { color: contentColor }]} numberOfLines={1}>
            {label}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

interface ProfileNoticeProps {
  icon: LucideIcon;
  text: string;
  onPress?: () => void;
  /** Libellé lu par les lecteurs d'écran quand la ligne est actionnable. */
  accessibilityLabel?: string;
}

/**
 * Ligne d'information du profil (date de naissance à renseigner, compte
 * bloqué…) : discrète, une seule ligne, chevron quand elle mène quelque part.
 * Elle remplace les boutons pleine largeur qui donnaient l'air d'une action
 * principale à une simple suggestion.
 */
export function ProfileNotice({ icon, text, onPress, accessibilityLabel }: ProfileNoticeProps) {
  const theme = useTheme();
  const content = (
    <>
      <Icon icon={icon} size={ProfileMetrics.rowIcon} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.noticeText}>
        {text}
      </ThemedText>
      {onPress ? <Icon icon={ChevronRight} size={18} color={theme.textSecondary} /> : null}
    </>
  );

  if (!onPress) {
    return <View style={[styles.notice, { backgroundColor: theme.backgroundElement }]}>{content}</View>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? text}
      style={({ pressed }) => [
        styles.notice,
        { backgroundColor: theme.backgroundElement },
        pressed && { opacity: 0.7 },
      ]}>
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.three },
  cover: {
    height: ProfileMetrics.coverHeight,
    // Plein bord : l'écran pose `Gutter` de marge latérale sur son contenu.
    marginHorizontal: -Gutter,
    marginTop: -Spacing.three,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  coverBadge: {
    alignSelf: 'flex-end',
    margin: Spacing.three,
    width: Spacing.four + Spacing.one,
    height: Spacing.four + Spacing.one,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.four,
  },
  avatarFrame: {
    // La photo tombe à cheval sur le bas du bandeau : son centre est posé sur
    // le bord, l'écart de ligne (`header.gap`) est donc compensé.
    marginTop: -ProfileMetrics.avatar / 2 - Spacing.three,
    padding: ProfileMetrics.avatarRing,
    borderRadius: Radii.md,
  },
  statsSlot: { flex: 1, minWidth: 0, paddingBottom: Spacing.one },
  identity: { gap: Spacing.half },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    maxWidth: '100%',
  },
  name: { ...Type.sectionTitle, flexShrink: 1 },
  bio: { ...Type.body, marginTop: Spacing.one },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  action: {
    minHeight: Spacing.five + Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Radii.button,
  },
  actionGrow: { flex: 1 },
  actionLabel: { ...Type.caption, fontWeight: FontWeight.semibold },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Scrim,
  },
  stats: { flexDirection: 'row', gap: Spacing.two },
  stat: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
    minHeight: Spacing.five,
  },
  statValue: { ...Type.sectionTitle },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.threeHalf,
    minHeight: Spacing.five,
  },
  noticeText: { flex: 1 },
  pressed: { opacity: 0.9 },
});
