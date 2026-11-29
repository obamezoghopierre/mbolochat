import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { SkeletonBlock } from '@/components/skeleton';
import {
  FeedMetrics,
  FeedSurface,
  Radii,
  SkeletonMetrics,
  SkeletonSurface,
  Spacing,
} from '@/constants/theme';
import { fr } from '@/i18n/fr';
import { useTextPostTones } from './pager/feed-tokens';

/** Pastilles du pied d'une carte fantôme (J'aime, commentaire, partage). */
const FOOTER_ACTIONS = 3;

/** Crans de cascade d'une carte : la suivante reprend là où celle-ci s'arrête. */
const CARD_STEPS = FOOTER_ACTIONS + 3;

/** Décalage du balayage d'un bloc sur le suivant : la vague descend la carte. */
function stagger(step: number): number {
  return step * SkeletonSurface.staggerMs;
}

/**
 * Fil en attente : deux cartes au format d'une publication Instagram (identité
 * de l'auteur, média 4:5, barre d'actions), posées sous la barre d'onglets.
 *
 * C'est le premier écran utile au démarrage à froid, et il occupe exactement la
 * place que prendront les vraies cartes : rien ne saute quand le réseau
 * répond. Le balayage tourne sur le thread UI, donc l'attente ne coûte aucun
 * rendu React.
 */
export function FeedSkeleton({ top, bottom }: { top: number; bottom: number }) {
  const tones = useTextPostTones();
  const { width } = useWindowDimensions();
  const cardWidth = Math.max(0, width - Spacing.three * 2);
  const mediaHeight = Math.round(cardWidth * SkeletonMetrics.feedMediaRatio);
  const [nameLine, metaLine] = SkeletonMetrics.identityLineWidths;

  return (
    <View
      style={[
        styles.fill,
        { backgroundColor: tones.surface, paddingTop: top, paddingBottom: bottom },
      ]}
      accessible
      accessibilityLabel={fr.social.feedLoading}
      pointerEvents="none">
      {Array.from({ length: SkeletonMetrics.feedCards }, (_, card) => {
        const offset = card * CARD_STEPS;
        return (
          <View key={card} style={styles.card}>
            <View style={styles.header}>
              <SkeletonBlock
                width={SkeletonMetrics.feedAvatar}
                height={SkeletonMetrics.feedAvatar}
                radius={Radii.full}
                color={tones.badge}
                delay={stagger(offset)}
              />
              <View style={styles.identity}>
                <SkeletonBlock
                  width={Math.round(cardWidth * nameLine)}
                  height={SkeletonMetrics.lineHeight}
                  color={tones.badge}
                  delay={stagger(offset + 1)}
                />
                <SkeletonBlock
                  width={Math.round(cardWidth * metaLine)}
                  height={SkeletonMetrics.lineHeight}
                  color={tones.badge}
                  delay={stagger(offset + 2)}
                />
              </View>
            </View>

            <SkeletonBlock
              width={cardWidth}
              height={mediaHeight}
              color={tones.badge}
              delay={stagger(offset + 3)}
            />

            <View style={styles.footer}>
              <View style={styles.actions}>
                {Array.from({ length: FOOTER_ACTIONS }, (_, action) => (
                  <SkeletonBlock
                    key={action}
                    width={SkeletonMetrics.feedAction}
                    height={SkeletonMetrics.feedAction}
                    radius={Radii.full}
                    color={tones.badge}
                    delay={stagger(offset + 4)}
                  />
                ))}
              </View>
              <SkeletonBlock
                width={Math.round(cardWidth * nameLine)}
                height={SkeletonMetrics.lineHeight}
                color={tones.badge}
                delay={stagger(offset + 5)}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * Page plein écran en attente (Reels) : la surface du média et les repères du
 * rail, sur le fond noir du fil. Elle couvre l'écran comme la vidéo à venir.
 *
 * Les Reels restent sombres dans les deux thèmes : les teintes viennent de
 * `FeedSurface`, jamais de la carte claire du fil.
 */
export function ReelsSkeleton() {
  const { width, height } = useWindowDimensions();
  const [nameLine, metaLine] = SkeletonMetrics.identityLineWidths;

  return (
    <View
      style={styles.reels}
      accessible
      accessibilityLabel={fr.social.feedLoading}
      pointerEvents="none">
      <SkeletonBlock width={width} height={height} radius={0} color={FeedSurface.glass} />

      {/* Repères de la surcouche : identité en bas à gauche, rail à droite. */}
      <View style={styles.reelsInfo}>
        <SkeletonBlock
          width={Math.round(width * nameLine)}
          height={SkeletonMetrics.lineHeight}
          color={FeedSurface.glass}
          delay={stagger(1)}
        />
        <SkeletonBlock
          width={Math.round(width * metaLine)}
          height={SkeletonMetrics.lineHeight}
          color={FeedSurface.glass}
          delay={stagger(2)}
        />
      </View>
      <View style={styles.reelsRail}>
        {Array.from({ length: FOOTER_ACTIONS + 1 }, (_, action) => (
          <SkeletonBlock
            key={action}
            width={FeedMetrics.actionIcon}
            height={FeedMetrics.actionIcon}
            radius={Radii.full}
            color={FeedSurface.glass}
            delay={stagger(action + 3)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    overflow: 'hidden',
    gap: Spacing.four,
  },
  card: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  identity: {
    gap: Spacing.one,
  },
  footer: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.threeHalf,
  },
  // La page en attente des Reels couvre son conteneur, comme la vidéo à venir.
  reels: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: FeedSurface.background,
  },
  // Repères posés sur la surface en attente : même ancrage que les blocs du
  // fil plein écran, pour que rien ne bouge à l'arrivée de la vidéo.
  reelsInfo: {
    position: 'absolute',
    left: Spacing.three,
    bottom: Spacing.six,
    gap: Spacing.two,
  },
  reelsRail: {
    position: 'absolute',
    right: Spacing.two,
    bottom: Spacing.six,
    alignItems: 'center',
    gap: Spacing.threeHalf,
  },
});
