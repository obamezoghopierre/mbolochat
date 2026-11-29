import { StyleSheet, View } from 'react-native';

import { SkeletonBox } from '@/components/skeleton';
import {
  FeedMetrics,
  FeedSurface,
  Gutter,
  Radii,
  Spacing,
} from '@/constants/theme';
import { fr } from '@/i18n/fr';

/**
 * Squelettes de chargement du fil et des Reels, sur le modèle des
 * placeholders d'Instagram et Facebook : la forme du contenu final est
 * reproduite (en-tête, média, légende, rail d'actions) pour que l'attente
 * paraisse courte et que rien ne saute à l'arrivée des publications.
 *
 * Le balayage est porté par `SkeletonBox` ; ici on ne fait qu'assembler les
 * blocs aux mesures réelles (`FeedMetrics`). Accessibilité : le squelette est
 * annoncé comme un chargement et ses blocs sont masqués aux lecteurs
 * d'écran.
 */

/** Teintes du squelette : surface sombre fixe du fil, indépendante du thème. */
const skeletonColors = {
  baseColor: FeedSurface.skeleton,
  shimmerColor: FeedSurface.skeletonShimmer,
} as const;

/** Enveloppe accessible : annonce « Chargement… », cache les blocs internes. */
function SkeletonFrame({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={styles.frame}
      accessible
      accessibilityLabel={label}
      accessibilityRole="progressbar">
      <View
        style={styles.frame}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {children}
      </View>
    </View>
  );
}

/**
 * Publication du fil en chargement : en-tête (avatar, nom, date, « Suivre »),
 * média pleine largeur, légende et rail d'actions à droite.
 */
export function FeedPostSkeleton({
  label = fr.social.feedLoading,
}: {
  label?: string;
}) {
  return (
    <SkeletonFrame label={label}>
      {/* En-tête : avatar + nom/date + pastille « Suivre ». */}
      <View style={styles.header}>
        <SkeletonBox
          width={FeedMetrics.avatar}
          height={FeedMetrics.avatar}
          radius={Radii.full}
          {...skeletonColors}
        />
        <View style={styles.headerText}>
          <SkeletonBox width="38%" height={Spacing.three} radius={Radii.xs} delay={90} {...skeletonColors} />
          <SkeletonBox width="24%" height={Spacing.two} radius={Radii.xs} delay={140} {...skeletonColors} />
        </View>
        <SkeletonBox
          width={Spacing.six}
          height={Spacing.four}
          radius={Radii.full}
          delay={190}
          {...skeletonColors}
        />
      </View>

      {/* Média : occupe l'espace restant, rail d'actions superposé à droite. */}
      <View style={styles.mediaZone}>
        <SkeletonBox
          style={StyleSheet.absoluteFill}
          radius={0}
          {...skeletonColors}
        />
        <View style={styles.rail}>
          {[0, 1, 2].map((index) => (
            <SkeletonBox
              key={index}
              width={FeedMetrics.actionIcon}
              height={FeedMetrics.actionIcon}
              radius={Radii.full}
              delay={240 + index * 60}
              {...skeletonColors}
            />
          ))}
        </View>
      </View>

      {/* Pied complet d'une publication : barre d'actions horizontale,
          mentions J'aime, légende, aperçu des commentaires et date — la
          structure exacte d'une carte de fil Facebook/Instagram. */}
      <View style={styles.footer}>
        <View style={styles.actionRow}>
          {[0, 1, 2].map((index) => (
            <SkeletonBox
              key={index}
              width={FeedMetrics.actionIcon}
              height={FeedMetrics.actionIcon}
              radius={Radii.sm}
              delay={280 + index * 50}
              {...skeletonColors}
            />
          ))}
          <View style={styles.actionSpacer} />
          <SkeletonBox
            width={FeedMetrics.actionIcon}
            height={FeedMetrics.actionIcon}
            radius={Radii.sm}
            delay={430}
            {...skeletonColors}
          />
        </View>
        <SkeletonBox width="30%" height={Spacing.three} radius={Radii.xs} delay={460} {...skeletonColors} />
        <SkeletonBox width="92%" height={Spacing.three} radius={Radii.xs} delay={500} {...skeletonColors} />
        <SkeletonBox width="58%" height={Spacing.three} radius={Radii.xs} delay={540} {...skeletonColors} />
        <SkeletonBox width="44%" height={Spacing.two} radius={Radii.xs} delay={580} {...skeletonColors} />
        <SkeletonBox width="22%" height={Spacing.two} radius={Radii.xs} delay={620} {...skeletonColors} />
      </View>
    </SkeletonFrame>
  );
}

