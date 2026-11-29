import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { SkeletonBlock } from '@/components/skeleton';
import { Radii, SkeletonMetrics, SkeletonSurface, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';

/**
 * Activité en attente : les lignes de la liste (avatar, auteur et action,
 * horodatage) à la place du contenu, comme le squelette du fil.
 *
 * Une page d'activité préchargée par le fil couvre la quasi-totalité des cas :
 * ce squelette ne sert qu'au tout premier lancement d'un compte.
 */
export function NotificationsSkeleton() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const rowWidth = Math.max(0, width - Spacing.three * 2);
  const textWidth = rowWidth - SkeletonMetrics.rowAvatar - Spacing.threeHalf;
  const [mainLine, metaLine] = SkeletonMetrics.identityLineWidths;
  const at = (step: number) => step * SkeletonSurface.staggerMs;

  return (
    <View
      style={styles.fill}
      accessible
      accessibilityLabel={fr.social.feedLoading}
      pointerEvents="none">
      {Array.from({ length: SkeletonMetrics.rows }, (_, row) => (
        <View key={row} style={styles.row}>
          <SkeletonBlock
            width={SkeletonMetrics.rowAvatar}
            height={SkeletonMetrics.rowAvatar}
            radius={Radii.full}
            color={theme.backgroundSelected}
            delay={at(row)}
          />
          <View style={styles.body}>
            <SkeletonBlock
              width={Math.round(textWidth * mainLine)}
              height={SkeletonMetrics.lineHeight}
              color={theme.backgroundSelected}
              delay={at(row + 1)}
            />
            <SkeletonBlock
              width={Math.round(textWidth * metaLine)}
              height={SkeletonMetrics.lineHeight}
              color={theme.backgroundSelected}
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
