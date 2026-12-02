import { Image } from 'expo-image';
import { Heart, Music2, Play } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedMetrics,
  FontWeight,
  PressOpacity,
  Radii,
  SoundPageMetrics,
  Spacing,
  Type,
} from '@/constants/theme';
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
export function SoundDisc({ sound, size = SoundPageMetrics.rowCoverSize }: SoundDiscProps) {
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

/**
 * Indicateur de lecture posé sur la pochette : un bouton lecture quand la
 * piste est à l'arrêt, deux barres qui battent quand elle joue — le signe
 * universel d'un « audio en cours ».
 */
function PlayingBars() {
  const theme = useTheme();
  const bar = useMemo(() => new Animated.Value(0), []);
  useEffect(() => {
    const swing = (to: number, delay: number) =>
      Animated.timing(bar, {
        toValue: to,
        duration: SoundPageMetrics.rowBarDurationMs,
        delay,
        useNativeDriver: false,
      });
    // Les deux barres partagent une valeur, décalée dans le temps : la
    // seconde part après la première, sans jamais être en phase.
    const loop = Animated.loop(Animated.sequence([swing(1, 0), swing(0, 0)]));
    loop.start();
    return () => loop.stop();
  }, [bar]);
  return (
    <View style={styles.bars}>
      <Animated.View
        style={[
          styles.bar,
          {
            backgroundColor: theme.text,
            height: bar.interpolate({
              inputRange: [0, 1],
              outputRange: [Spacing.two, SoundPageMetrics.rowBarMaxHeight],
            }),
          },
        ]}
      />
      <Animated.View
        style={[
          styles.bar,
          {
            backgroundColor: theme.text,
            height: bar.interpolate({
              inputRange: [0, 1],
              outputRange: [SoundPageMetrics.rowBarMaxHeight, Spacing.two],
            }),
          },
        ]}
      />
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
 *
 * Le nombre de vidéos a sa propre ligne, avec une icône « lecture » : c'est le
 * chiffre qui fait choisir une piste, il doit se lire d'un coup d'œil.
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
        hitSlop={Spacing.two}
        style={({ pressed }) => [
          styles.previewButton,
          pressed && styles.pressed,
          !sound.audioUrl && styles.disabled,
        ]}>
        <SoundDisc sound={sound} />
        {sound.audioUrl ? (
          <View style={[styles.previewBadge, { backgroundColor: theme.background }]}>
            {playing ? (
              <PlayingBars />
            ) : (
              <Icon
                icon={Play}
                size={SoundPageMetrics.rowPlayIconSize}
                color={theme.text}
                fill={theme.text}
              />
            )}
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
          {sound.artist ?? fr.sound.originalSound(sound.title)}
        </ThemedText>
        <View style={styles.uses}>
          <Icon
            icon={Play}
            size={SoundPageMetrics.rowPlayIconSize}
            color={theme.textSecondary}
            fill={theme.textSecondary}
          />
          <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
            {fr.sound.uses(sound.usageCount)}
          </ThemedText>
        </View>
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
            size={SoundPageMetrics.rowHeartSize}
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
    gap: SoundPageMetrics.rowCoverGap,
    minHeight: FeedMetrics.touchTarget + Spacing.two,
    paddingRight: Spacing.three,
  },
  // La zone tactile déborde de la pochette : 48 px visés, pour un doigt.
  previewButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: SoundPageMetrics.rowPreviewTarget,
    minHeight: SoundPageMetrics.rowPreviewTarget,
  },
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
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: Spacing.micro,
    // Deux barres et l'interstice tiennent dans la pastille.
    height: SoundPageMetrics.rowBarMaxHeight,
  },
  bar: {
    width: SoundPageMetrics.rowBarWidth,
    borderRadius: Radii.full,
  },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half, paddingVertical: Spacing.two },
  title: { ...Type.body, fontWeight: FontWeight.semibold },
  uses: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    marginTop: Spacing.micro,
  },
  favorite: {
    width: FeedMetrics.touchTarget,
    height: FeedMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: PressOpacity },
  disabled: { opacity: 0.5 },
});