/**
 * Vidéo du fil Reels en chargement : plein écran, rail d'actions à droite,
 * bloc auteur + légende en bas à gauche, fine barre de progression.
 */
export function ReelsPostSkeleton({
  label = fr.social.feedLoading,
}: {
  label?: string;
}) {
  return (
    <SkeletonFrame label={label}>
      <SkeletonBox
        style={StyleSheet.absoluteFill}
        radius={0}
        {...skeletonColors}
      />

      {/* Rail d'actions : comme sur une vidéo réelle. */}
      <View style={styles.reelsRail}>
        {[0, 1, 2, 3].map((index) => (
          <SkeletonBox
            key={index}
            width={FeedMetrics.actionIcon}
            height={FeedMetrics.actionIcon}
            radius={Radii.full}
            delay={120 + index * 60}
            {...skeletonColors}
          />
        ))}
      </View>

      {/* Auteur + légende + pastille son, en bas à gauche. */}
      <View style={styles.reelsInfo}>
        <View style={styles.reelsAuthor}>
          <SkeletonBox
            width={FeedMetrics.authorAvatar}
            height={FeedMetrics.authorAvatar}
            radius={Radii.full}
            delay={200}
            {...skeletonColors}
          />
          <SkeletonBox
            width={Spacing.six}
            height={Spacing.three}
            radius={Radii.full}
            delay={250}
            {...skeletonColors}
          />
        </View>
        <SkeletonBox width="72%" height={Spacing.three} radius={Radii.xs} delay={300} {...skeletonColors} />
        <SkeletonBox width="48%" height={Spacing.three} radius={Radii.xs} delay={350} {...skeletonColors} />
        <SkeletonBox
          width={Spacing.six}
          height={Spacing.four}
          radius={Radii.full}
          delay={400}
          {...skeletonColors}
        />
      </View>

      {/* Ligne de progression, collée au bord bas. */}
      <SkeletonBox
        style={styles.progress}
        height={FeedMetrics.progressHeight}
        radius={0}
        delay={450}
        {...skeletonColors}
      />
    </SkeletonFrame>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    // Les conteneurs d'état vide centrent leurs enfants (`emptyFill`) : sans
    // ce stretch, le squelette se réduirait à sa largeur de contenu au lieu
    // d'occuper tout l'écran comme la publication qu'il annonce.
    alignSelf: 'stretch',
    backgroundColor: FeedSurface.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Gutter,
    paddingTop: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: Spacing.one,
  },
  mediaZone: {
    flex: 1,
  },
  rail: {
    position: 'absolute',
    right: Spacing.two,
    bottom: Spacing.four,
    gap: FeedMetrics.actionGap,
    alignItems: 'center',
  },
  footer: {
    gap: Spacing.one,
    paddingHorizontal: Gutter,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: FeedMetrics.actionGap,
    paddingBottom: Spacing.one,
  },
  actionSpacer: {
    flex: 1,
  },
  reelsRail: {
    position: 'absolute',
    right: Gutter,
    bottom: Spacing.six,
    gap: FeedMetrics.actionGap,
    alignItems: 'center',
  },
  reelsInfo: {
    position: 'absolute',
    left: Gutter,
    right: FeedMetrics.railWidth + Gutter,
    bottom: Spacing.five,
    gap: Spacing.two,
  },
  reelsAuthor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  progress: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});
