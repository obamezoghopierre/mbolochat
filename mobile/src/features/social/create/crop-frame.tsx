import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { FeedSurface, MediaSurface } from '@/constants/theme';
import { MediaAdjustmentsOverlay } from '@/features/media/media-adjustments-overlay';
import { MediaFilterOverlay } from '@/features/media/media-filter';
import type { PickedAttachment } from '@/features/media/pickMedia';
import type { MediaAdjustments, MediaCrop } from '@/lib/types';

import {
  clampCrop,
  clampFeedAspect,
  cropWindowSize,
  mediaAspect,
  translateCrop,
  zoomCrop,
} from './edit-crop';
import { MediaFrame } from './media-frame';

interface CropFrameProps {
  asset: PickedAttachment;
  /** Cadrage courant en fractions ; `null` = média entier. */
  crop: MediaCrop | null;
  /** Rotation par quarts de tour déjà appliquée au média. */
  rotation: number;
  /** Miroir horizontal, appliqué après la rotation. */
  mirrored?: boolean;
  /** Filtre visuel rendu par-dessus, comme dans le fil. */
  filterKey: string | null;
  /** Intensité du filtre (0–100). */
  filterIntensity?: number;
  /** Réglages photo, rendus par calques au-dessus du média. */
  adjustments?: Partial<MediaAdjustments> | null;
  /** Dimensions de la zone disponible : la fenêtre s'y inscrit. */
  areaWidth: number;
  areaHeight: number;
  /** Un geste de recadrage vient de se terminer. */
  onCropChange: (crop: MediaCrop) => void;
  /** Le média a livré ses dimensions natives (vidéo, image lente). */
  onNaturalSize?: (width: number, height: number) => void;
  /**
   * Gestes de recadrage actifs. L'éditeur les coupe pendant l'outil Texte : le
   * doigt sert alors à la barre de taille, pas à déplacer le cadrage.
   */
  interactive?: boolean;
}

/**
 * Fenêtre de recadrage de l'éditeur, façon Instagram : le média est montré
 * plein cadre, le doigt le déplace, le pincement zoome, et une grille des
 * tiers s'affiche pendant le geste.
 *
 * Les gestes travaillent sur une valeur locale (Reanimated) pour rester à
 * 60 fps ; le cadrage n'est remonté à React qu'au relâchement, en une fois.
 * C'est ce qui évite un rendu par image de geste.
 *
 * Le rendu passe par `MediaFrame`, le même que le fil et l'aperçu : rotation
 * et cadrage ne peuvent donc pas différer de ce qui sera publié.
 */
