import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { MediaSurface } from '@/constants/theme';
import { resolveMediaUrl } from '@/lib/media-url';
import type { MediaCrop } from '@/lib/types';

import { MediaFrame } from './media-frame';

interface CroppedImageProps {
  uri: string | null | undefined;
  /** Cadrage choisi dans l'éditeur ; `null` ou absent = média entier. */
  crop: MediaCrop | null | undefined;
  /** Rotation par quarts de tour, appliquée avant le cadrage. */
  rotation?: number | null;
  /** Miroir horizontal, appliqué après la rotation. */
  mirrored?: boolean | null;
  /** Dimensions natives de l'image, quand le client les connaît. */
  naturalWidth: number | null | undefined;
  naturalHeight: number | null | undefined;
  /** Zone visible : une fois remplie, le cadrage y est rejoué à l'identique. */
  width: number;
  height: number;
  transition?: number;
  accessibilityLabel?: string;
  /** Style de la zone visible (dimensions, arrondi) — pas celui de l'image. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Image rendue avec la composition enregistrée à la publication (rotation
 * puis cadrage).
 *
 * C'est le rendu de référence du fil **et** de l'aperçu : `MediaFrame` calcule
 * la position du média dans sa fenêtre, donc les deux surfaces ne peuvent pas
 * diverger. Sans cadrage (ou sans dimensions natives), on retombe sur le rendu
 * historique (`cover`, média entier).
 */
export function CroppedImage({
  uri,
  crop,
  rotation,
  mirrored,
  naturalWidth,
  naturalHeight,
  width,
  height,
  transition,
  accessibilityLabel,
  style,
}: CroppedImageProps) {
  const source = resolveMediaUrl(uri ?? null);
  if (!source) {
    return <View style={[styles.fill, { backgroundColor: MediaSurface.background }, style]} />;
  }
  const canCompose =
    naturalWidth !== null &&
    naturalWidth !== undefined &&
    naturalHeight !== null &&
    naturalHeight !== undefined &&
    naturalWidth > 0 &&
    naturalHeight > 0 &&
    width > 0 &&
    height > 0;
  if (!canCompose) {
    return (
      <View style={[styles.fill, { overflow: 'hidden' }, style]}>
        <Image
          source={{ uri: source }}
          style={[StyleSheet.absoluteFill, mirrored === true && styles.mirrored]}
          contentFit="cover"
          transition={transition}
          accessibilityLabel={accessibilityLabel}
        />
      </View>
    );
  }
  return (
    <MediaFrame
      crop={crop}
      rotation={rotation ?? 0}
      mirrored={mirrored === true}
      naturalWidth={naturalWidth}
      naturalHeight={naturalHeight}
      width={width}
      height={height}
      accessibilityLabel={accessibilityLabel}
      style={style}>
      <Image
        source={{ uri: source }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={transition}
      />
    </MediaFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  mirrored: { transform: [{ scaleX: -1 }] },
});
