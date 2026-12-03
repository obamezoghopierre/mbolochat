import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import type { MediaCrop } from '@/lib/types';

import { mediaFrame } from './edit-crop';

interface MediaFrameProps {
  /** Cadrage enregistré ; `null` = média entier. */
  crop: MediaCrop | null | undefined;
  /** Rotation en degrés, appliquée avant le cadrage. */
  rotation: number | null | undefined;
  /** Dimensions natives du média, telles que l'API les renvoie. */
  naturalWidth: number | null | undefined;
  naturalHeight: number | null | undefined;
  /** Miroir horizontal, appliqué après la rotation. */
  mirrored?: boolean;
  /** Fenêtre visible (déjà au ratio du cadrage). */
  width: number;
  height: number;
  /** Style de la fenêtre : dimensions, arrondi, fond. */
  style?: StyleProp<ViewStyle>;
  /**
   * Style animé du média à l'intérieur de la fenêtre : l'éditeur y met le
   * déplacement et le zoom du geste. La rotation reste gérée ici, dans un
   * repère tourné, pour que le glissement reste en pixels d'écran.
   */
  mediaStyle?: StyleProp<AnimatedStyle<ViewStyle>>;
  accessibilityLabel?: string;
  children: ReactNode;
}

/**
 * Rendu d'un média composé (rotation puis cadrage), partagé par l'éditeur,
 * l'aperçu et toutes les surfaces du fil.
 *
 * La géométrie vient de `mediaFrame` : une seule fonction décide de la taille
 * et de la position du média, donc l'édition et la publication ne peuvent pas
 * diverger. Sans dimensions natives, on retombe sur le média entier.
 *
 * Les enfants doivent remplir la vue (`StyleSheet.absoluteFill`).
 */
export function MediaFrame({
  crop,
  rotation,
  naturalWidth,
  naturalHeight,
  mirrored = false,
  width,
  height,
  style,
  mediaStyle,
  accessibilityLabel,
  children,
}: MediaFrameProps) {
  const canCompose =
    width > 0 &&
    height > 0 &&
    naturalWidth !== null &&
    naturalWidth !== undefined &&
    naturalHeight !== null &&
    naturalHeight !== undefined &&
    naturalWidth > 0 &&
    naturalHeight > 0;

  if (!canCompose) {
    return (
      <View
        style={[styles.window, { width, height }, mirrored && styles.mirrored, style]}
        accessible={accessibilityLabel !== undefined}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </View>
    );
  }

  const frame = mediaFrame(
    crop,
    rotation ?? 0,
    naturalWidth,
    naturalHeight,
    width,
    height,
    mirrored,
  );
  // Le zoom de l'éditeur doit tourner autour du centre de la fenêtre, pas
  // autour du centre du média : sur un cadrage décentré, les deux diffèrent et
  // le sujet fuirait sous le doigt. L'origine est exprimée dans le repère de
  // la vue non tournée, qui est aussi celui du geste.
  const originX = width / 2 - frame.left;
  const originY = height / 2 - frame.top;

  return (
    <View
      style={[styles.window, { width, height }, mirrored && styles.mirrored, style]}
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}>
      <Animated.View
        style={[
          styles.media,
          {
            width: frame.width,
            height: frame.height,
            left: frame.left,
            top: frame.top,
            // React Native exige trois valeurs (x, y, z) : la profondeur reste à 0.
            transformOrigin: [originX, originY, 0],
          },
          mediaStyle,
        ]}>
        <View
          style={[
            StyleSheet.absoluteFill,
            frame.rotation !== 0 && {
              transform: [{ rotate: `${frame.rotation}deg` }],
            },
          ]}>
          {children}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  window: { overflow: 'hidden' },
  // Retourne la fenêtre autour de son propre centre : le média est retourné
  // « sur place », et `mediaFrame` a déjà décalé la boîte pour que la zone
  // montrée reste la même. Le dégradé et la fenêtre étant de même taille, le
  // découpage ne bouge pas.
  mirrored: { transform: [{ scaleX: -1 }] },
  media: { position: 'absolute' },
});
