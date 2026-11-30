import { Image } from "expo-image";
import {
  BadgeCheck,
  Briefcase,
  Camera,
  GraduationCap,
  Globe,
  Heart,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { useNavigation } from "expo-router";
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { ThemedText } from "@/components/themed-text";
import {
  Gutter,
  Motion,
  ProfileMetrics,
  Radii,
  Scrim,
  Spacing,
  Type,
} from "@/constants/theme";
import { ImageViewer } from "@/features/media/MediaViewers";
import {
  parseSocialText,
  type RichSegment,
} from "@/features/social/publication/rich-text";
import { useTheme } from "@/hooks/use-theme";
import { fr } from "@/i18n/fr";
import { resolveMediaUrl } from "@/lib/media-url";
import type { UserProfile } from "@/lib/types";

/** Bio repliée : nombre de lignes visibles et seuil de longueur pour « voir plus ». */
const BIO_COLLAPSED_LINES = 2;
const BIO_LONG_CHARS = 140;
/** Place réservée à « … voir plus » dans les deux lignes repliées. */
const BIO_TOGGLE_RESERVE = 16;

interface ProfileHeaderProps {
  profile: UserProfile;
  /** Icône de crayon à côté du nom complet (accès à l'édition du profil). */
  onPressEdit?: () => void;
  /** Masqué sur son propre profil : le @pseudo se consulte et se copie dans les paramètres. */
  showUsername?: boolean;
  onPressAvatar?: () => void;
  /** Affiche un voile pendant un changement de photo. */
  avatarBusy?: boolean;
  /** Rendu de la couverture pressable, avec pastille d'édition (propre profil). */
  onPressCover?: () => void;
  /** Compteurs à droite de la photo : ouvrent les listes abonnés/abonnements. */
  onPressFollowers?: () => void;
  onPressFollowing?: () => void;
}

/**
 * En-tête de profil façon Facebook : photo de couverture pleine largeur,
 * avatar qui chevauche son bord bas, puis nom + badge vérifié + @pseudo +
 * ville·âge et bio en dessous. Les compteurs (`ProfileStats`) et les actions
 * (`ProfileActionsRow`) viennent après, dans cet ordre.
 */
export function ProfileHeader({
  profile,
  onPressEdit,
  showUsername = true,
  onPressAvatar,
  avatarBusy = false,
  onPressCover,
  onPressFollowers,
  onPressFollowing,
}: ProfileHeaderProps) {
  const theme = useTheme();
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
  // Fiche « À propos » : lignes icône + texte, affichées seulement si remplies.
  // Travail et études partagent la même ligne ; le site web est cliquable.
  const aboutRows: {
    key: string;
    icon: LucideIcon;
    text: string;
    url?: string;
  }[] = [];
  if (profile.relationship) {
    aboutRows.push({
      key: "relationship",
      icon: Heart,
      text: profile.relationship,
    });
  }
  if (profile.website) {
    const hasScheme = /^https?:\/\//i.test(profile.website);
    aboutRows.push({
      key: "website",
      icon: Globe,
      text: profile.website.replace(/^https?:\/\//i, ""),
      url: hasScheme ? profile.website : `https://${profile.website}`,
    });
  }
  // L'API renvoie des chemins signés relatifs : un seul résolveur évite de
  // casser les URL absolues, protocol-relative ou `data:`.
  const coverUri = resolveMediaUrl(profile.coverUrl);
  const avatarUri = resolveMediaUrl(profile.avatarUrl);
  // Appui sur la couverture ou l'avatar = visionneuse plein écran ; la
  // pastille caméra reste le seul accès à l'édition (`onPressCover`).
  const [viewerUrls, setViewerUrls] = useState<string[] | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  // Mesure invisible du bio : lignes rendues et capacité en caractères des
  // deux premières lignes, pour placer « voir plus » sur la dernière ligne.
  const [bioMetrics, setBioMetrics] = useState<{
    lines: number;
    capacity: number;
  } | null>(null);
  const openViewer = (uri: string | null) => {
    if (uri) {
      setViewerUrls([uri]);
    }
  };
  // La barre d'onglets se masque tant que la visionneuse est ouverte, comme
  // pour les feuilles du fil — la modale la couvrirait de toute façon, mais
  // on la retire aussi du layout pour ne pas la voir transparaître.
  const navigation = useNavigation();
  useEffect(() => {
    if (viewerUrls === null) {
      return;
    }
    navigation.setOptions({
      tabBarHidden: true,
      tabBarStyle: { display: "none", height: 0 },
    } as never);
    return () => {
      navigation.setOptions({
        tabBarHidden: false,
        tabBarStyle: undefined,
      } as never);
    };
  }, [navigation, viewerUrls]);

  // Bio façon Instagram/Facebook : liens cliquables, mentions et hashtags
  // stylés ; au-delà de quelques lignes, « voir plus / voir moins » replie.
  const bio = profile.bio ?? "";
  const bioLong = bioMetrics
    ? bioMetrics.lines > BIO_COLLAPSED_LINES
    : bio.length > BIO_LONG_CHARS ||
      bio.split("\n").length > BIO_COLLAPSED_LINES;
  const bioSegments = bio ? parseSocialText(bio) : [];
  const renderBioSegments = (segments: RichSegment[] = bioSegments) =>
    segments.map((segment, index) => {
      if (segment.kind === "text") {
        return (
          <ThemedText key={index} type="small" themeColor="text">
            {segment.value}
          </ThemedText>
        );
      }
      if (segment.kind === "link") {
        return (
          <ThemedText
            key={index}
            type="small"
            themeColor="text"
            onPress={() =>
              void Linking.openURL(segment.url).catch(() => undefined)
            }
            style={{ color: theme.accent, textDecorationLine: "underline" }}
          >
            {segment.value}
          </ThemedText>
        );
      }
      return (
        <ThemedText
          key={index}
          type="small"
          themeColor="text"
          style={{ color: theme.accent, fontWeight: "600" }}
        >
          {segment.value}
        </ThemedText>
      );
    });
  // Bio repliée : tronque les segments à la capacité mesurée des deux
  // premières lignes, en réservant la place du « … voir plus » final.
  const collapsedBioSegments = () => {
    if (!bioMetrics) {
      return bioSegments;
    }
    let budget = Math.max(0, bioMetrics.capacity - BIO_TOGGLE_RESERVE);
    const segments: RichSegment[] = [];
    for (const segment of bioSegments) {
      if (budget <= 0) {
        break;
      }
      if (segment.value.length <= budget) {
        segments.push(segment);
        budget -= segment.value.length;
      } else {
        segments.push({ ...segment, value: segment.value.slice(0, budget) });
        break;
      }
    }
    return segments;
  };

  return (
    <View style={styles.headerBlock}>
      {/* Couverture : marges négatives pour revenir au bord de l'écran alors
          que le contenu du ScrollView est.paddingHorizontal. */}
      <Pressable
        onPress={() => openViewer(coverUri)}
        disabled={!coverUri}
        accessibilityRole={coverUri ? "imagebutton" : "image"}
        accessibilityLabel={fr.profile.viewCover}
        style={[
          styles.cover,
          // Hauteur fixe : la couverture démarre en haut de l'écran, sous la
          // barre transparente — le même cadrage partout (profil onglet et
          // profil d'un autre utilisateur).
          { height: ProfileMetrics.coverHeight, marginHorizontal: -Gutter },
        ]}
      >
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
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: theme.backgroundElement },
            ]}
          />
        )}
        <CoverEdgeFades color={theme.background} />
        {onPressCover ? (
          <Pressable
            onPress={onPressCover}
            style={styles.coverBadge}
            hitSlop={Spacing.one}
            accessibilityRole="button"
            accessibilityLabel={
              coverUri ? fr.profile.changeCover : fr.profile.addCover
            }
          >
            <Icon icon={Camera} size={18} color={theme.text} />
          </Pressable>
        ) : null}
      </Pressable>

      {/* Ligne de la photo : avatar à cheval sur la couverture, compteurs
          centrés sur sa hauteur à droite, « Modifier » au bord — puis les
          infos (@pseudo, ville·âge, fiche « À propos ») en dessous. */}
      <View style={styles.topRow}>
        <View style={styles.avatarLift}>
          <Pressable
            onPress={avatarUri ? () => openViewer(avatarUri) : onPressAvatar}
            disabled={!avatarUri && !onPressAvatar}
            accessibilityRole="imagebutton"
          >
            <View>
              <Avatar
                name={profile.displayName}
                uri={profile.avatarUrl}
                size={ProfileMetrics.avatarSize}
                gender={profile.gender}
              />
              {avatarBusy ? (
                <View
                  style={[styles.avatarOverlay, { borderRadius: Radii.md }]}
                >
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
        {/* Le nom reste dans le profil, sous la photo : la barre du haut porte
            le @pseudo, comme sur Instagram, et non un doublon du nom. */}
        <View
          style={styles.nameRow}
          accessibilityLabel={
            profile.social?.verified
              ? `${profile.displayName}, ${fr.social.verifiedAccount}`
              : profile.displayName
          }
        >
          <ThemedText style={styles.name} numberOfLines={1}>
            {profile.displayName}
          </ThemedText>
          {profile.social?.verified ? (
            <Icon icon={BadgeCheck} size={Spacing.threeHalf} color={theme.accent} />
          ) : null}
        </View>
        {/* Pronom(s) + « ville · âge » + « Modifier » sur la même ligne. */}
        {profile.pronouns || meta || onPressEdit ? (
          <View style={styles.nameLine}>
            {profile.pronouns ? (
              <ThemedText
                type="small"
                numberOfLines={1}
                style={styles.pronounsInline}
              >
                {profile.pronouns}
              </ThemedText>
            ) : null}
            {meta ? (
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
                style={styles.metaInline}
              >
                {meta}
              </ThemedText>
            ) : null}
            {onPressEdit ? (
              <Pressable
                onPress={onPressEdit}
                hitSlop={Spacing.one}
                accessibilityRole="button"
                accessibilityLabel={fr.profile.edit}
                style={styles.editInline}
              >
                <ThemedText
                  type="small"
                  style={[styles.editButtonText, { color: theme.accent }]}
                >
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
                ]}
              >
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
              style={styles.mutualLabel}
            >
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
                  style={styles.aboutText}
                >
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
                <Icon
                  icon={GraduationCap}
                  size={14}
                  color={theme.textSecondary}
                />
                <ThemedText
                  type="small"
                  themeColor="textSecondary"
                  numberOfLines={1}
                  style={styles.aboutText}
                >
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
              accessibilityRole={url ? "link" : undefined}
              style={styles.aboutRow}
            >
              <Icon icon={row.icon} size={14} color={theme.textSecondary} />
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
                style={styles.aboutText}
              >
                {row.text}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {/* Bio pleine largeur sous l'identité : texte enrichi, repliable.
          La mesure invisible donne la capacité réelle des deux lignes pour
          placer « … voir plus » sur la dernière ligne, façon Instagram. */}
      {bio ? (
        <View>
          <ThemedText
            type="small"
            themeColor="text"
            style={styles.bioMeasure}
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            onTextLayout={(event) => {
              const lines = event.nativeEvent.lines;
              const capacity = lines
                .slice(0, BIO_COLLAPSED_LINES)
                .reduce((total, line) => total + line.text.length, 0);
              setBioMetrics((previous) =>
                previous &&
                previous.lines === lines.length &&
                previous.capacity === capacity
                  ? previous
                  : { lines: lines.length, capacity },
              );
            }}
          >
            {/* Mesure les segments stylés (gras/souligné) : les sauts de
                ligne correspondent exactement au rendu visible. */}
            {renderBioSegments()}
          </ThemedText>
          {bioLong && !bioExpanded && bioMetrics ? (
            <ThemedText type="small" themeColor="text" style={styles.bio}>
              {renderBioSegments(collapsedBioSegments())}
              {"… "}
              <ThemedText
                type="micro"
                themeColor="text"
                onPress={() => setBioExpanded(true)}
                accessibilityRole="button"
              >
                {fr.social.seeMore}
              </ThemedText>
            </ThemedText>
          ) : (
            <>
              <ThemedText
                type="small"
                themeColor="text"
                style={styles.bio}
                numberOfLines={
                  bioLong && !bioExpanded ? BIO_COLLAPSED_LINES : undefined
                }
              >
                {renderBioSegments()}
                {bioExpanded ? (
                  <>
                    {" "}
                    <ThemedText
                      type="micro"
                      themeColor="text"
                      onPress={() => setBioExpanded(false)}
                      accessibilityRole="button"
                    >
                      {fr.social.seeLess}
                    </ThemedText>
                  </>
                ) : null}
              </ThemedText>
              {bioLong && !bioExpanded ? (
                <Pressable
                  onPress={() => setBioExpanded(true)}
                  hitSlop={6}
                  accessibilityRole="button"
                >
                  <ThemedText type="micro" themeColor="text">
                    {fr.social.seeMore}
                  </ThemedText>
                </Pressable>
              ) : null}
            </>
          )}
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
  const base = `cover-fade-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <Svg
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      preserveAspectRatio="none"
    >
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
      <Rect
        x="0"
        y="67%"
        width="100%"
        height="33%"
        fill={`url(#${base}-bottom)`}
      />
    </Svg>
  );
}

/** Rangée de boutons d'action sous les compteurs (suis, message, appeler…). */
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
      <Stat
        label={fr.social.followers}
        value={followers}
        onPress={onPressFollowers}
      />
      <Stat
        label={fr.social.following}
        value={following}
        onPress={onPressFollowing}
      />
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
      style={({ pressed }) => [styles.stat, pressed && { opacity: 0.7 }]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.stat}>{content}</View>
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
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor: primary ? theme.accent : theme.backgroundElement,
          opacity: pressed || loading ? 0.6 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={primary ? theme.onAccent : theme.text}
        />
      ) : (
        <ThemedText
          style={[
            styles.actionLabel,
            {
              color: primary
                ? theme.onAccent
                : danger
                  ? theme.danger
                  : theme.text,
            },
          ]}
        >
          {label}
        </ThemedText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: Spacing.two,
  },
  cover: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  // Pastille caméra sans fond, en haut à gauche de la couverture, alignée
  // sur la gouttière du contenu — la zone est estompée par le fondu haut.
  coverBadge: {
    position: "absolute",
    top: 0,
    left: Gutter,
    width: ProfileMetrics.coverBadgeSize,
    height: ProfileMetrics.coverBadgeSize,
    borderRadius: Radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.three,
  },
  avatarLift: {
    // L'avatar chevauche le bord bas de la couverture : `avatarOverlap`
    // pixels restent sur l'image. Le `+ Spacing.two` compense le gap de
    // `headerBlock` pour que le bord haut soit exactement à
    // `coverBottom - avatarOverlap`.
    marginTop: -(ProfileMetrics.avatarOverlap + Spacing.two),
  },
  // Bande de la hauteur exacte de l'avatar, remontée du même montant :
  // son contenu est centré sur la photo de profil, quel que soit sa
  // hauteur (compteurs comme bouton « Modifier »).
  avatarBand: {
    height: ProfileMetrics.avatarSize,
    justifyContent: "center",
    marginTop: -(ProfileMetrics.avatarOverlap + Spacing.two),
  },
  statsBand: { flex: 1, minWidth: 0 },
  // « Modifier » à la fin de la ligne pronom·ville·âge : simple texte,
  // plaqué au bord droit (`marginLeft: auto`).
  editInline: {
    marginLeft: "auto",
    justifyContent: "center",
    paddingVertical: Spacing.half,
  },
  editButtonText: { ...Type.caption, fontWeight: "700" },
  identity: {
    alignSelf: "stretch",
    alignItems: "flex-start",
    gap: Spacing.half,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: Spacing.half,
  },
  name: { ...Type.screenTitle, flexShrink: 1 },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: Spacing.two,
  },
  pronounsInline: { flexShrink: 1 },
  metaInline: { flexShrink: 1 },
  // Visages des amis en commun qui se chevauchent, cerclés du fond de page
  // pour détacher le collage — même traitement que la carte de suggestion.
  mutualRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: Spacing.half,
  },
  mutualFace: {
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  mutualFaceOverlap: { marginLeft: -Spacing.two },
  mutualLabel: { flexShrink: 1, marginLeft: Spacing.one },
  aboutRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    alignSelf: "stretch",
  },
  aboutGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    flexShrink: 1,
    minWidth: 0,
  },
  aboutText: { flexShrink: 1 },
  bio: { marginTop: Spacing.one },
  /** Bio de mesure invisible : hauteur nulle, aucune zone tactile. */
  bioMeasure: {
    height: 0,
    opacity: 0,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  action: {
    minHeight: Spacing.five + Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: { ...Type.caption },
  avatarOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Scrim,
  },
  stats: { flexDirection: "row", gap: Spacing.two },
  stat: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.half,
    minHeight: Spacing.five,
  },
  statValue: { ...Type.body, fontWeight: "700" },
});
