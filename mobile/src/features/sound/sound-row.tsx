import { Image } from 'expo-image';
import { Heart, Music2, Pause, Play } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { FontWeight, Radii, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { resolveMediaUrl } from '@/lib/media-url';
import { toggleSoundPreview, useSoundPreview } from '@/lib/sound-preview';
import type { Sound } from '@/lib/types';

interface SoundDiscProps {
  sound: Sound;
  size?: number;
}

/** Pochette ronde d'une piste : photo si elle existe, note de musique sinon. */
export function SoundDisc({ sound, size = 44 }: SoundDiscProps) {
  const theme = useTheme();
  const cover = resolveMediaUrl(sound.coverUrl);
  return (
    <View
      style={[
        styles.disc,
        {
          width: size,
          height: size,
          borderRadius: Radii.full,
          backgroundColor: theme.backgroundSelected,
        },
      ]}>
      {cover ? (
        <Image
          source={{ uri: cover }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={120}
          accessibilityLabel={`Pochette de ${sound.title}`}
        />
      ) : (
        <Icon icon={Music2} size={size * 0.45} color={theme.textSecondary} />
      )}
    </View>
  );
}

interface SoundRowProps {
  sound: Sound;
  /** Ouvre la page de la piste (usages, auteur, favori). */
  onPress: () => void;
  onToggleFavorite?: () => void;
  /** Piste actuellement choisie, dans le compositeur. */
  selected?: boolean;
}

/**
 * Ligne d'une piste : la pochette lance un extrait de quinze secondes, le reste
 * de la ligne ouvre la piste. Deux gestes distincts, comme dans TikTok, où la
 * vignette sert à écouter et la ligne à ouvrir la page du son.
 */
export function SoundRow({ sound, onPress, onToggleFavorite, selected = false }: SoundRowProps) {
  const theme = useTheme();
  const preview = useSoundPreview(sound.id);
  const playing = preview.id === sound.id && preview.playing;

  return (
    <View style={[styles.row, selected && { backgroundColor: theme.accentSoft }]}>
      <Pressable
        onPress={() =>
          void toggleSoundPreview(sound.id, resolveMediaUrl(sound.audioUrl), sound.durationMs ?? 0)
        }
        disabled={!sound.audioUrl}
        accessibilityRole="button"
        accessibilityLabel={playing ? fr.sound.pause : fr.sound.play}
        accessibilityState={{ disabled: !sound.audioUrl }}
        style={({ pressed }) => [
          styles.previewButton,
          pressed && styles.pressed,
          !sound.audioUrl && styles.disabled,
        ]}>
        <SoundDisc sound={sound} />
        {sound.audioUrl ? (
          <View style={[styles.previewBadge, { backgroundColor: theme.background }]}>
            <Icon
              icon={playing ? Pause : Play}
              size={11}
              color={theme.text}
              fill={theme.text}
            />
          </View>
        ) : null}
      </Pressable>

      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={sound.title}
        accessibilityState={{ selected }}
        style={({ pressed }) => [styles.copy, pressed && styles.pressed]}>
        <ThemedText numberOfLines={1} style={styles.title}>
          {sound.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {sound.artist ?? fr.sound.originalSound(sound.title)} · {fr.sound.uses(sound.usageCount)}
        </ThemedText>
      </Pressable>

      {onToggleFavorite ? (
        <Pressable
          onPress={onToggleFavorite}
          accessibilityRole="button"
          accessibilityLabel={sound.favorite ? fr.sound.unfavorite : fr.sound.favorite}
          accessibilityState={{ selected: sound.favorite }}
          hitSlop={Spacing.two}
          style={({ pressed }) => [styles.favorite, pressed && styles.pressed]}>
          <Icon
            icon={Heart}
            size={20}
            color={sound.favorite ? theme.accent : theme.textSecondary}
            fill={sound.favorite ? theme.accent : 'transparent'}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Spacing.six,
    paddingRight: Spacing.three,
  },
  previewButton: { alignItems: 'center', justifyContent: 'center' },
  previewBadge: {
    position: 'absolute',
    right: -Spacing.half,
    bottom: -Spacing.half,
    width: Spacing.three,
    height: Spacing.three,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half, paddingVertical: Spacing.two },
  title: { ...Type.body, fontWeight: FontWeight.semibold },
  favorite: {
    width: Spacing.five,
    height: Spacing.five,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
});
