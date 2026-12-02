import { Image } from 'expo-image';
import { Music2 } from 'lucide-react-native';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedMetrics,
  FeedSurface,
  PressOpacity,
  SoundPageMetrics,
  Spacing,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { resolveMediaUrl } from '@/lib/media-url';

export interface SoundVideoGridItem {
  id: string;
  thumbnailUrl: string | null;
  /** Nom de l'auteur, lu par le lecteur d'écran. */
  authorName: string;
}

interface SoundVideoGridProps {
  items: SoundVideoGridItem[];
  /** Une page suivante est en cours de chargement. */
  loadingMore: boolean;
  onOpen: (id: string) => void;
  onEndReached: () => void;
  /** Espacement libre sous la grille (barre d'onglets, zone système). */
  bottomInset: number;
}

/**
 * Grille des vidéos qui utilisent une piste, comme la page « son » de TikTok :
 * trois colonnes de vignettes qui se touchent, sans légende ni avatar. Le
 * lecteur reconnaît une vidéo à son image, pas à son texte.
 *
 * `FlatList` en colonnes : seules les rangées visibles sont montées.
 */
export function SoundVideoGrid({
  items,
  loadingMore,
  onOpen,
  onEndReached,
  bottomInset,
}: SoundVideoGridProps) {
  const theme = useTheme();
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      numColumns={SoundPageMetrics.gridColumns}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      columnWrapperStyle={styles.row}
      renderItem={({ item }) => {
        const uri = resolveMediaUrl(item.thumbnailUrl);
        return (
          <Pressable
            onPress={() => onOpen(item.id)}
            accessibilityRole="button"
            accessibilityLabel={fr.sound.videoBy(item.authorName)}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
            {uri ? (
              <Image
                source={{ uri }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={120}
              />
            ) : (
              <View
                style={[StyleSheet.absoluteFill, { backgroundColor: FeedSurface.thumbPending }]}>
                <Icon
                  icon={Music2}
                  size={FeedMetrics.actionIcon}
                  color={FeedSurface.onMediaFaint}
                />
              </View>
            )}
          </Pressable>
        );
      }}
      ListEmptyComponent={
        <View style={styles.state}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.stateText}>
            {fr.sound.emptyVideos}
          </ThemedText>
        </View>
      }
      ListFooterComponent={
        <View style={styles.footer}>
          {loadingMore ? <ActivityIndicator color={theme.accent} /> : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  row: {
    gap: SoundPageMetrics.tileGutter,
  },
  tile: {
    flex: 1,
    aspectRatio: 1 / SoundPageMetrics.tileAspect,
    marginVertical: SoundPageMetrics.tileGutter / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  stateText: { textAlign: 'center' },
  footer: { paddingVertical: Spacing.three },
  pressed: { opacity: PressOpacity },
});
