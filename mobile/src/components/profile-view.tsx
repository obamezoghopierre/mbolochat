import { Image } from 'expo-image';
import { useNavigation } from 'expo-router';
import {
  BadgeCheck,
  Briefcase,
  Camera,
  GraduationCap,
  Globe,
  Heart,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  CompactButton,
  Gutter,
  Motion,
  ProfileMetrics,
  Radii,
  Scrim,
  Spacing,
  Type,
} from '@/constants/theme';
import { ImageViewer } from '@/features/media/MediaViewers';
import { parseSocialText, type RichSegment } from '@/features/social/publication/rich-text';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { resolveMediaUrl } from '@/lib/media-url';
import type { UserProfile } from '@/lib/types';

/** Bio repliée : nombre de lignes visibles avant « voir plus ». */
const BIO_COLLAPSED_LINES = 3;
/** Seuil de longueur au-delà duquel la bio est repliée d'office. */
const BIO_LONG_CHARS = 140;

interface ProfileHeaderProps {
  profile: UserProfile;
  /** Crayon à côté du nom : accès à l'édition du profil (propre profil). */
  onPressEdit?: () => void;
  /** Masqué sur son propre profil : le @pseudo se règle dans les paramètres. */
  showUsername?: boolean;
  onPressAvatar?: () => void;
  /** Ouvre l'écran qui gère les deux photos ; absent sur le profil d'autrui. */
  onPressCover?: () => void;
  /** Affiche un voile pendant un changement de photo. */
  avatarBusy?: boolean;
  /** Compteurs à droite de la photo : ouvrent les listes abonnés/abonnements. */
  onPressFollowers?: () => void;
  onPressFollowing?: () => void;
}

/**
 * En-tête de profil façon Facebook : photo de couverture pleine largeur,
 * avatar qui chevauche son bord bas, compteurs à droite de la photo, puis nom +
 * badge vérifié + @pseudo + ville·âge, fiche « À propos » et bio.
 *
 * La couverture est la différence assumée avec Instagram — qui n'en a pas :
 * Mbolo donne à chaque compte un bandeau large, et la photo vient s'y poser à
 * cheval plutôt que sous lui.
 */
