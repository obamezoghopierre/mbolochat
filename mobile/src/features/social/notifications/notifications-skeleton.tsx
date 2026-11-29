import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { SkeletonBox } from '@/components/skeleton';
import { Radii, SkeletonMetrics, Spacing } from '@/constants/theme';
import { fr } from '@/i18n/fr';

/**
 * Activité en attente : les lignes de la liste (avatar, auteur et action,
 * horodatage) à la place du contenu, comme le squelette du fil.
 *
 * Une page d'activité préchargée par le fil couvre la quasi-totalité des cas :
 * ce squelette ne sert qu'au tout premier lancement d'un compte.
 */
export function NotificationsSkeleton() {
  const { width } = useWindowDimensions();
  const rowWidth = Math.max(0, width - Spacing.three * 2);
  const textWidth = rowWidth - SkeletonMetrics.rowAvatar - Spacing.threeHalf;
  const [mainLine, metaLine] = SkeletonMetrics.identityLineWidths;
  // Le balayage part en cascade : chaque bloc est décalé d'un cran.
  const at = (step: number) => step * SkeletonMetrics.staggerMs;

  return (
    <View
      style={styles.fill}
      accessible
      accessibilityLabel={fr.social.feedLoading}
      accessibilityRole="progressbar"
      pointerEvents="none">
      {Array.from({ length: SkeletonMetrics.rows }, (_, row) => (
        <View key={row} style={styles.row}>
          <SkeletonBox
            width={SkeletonMetrics.rowAvatar}
            height={SkeletonMetrics.rowAvatar}
            radius={Radii.full}
            delay={at(row)}
          />
          <View style={styles.body}>
            <SkeletonBox
              width={Math.round(textWidth * mainLine)}
              height={SkeletonMetrics.lineHeight}
              radius={Radii.xs}
              delay={at(row + 1)}
            />
            <SkeletonBox
              width={Math.round(textWidth * metaLine)}
              height={SkeletonMetrics.lineHeight}
              radius={Radii.xs}
              delay={at(row + 2)}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    gap: Spacing.one,
  },
  // Même rythme vertical qu'une vraie ligne : rien ne saute à l'arrivée.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.threeHalf,
    paddingVertical: Spacing.threeHalf,
  },
  body: {
    flex: 1,
    gap: Spacing.two,
  },
});
