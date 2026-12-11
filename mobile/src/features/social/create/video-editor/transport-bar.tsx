import { Pause, Play, Redo2, Sparkles, Undo2 } from 'lucide-react-native';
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

import { formatTimecode } from './montage-time';

interface TransportBarProps {
  playing: boolean;
  timeMs: number;
  totalMs: number;
  onTogglePlay: () => void;
  onEffect: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * Transport de l'éditeur : lecture, effet, timecode, annuler/rétablir.
 *
 * Le timecode est centré en absolu : sa place ne doit pas dépendre de la
 * largeur des boutons qui l'entourent, sinon il danse d'un état à l'autre.
 */
export function TransportBar({
  playing,
  timeMs,
  totalMs,
  onTogglePlay,
  onEffect,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: TransportBarProps) {
  return (
    <View style={styles.bar}>
      <View style={styles.side}>
        <Pressable
          onPress={onTogglePlay}
          accessibilityRole="button"
          accessibilityLabel={playing ? fr.social.editsPause : fr.social.editsPlay}
          accessibilityState={{ selected: playing }}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <Icon
            icon={playing ? Pause : Play}
            size={VideoEditorMetrics.transportIcon}
            color={FeedSurface.onMedia}
            fill={FeedSurface.onMedia}
          />
        </Pressable>
        <Pressable
          onPress={onEffect}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsEffect}
          style={({ pressed }) => [styles.button, styles.effect, pressed && styles.pressed]}>
          <Icon
            icon={Sparkles}
            size={VideoEditorMetrics.transportIcon}
            color={FeedSurface.onMedia}
          />
        </Pressable>
      </View>

      <View pointerEvents="none" style={styles.center}>
        <ThemedText type="smallBold" style={styles.time}>
          {formatTimecode(timeMs)}
          <ThemedText type="small" style={styles.total}>
            {` / ${formatTimecode(totalMs)}`}
          </ThemedText>
        </ThemedText>
      </View>

      <View style={styles.side}>
        <Pressable
          onPress={onUndo}
          disabled={!canUndo}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsUndo}
          accessibilityState={{ disabled: !canUndo }}
          style={({ pressed }) => [
            styles.button,
            styles.ghost,
            pressed && styles.pressed,
            !canUndo && styles.disabled,
          ]}>
          <Icon icon={Undo2} size={VideoEditorMetrics.transportIcon} color={FeedSurface.onMedia} />
        </Pressable>
        <Pressable
          onPress={onRedo}
          disabled={!canRedo}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsRedo}
          accessibilityState={{ disabled: !canRedo }}
          style={({ pressed }) => [
            styles.button,
            styles.ghost,
            pressed && styles.pressed,
            !canRedo && styles.disabled,
          ]}>
          <Icon icon={Redo2} size={VideoEditorMetrics.transportIcon} color={FeedSurface.onMedia} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: VideoEditorMetrics.transportHeight,
    paddingHorizontal: Spacing.three,
  },
  side: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  button: {
    width: VideoEditorMetrics.transportButton,
    height: VideoEditorMetrics.transportButton,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.glass,
  },
  effect: {
    borderWidth: VideoEditorMetrics.effectRing,
    borderColor: FeedSurface.accent,
    backgroundColor: 'transparent',
  },
  ghost: { backgroundColor: FeedSurface.glass },
  center: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  time: {
    color: FeedSurface.onMedia,
    fontVariant: ['tabular-nums'],
    minWidth: VideoEditorMetrics.timecodeMinWidth,
    textAlign: 'center',
  },
  total: { color: FeedSurface.onMediaFaint, fontVariant: ['tabular-nums'] },
  pressed: { opacity: PressOpacity },
  disabled: { opacity: 0.4 },
});