export function ProfileHeader({
  profile,
  onPressEdit,
  showUsername = true,
  onPressAvatar,
  onPressCover,
  avatarBusy = false,
  onPressFollowers,
  onPressFollowing,
}: ProfileHeaderProps) {
  const theme = useTheme();
  const navigation = useNavigation();
  const coverUri = resolveMediaUrl(profile.coverUrl);
  const avatarUri = resolveMediaUrl(profile.avatarUrl);
  const meta =
    profile.city && profile.age !== null
      ? fr.profile.cityAge(profile.city, profile.age)
      : profile.city
        ? profile.city
        : profile.age !== null
          ? fr.profile.ageOnly(profile.age)
          : null;
  const mutuals = profile.social?.mutuals ?? [];
  const mutualCount = profile.social?.mutualCount ?? 0;

  // Visionneuse plein écran : un appui sur la couverture ou la photo agrandit
  // l'image ; la pastille caméra reste le seul accès à l'édition.
  const [viewerUrls, setViewerUrls] = useState<string[] | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);

  // La barre du bas se retire tant que la visionneuse est ouverte, comme pour
  // les feuilles du fil.
  useEffect(() => {
    if (viewerUrls === null) {
      return;
    }
    navigation.setOptions({
      tabBarHidden: true,
      tabBarStyle: { display: 'none', height: 0 },
    } as never);
    return () => {
      navigation.setOptions({ tabBarHidden: false, tabBarStyle: undefined } as never);
    };
  }, [navigation, viewerUrls]);

  // Fiche « À propos » : relation et site web, affichés seulement si remplis.
  const aboutRows: { key: string; icon: LucideIcon; text: string; url?: string }[] = [];
  if (profile.relationship) {
    aboutRows.push({ key: 'relationship', icon: Heart, text: profile.relationship });
  }
  if (profile.website) {
    const hasScheme = /^https?:\/\//i.test(profile.website);
    aboutRows.push({
      key: 'website',
      icon: Globe,
      text: profile.website.replace(/^https?:\/\//i, ''),
      url: hasScheme ? profile.website : `https://${profile.website}`,
    });
  }

  // Bio : liens, mentions et hashtags stylés ; au-delà de quelques lignes,
  // « voir plus / voir moins » la replie.
  const bio = profile.bio ?? '';
  const bioLong =
    bio.length > BIO_LONG_CHARS || bio.split('\n').length > BIO_COLLAPSED_LINES;
  const bioSegments = bio ? parseSocialText(bio) : [];
  const renderBioSegments = () =>
    bioSegments.map((segment: RichSegment, index: number) => {
      if (segment.kind === 'link') {
        return (
          <ThemedText
            key={index}
            type="small"
            themeColor="text"
            onPress={() => void Linking.openURL(segment.url).catch(() => undefined)}
            style={{ color: theme.accentStrong, textDecorationLine: 'underline' }}>
            {segment.value}
          </ThemedText>
        );
      }
      if (segment.kind === 'mention' || segment.kind === 'hashtag') {
        return (
          <ThemedText
            key={index}
            type="small"
            themeColor="text"
            style={{ color: theme.accentStrong, fontWeight: '600' }}>
            {segment.value}
          </ThemedText>
        );
      }
      return (
        <ThemedText key={index} type="small" themeColor="text">
          {segment.value}
        </ThemedText>
      );
    });

  return (
    <View style={styles.headerBlock}>
      {/* Couverture : marges négatives pour revenir au bord de l'écran alors
          que le contenu du ScrollView porte `Gutter` de marge latérale. */}
      <Pressable
        onPress={() => (coverUri ? setViewerUrls([coverUri]) : undefined)}
        disabled={!coverUri}
        accessibilityRole={coverUri ? 'imagebutton' : 'image'}
        accessibilityLabel={fr.profile.viewCover}
        style={[
          styles.cover,
          { height: ProfileMetrics.coverHeight, marginHorizontal: -Gutter },
        ]}>
        {coverUri ? (
          <Image
            source={{ uri: coverUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="disk"
            recyclingKey={coverUri}
            transition={Motion.fast}
          />
        ) : (
          // Sans photo, la couverture prend le fond de l'écran : un aplat
          // `backgroundElement` faisait une bande plus claire que le profil.
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }]}
          />
        )}
        <CoverEdgeFades color={theme.background} />
        {onPressCover ? (
          <Pressable
            onPress={onPressCover}
            style={styles.coverBadge}
            hitSlop={Spacing.one}
            accessibilityRole="button"
            accessibilityLabel={coverUri ? fr.profile.changeCover : fr.profile.addCover}>
            <Icon icon={Camera} size={18} color={theme.text} />
          </Pressable>
        ) : null}
      </Pressable>

      <View style={styles.topRow}>
        <View style={styles.avatarLift}>
          <Pressable
            onPress={avatarUri ? () => setViewerUrls([avatarUri]) : onPressAvatar}
            disabled={!avatarUri && !onPressAvatar}
            accessibilityRole="imagebutton"
            accessibilityLabel={fr.profile.changePhoto}>
            <View>
              <Avatar
                name={profile.displayName}
                uri={profile.avatarUrl}
                size={ProfileMetrics.avatarSize}
                gender={profile.gender}
              />
              {avatarBusy ? (
                <View style={[styles.avatarOverlay, { borderRadius: Radii.md }]}>
                  <ActivityIndicator color={theme.onAccent} />
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>

        {profile.social ? (
          <View style={[styles.avatarBand, styles.statsBand]}>
            <ProfileStats
              followers={profile.social.followerCount}
              following={profile.social.followingCount}
              publications={profile.social.publicationCount}
              onPressFollowers={onPressFollowers}
              onPressFollowing={onPressFollowing}
            />
          </View>
        ) : null}
      </View>

      <View style={styles.identity}>
        <View style={styles.nameRow} accessibilityLabel={profile.displayName}>
          <ThemedText style={styles.name} numberOfLines={1}>
            {profile.displayName}
          </ThemedText>
          {profile.social?.verified ? (
            <Icon icon={BadgeCheck} size={Spacing.threeHalf} color={theme.accentStrong} />
          ) : null}
        </View>

        {/* Pronom(s) + « ville · âge » + « Modifier » sur la même ligne. */}
        {profile.pronouns || meta || onPressEdit ? (
          <View style={styles.nameLine}>
            {profile.pronouns ? (
              <ThemedText type="small" numberOfLines={1} style={styles.pronounsInline}>
                {profile.pronouns}
              </ThemedText>
            ) : null}
            {meta ? (
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
                style={styles.metaInline}>
                {meta}
              </ThemedText>
            ) : null}
            {onPressEdit ? (
              <Pressable
                onPress={onPressEdit}
                hitSlop={Spacing.one}
                accessibilityRole="button"
                accessibilityLabel={fr.profile.edit}
                style={styles.editInline}>
                <ThemedText
                  type="small"
                  style={[styles.editButtonText, { color: theme.accentStrong }]}>
                  {fr.profile.editShort}
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {showUsername ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            @{profile.username}
          </ThemedText>
        ) : null}

        {mutualCount > 0 ? (
          <View style={styles.mutualRow}>
            {mutuals.slice(0, 3).map((mutual, index) => (
              <View
                key={`${mutual.name}-${index}`}
                style={[
                  styles.mutualFace,
                  { borderColor: theme.background },
                  index > 0 && styles.mutualFaceOverlap,
                ]}>
                <Avatar
                  name={mutual.name}
                  uri={resolveMediaUrl(mutual.avatarUrl)}
                  size={ProfileMetrics.mutualAvatar}
                  shape="rounded"
                />
              </View>
            ))}
            <ThemedText
              type="small"
              themeColor="textSecondary"
              numberOfLines={1}
              style={styles.mutualLabel}>
              {fr.profile.mutualFriends(mutualCount)}
            </ThemedText>
          </View>
        ) : null}

        {/* Travail et études sur une même ligne : [💼 emploi] · [🎓 école]. */}
        {profile.work || profile.education ? (
          <View style={styles.aboutRow}>
            {profile.work ? (
              <View style={styles.aboutGroup}>
                <Icon icon={Briefcase} size={14} color={theme.textSecondary} />
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  numberOfLines={1}
                  style={styles.aboutText}>
                  {profile.work}
                </ThemedText>
              </View>
            ) : null}
            {profile.work && profile.education ? (
              <ThemedText type="small" themeColor="textSecondary">
                ·
              </ThemedText>
            ) : null}
            {profile.education ? (
              <View style={styles.aboutGroup}>
                <Icon icon={GraduationCap} size={14} color={theme.textSecondary} />
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  numberOfLines={1}
                  style={styles.aboutText}>
                  {profile.education}
                </ThemedText>
              </View>
            ) : null}
          </View>
        ) : null}

        {aboutRows.map((row) => {
          const url = row.url;
          return (
            <Pressable
              key={row.key}
              onPress={url ? () => void Linking.openURL(url) : undefined}
              disabled={!url}
              accessibilityRole={url ? 'link' : undefined}
              style={styles.aboutRow}>
              <Icon icon={row.icon} size={14} color={theme.textSecondary} />
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
                style={styles.aboutText}>
                {row.text}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {/* Bio pleine largeur sous l'identité : texte enrichi, repliable. */}
      {bio ? (
        <View>
          <ThemedText
            type="small"
            themeColor="text"
            style={styles.bio}
            numberOfLines={bioLong && !bioExpanded ? BIO_COLLAPSED_LINES : undefined}>
            {renderBioSegments()}
          </ThemedText>
          {bioLong ? (
            <Pressable
              onPress={() => setBioExpanded((current) => !current)}
              hitSlop={6}
              accessibilityRole="button">
              <ThemedText type="micro" themeColor="textSecondary">
                {bioExpanded ? fr.social.seeLess : fr.social.seeMore}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {viewerUrls ? (
        <ImageViewer
          urls={viewerUrls}
          initialIndex={0}
          onClose={() => setViewerUrls(null)}
        />
      ) : null}
    </View>
  );
}

/**
 * Fondu d'assombrissement en haut et en bas de la couverture : l'image se
 * dissout dans le fond de l'écran, comme si elle s'effaçait aux bords
 * (dégradé SVG — `expo-linear-gradient` n'est pas embarqué dans le build).
 * À poser en dernier dans le conteneur de la couverture.
 */
export function CoverEdgeFades({ color }: { color: string }) {
  const base = `cover-fade-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Svg
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={`${base}-top`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id={`${base}-bottom`} x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor={color} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="33%" fill={`url(#${base}-top)`} />
      <Rect x="0" y="67%" width="100%" height="33%" fill={`url(#${base}-bottom)`} />
    </Svg>
  );
}

/** Rangée de boutons d'action sous les compteurs (suivre, message, appeler…). */
export function ProfileActionsRow({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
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
      <Stat label={fr.social.followers} value={followers} onPress={onPressFollowers} />
      <Stat label={fr.social.following} value={following} onPress={onPressFollowing} />
      <Stat label={fr.social.publications} value={publications} />
    </View>
  );
}

function Stat({
  label,
  value,
  onPress,
}: {
  label: string;
  value: number;
  onPress?: () => void;
}) {
  const content = (
    <>
      <ThemedText style={styles.statValue}>{value}</ThemedText>
      <ThemedText type="micro" themeColor="textSecondary" numberOfLines={1}>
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
}

/** Bouton d'action compact, rayon md, hauteur tactile conservée. */
export function ProfileAction({
  label,
  onPress,
  primary = false,
  danger = false,
  loading = false,
}: ProfileActionProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: loading, busy: loading }}
      hitSlop={CompactButton.hitSlop}
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor: primary ? theme.accentSolid : theme.backgroundElement,
          opacity: pressed || loading ? 0.6 : 1,
        },
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={primary ? theme.onAccent : theme.text} />
      ) : (
        <ThemedText
          numberOfLines={1}
          style={[
            styles.actionLabel,
            { color: primary ? theme.onAccent : danger ? theme.danger : theme.text },
          ]}>
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerBlock: { gap: Spacing.two },
  cover: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Pastille caméra sans fond, en haut à gauche de la couverture, alignée sur
  // la gouttière du contenu — la zone est estompée par le fondu haut.
  coverBadge: {
    position: 'absolute',
    top: 0,
    left: Gutter,
    width: ProfileMetrics.coverBadgeSize,
    height: ProfileMetrics.coverBadgeSize,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  avatarLift: {
    // L'avatar chevauche le bord bas de la couverture : `avatarOverlap`
    // pixels restent sur l'image. Le `+ Spacing.two` compense le gap de
    // `headerBlock` pour que le bord haut soit exactement à
    // `coverBottom - avatarOverlap`.
    marginTop: -(ProfileMetrics.avatarOverlap + Spacing.two),
  },
  // Bande de la hauteur exacte de l'avatar, remontée du même montant : son
  // contenu est centré sur la photo de profil.
  avatarBand: {
    height: ProfileMetrics.avatarSize,
    justifyContent: 'center',
    marginTop: -(ProfileMetrics.avatarOverlap + Spacing.two),
  },
  statsBand: { flex: 1, minWidth: 0 },
  editInline: {
    marginLeft: 'auto',
    justifyContent: 'center',
    paddingVertical: Spacing.half,
  },
  editButtonText: { ...Type.caption, fontWeight: '700' },
  identity: {
    alignSelf: 'stretch',
    alignItems: 'flex-start',
    gap: Spacing.half,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: Spacing.half,
  },
  name: { ...Type.screenTitle, flexShrink: 1 },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: Spacing.two,
  },
  pronounsInline: { flexShrink: 1 },
  metaInline: { flexShrink: 1 },
  // Visages des amis en commun qui se chevauchent, cerclés du fond de page
  // pour détacher le collage.
  mutualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.half,
  },
  mutualFace: {
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  mutualFaceOverlap: { marginLeft: -Spacing.two },
  mutualLabel: { flexShrink: 1, marginLeft: Spacing.one },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    alignSelf: 'stretch',
  },
  aboutGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexShrink: 1,
    minWidth: 0,
  },
  aboutText: { flexShrink: 1 },
  bio: { marginTop: Spacing.one },
  actions: {
    flexDirection: 'row',
    // Pas de retour à la ligne : « Se désabonner », « Écrire » et « Appeler »
    // partagent une seule rangée et se répartissent la largeur à parts égales.
    // Avec `wrap`, un libellé long poussait le troisième bouton à la ligne.
    flexWrap: 'nowrap',
    gap: Spacing.two,
  },
  action: {
    flex: 1,
    height: CompactButton.height,
    paddingHorizontal: CompactButton.paddingHorizontal,
    borderRadius: CompactButton.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { ...Type.caption, fontWeight: '600', textAlign: 'center' },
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
  statValue: { ...Type.body, fontWeight: '700' },
});
