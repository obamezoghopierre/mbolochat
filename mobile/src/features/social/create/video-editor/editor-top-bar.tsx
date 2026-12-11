import { ArrowRight, ChevronDown, Clapperboard } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedSurface,
  PressOpacity,
  Radii,
  Spacing,
  VideoEditorMetrics,
} from '@/constants/theme';
import { fr } from '@/i18n/fr';

interface EditorTopBarProps {
  /** Nom du montage, affiché dans la pastille comme le fait Instagram. */
  name: string;
  insetTop: number;
  /** Mode démonstration : le bouton « Suivant » ne publie rien. */
  demo: boolean;
  onClose: () => void;
  onNext: () => void;
}

/**
 * Barre haute de l'éditeur vidéo : réduire à gauche, nom du montage au centre,
 * « Suivant » à droite. La pastille reprend la forme d'Instagram (icône + nom),
 * avec un liseré bleu sur l'icône plutôt qu'un dégradé : l'app n'embarque pas
 * de dégradé natif et le bleu d'accent est déjà celui de tous les boutons.
 */
export function EditorTopBar({ name, insetTop, demo, onClose, onNext }: EditorTopBarProps) {
  return (
    <View style={[styles.bar, { paddingTop: insetTop + Spacing.one }]}>
      <Pressable
        onPress={onClose}
        hitSlop={Spacing.one}
        accessibilityRole="button"
        accessibilityLabel={fr.social.editsClose}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
        <Icon icon={ChevronDown} size={VideoEditorMetrics.topIcon} color={FeedSurface.onMedia} />
      </Pressable>

      <View style={styles.pill}>
        <Icon
          icon={Clapperboard}
          size={VideoEditorMetrics.titleIcon}
          color={FeedSurface.accent}
        />
        <ThemedText type="smallBold" numberOfLines={1} style={styles.title}>
          {name}
        </ThemedText>
        {demo ? (
          <View style={styles.demoBadge}>
            <ThemedText type="micro" style={styles.demoText}>
              {fr.social.editsDemo}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <Pressable
        onPress={onNext}
        hitSlop={Spacing.one}
        accessibilityRole="button"
        accessibilityLabel={fr.social.editsNext}
        style={({ pressed }) => [styles.next, pressed && styles.pressed]}>
        <Icon icon={ArrowRight} size={VideoEditorMetrics.topIcon} color={FeedSurface.background} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    minHeight: VideoEditorMetrics.topBarHeight,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.one,
  },
  round: {
    width: VideoEditorMetrics.topButton,
    height: VideoEditorMetrics.topButton,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.glass,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    flexShrink: 1,
    height: VideoEditorMetrics.titlePillHeight,
    paddingHorizontal: Spacing.three,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.glass,
  },
  title: {
    color: FeedSurface.onMedia,
    flexShrink: 1,
    maxWidth: VideoEditorMetrics.titlePillMaxWidth,
  },
  demoBadge: {
    paddingHorizontal: Spacing.one,
    paddingVertical: Spacing.micro,
    borderRadius: Radii.xs,
    backgroundColor: FeedSurface.videoEditorNew,
  },
  demoText: { color: FeedSurface.onMedia, fontWeight: '700' },
  next: {
    width: VideoEditorMetrics.nextButton,
    height: VideoEditorMetrics.nextButton,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.accent,
  },
  pressed: { opacity: PressOpacity },
});