export function CropFrame({
  asset,
  crop,
  rotation,
  mirrored = false,
  filterKey,
  filterIntensity = 100,
  adjustments,
  areaWidth,
  areaHeight,
  onCropChange,
  onNaturalSize,
  interactive = true,
}: CropFrameProps) {
  // Dimensions natives : celles de l'asset, affinées par la vidéo une fois
  // chargée (le client peut se tromper sur un fichier exotique). Toujours
  // **avant** rotation : `MediaFrame` applique la rotation lui-même.
  const [natural, setNatural] = useState({
    width: asset.width ?? 0,
    height: asset.height ?? 0,
  });
  const [gestureActive, setGestureActive] = useState(false);

  const activeCrop = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const rawAspect = mediaAspect(activeCrop, rotation, natural.width, natural.height);
  const aspect = rawAspect === null ? 1 : clampFeedAspect(rawAspect);
  const window = cropWindowSize(aspect, areaWidth, areaHeight);

  // Cadrage de travail, partagé avec le thread UI pendant le geste.
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const scale = useSharedValue(1);
  const startCrop = useSharedValue(activeCrop);

  // Le cadrage validé remet les valeurs de geste à zéro : c'est lui qui fait
  // foi, les deltas ne sont que le geste en cours.
  // Pas d'effet de synchronisation : chaque geste repart du cadrage validé
  // dans son propre `onBegin`. Écrire une valeur partagée depuis un effet
  // peuplerait le thread UI à chaque rendu de React, sans rien apporter.

  const commit = useCallback(
    (next: MediaCrop) => {
      onCropChange(clampCrop(next));
      setGestureActive(false);
    },
    [onCropChange],
  );

  // Déplacement : le doigt pousse le média, le cadrage recule.
  const pan = Gesture.Pan()
    .enabled(interactive)
    .onBegin(() => {
      startCrop.value = activeCrop;
      dx.value = 0;
      dy.value = 0;
      runOnJS(setGestureActive)(true);
    })
    .onUpdate((event) => {
      dx.value = event.translationX;
      dy.value = event.translationY;
    })
    .onEnd(() => {
      const next = translateCrop(
        startCrop.value,
        dx.value,
        dy.value,
        natural.width,
        natural.height,
        window.width,
        window.height,
      );
      runOnJS(commit)(next);
    });

  // Pincement : zoom autour du centre de la fenêtre. Le zoom est appliqué au
  // moment du relâchement, un facteur à la fois, pour rester exact.
  const pinch = Gesture.Pinch()
    .enabled(interactive)
    .onBegin(() => {
      startCrop.value = activeCrop;
      scale.value = 1;
      runOnJS(setGestureActive)(true);
    })
    .onUpdate((event) => {
      scale.value = event.scale;
    })
    .onEnd(() => {
      const next = zoomCrop(startCrop.value, scale.value, 0.5, 0.5);
      runOnJS(commit)(next);
    });

  const gesture = Gesture.Simultaneous(pan, pinch);

  // Pendant le geste, le média suit le doigt sans attendre React. L'échelle
  // tourne autour du centre de la fenêtre (voir `MediaFrame`).
  const mediaStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dx.value },
      { translateY: dy.value },
      { scale: scale.value },
    ],
  }));

  const gridStyle = useAnimatedStyle(() => ({
    opacity: gestureActive ? 1 : 0,
  }));

  const measure = useCallback(
    (source: { width: number; height: number }) => {
      if (source.width > 0 && source.height > 0) {
        setNatural(source);
        onNaturalSize?.(source.width, source.height);
      }
    },
    [onNaturalSize],
  );

  if (window.width <= 0 || window.height <= 0) {
    return <View style={styles.fill} />;
  }

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.window, { width: window.width, height: window.height }]}>
        <MediaFrame
          crop={activeCrop}
          rotation={rotation}
          mirrored={mirrored}
          naturalWidth={natural.width}
          naturalHeight={natural.height}
          width={window.width}
          height={window.height}
          mediaStyle={mediaStyle}>
          {asset.kind === 'video' ? (
            <CropVideo uri={asset.uri} onLoaded={measure} />
          ) : (
            <Image
              source={{ uri: asset.uri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              onLoad={(event) => measure(event.source)}
              accessibilityLabel={asset.name}
            />
          )}
        </MediaFrame>

        {/* Grade par-dessus le média, pas dedans : le miroir retourne l'image,
            pas les calques. Les réglages passent avant le filtre, comme dans
            Instagram (le filtre se pose sur la photo réglée). */}
        <MediaAdjustmentsOverlay adjustments={adjustments} />
        <MediaFilterOverlay filterKey={filterKey} intensity={filterIntensity} />

        {/* Grille des tiers : elle n'apparaît que pendant le geste, comme
            sur Instagram, pour ne pas masquer le média au repos. */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, gridStyle]}>
          <View style={[styles.gridLine, styles.gridLineV1]} />
          <View style={[styles.gridLine, styles.gridLineV2]} />
          <View style={[styles.gridLine, styles.gridLineH1]} />
          <View style={[styles.gridLine, styles.gridLineH2]} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/** Vidéo du média en cours d'édition : boucle, sans son. Le grade est posé
 * par le parent, par-dessus la fenêtre, comme pour une photo. */
function CropVideo({
  uri,
  onLoaded,
}: {
  uri: string;
  onLoaded: (size: { width: number; height: number }) => void;
}) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // `sourceLoad` est émis quand les métadonnées sont connues : c'est la
    // première occasion fiable de connaître les dimensions réelles de la
    // piste (le client peut se tromper sur un fichier exotique).
    const subscription = player.addListener('sourceLoad', ({ availableVideoTracks }) => {
      const size = availableVideoTracks[0]?.size;
      if (size && size.width > 0 && size.height > 0) {
        onLoaded(size);
      }
      setReady(true);
    });
    return () => subscription.remove();
  }, [onLoaded, player]);

  return (
    <>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
      {!ready ? (
        <View style={styles.loading}>
          <ActivityIndicator color={MediaSurface.onSurface} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  window: {
    overflow: 'hidden',
    backgroundColor: MediaSurface.background,
  },
  gridLine: {
    position: 'absolute',
    backgroundColor: FeedSurface.editorCropGrid,
    width: StyleSheet.hairlineWidth,
  },
  gridLineV1: { left: '33.33%', top: 0, bottom: 0 },
  gridLineV2: { left: '66.66%', top: 0, bottom: 0 },
  gridLineH1: { top: '33.33%', left: 0, right: 0, width: '100%', height: StyleSheet.hairlineWidth },
  gridLineH2: { top: '66.66%', left: 0, right: 0, width: '100%', height: StyleSheet.hairlineWidth },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
