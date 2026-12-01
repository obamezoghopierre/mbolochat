import type { LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Motion, PopoverMetrics, PressOpacity, Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Position d'un bouton en coordonnées écran, telle que `measureInWindow`. */
export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PopoverItem {
  key: string;
  label: string;
  icon?: LucideIcon;
  /** Action destructive (bloquer, supprimer) : libellé en rouge. */
  destructive?: boolean;
  onPress: () => void;
}

/**
 * Menu contextuel ancré à un bouton.
 *
 * Contrairement à `ActionSheet`, il ne monte pas depuis le bas de l'écran : il
 * s'ouvre **à côté** du bouton qui l'a déclenché, sous lui, aligné sur son bord
 * droit. C'est le comportement des « ⋯ » d'Instagram — on garde le lien visuel
 * entre le bouton et ses options, et le reste de l'écran n'est pas recouvert.
 *
 * Rien à l'écran n'est assombri : un fond transparent capte simplement le tap
 * qui referme le menu.
 */
export function PopoverMenu({
  anchor,
  items,
  onClose,
}: {
  /** `null` = menu fermé. */
  anchor: AnchorRect | null;
  items: PopoverItem[];
  onClose: () => void;
}) {
  const theme = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  const visible = anchor !== null;

  useEffect(() => {
    if (!visible) {
      progress.value = 0;
      return;
    }
    progress.value = reduceMotion
      ? 1
      : withTiming(1, { duration: Motion.fast });
  }, [progress, reduceMotion, visible]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    // Léger recul vertical : le menu semble sortir du bouton.
    transform: [{ translateY: (1 - progress.value) * -Spacing.one }],
  }));

  if (!anchor) {
    return null;
  }

  // Aligné sur le bord droit du bouton, sous lui ; jamais hors de l'écran.
  const right = Math.min(
    Math.max(windowWidth - (anchor.x + anchor.width), PopoverMetrics.screenInset),
    windowWidth - PopoverMetrics.screenInset,
  );
  const top = anchor.y + anchor.height + PopoverMetrics.offset;
  // Si le menu dépassait en bas, il s'ouvrirait au-dessus du bouton.
  const estimatedHeight = items.length * PopoverMetrics.itemHeight + Spacing.two;
  const cardTop =
    top + estimatedHeight > windowHeight - PopoverMetrics.screenInset
      ? Math.max(anchor.y - estimatedHeight - PopoverMetrics.offset, PopoverMetrics.screenInset)
      : top;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Fermer le menu">
        <Animated.View
          accessibilityRole="menu"
          style={[
            styles.card,
            cardStyle,
            {
              top: cardTop,
              right: 0,
              position: 'absolute',
              marginRight: right,
              backgroundColor: theme.backgroundElevated,
              borderColor: theme.border,
              minWidth: PopoverMetrics.minWidth,
            },
          ]}>
          {items.map((item, index) => (
            <Pressable
              key={item.key}
              onPress={() => {
                onClose();
                // Un temps avant l'action : le menu se referme d'abord, sinon
                // l'ouverture d'une feuille depuis un menu encore ouvert claque.
                requestAnimationFrame(item.onPress);
              }}
              accessibilityRole="menuitem"
              style={({ pressed }) => [
                styles.item,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                pressed && { opacity: PressOpacity },
              ]}>
              <View style={styles.itemRow}>
                {item.icon ? (
                  <Icon
                    icon={item.icon}
                    size={PopoverMetrics.iconSize}
                    color={item.destructive ? theme.danger : theme.text}
                  />
                ) : null}
                <ThemedText
                  type="small"
                  numberOfLines={1}
                  style={{
                    color: item.destructive ? theme.danger : theme.text,
                  }}>
                  {item.label}
                </ThemedText>
              </View>
            </Pressable>
          ))}
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radii.md,
    paddingVertical: Spacing.half,
    overflow: 'hidden',
    elevation: 8,
  },
  item: {
    height: PopoverMetrics.itemHeight,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.threeHalf,
  },
});
