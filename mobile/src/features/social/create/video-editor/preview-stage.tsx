import { VideoView, type VideoPlayer } from 'expo-video';
import { Play } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { FeedSurface, Radii, Spacing, VideoEditorMetrics } from '@/constants/theme';
import { MediaTextOverlay } from '@/features/media/media-text-overlay';
import { fr } from '@/i18n/fr';

import type { MontageText } from './montage';

interface PreviewStageProps {
  player: VideoPlayer;
  /** Ratio largeur / hauteur du rush, déjà borné par `clipAspect`. */
  aspect: number;
  playing: boolean;
  loading: boolean;
  /** Texte incrusté du montage ; `null` = aucun texte. */
  text: MontageText | null;
  onTogglePlay: () => void;
}

/**
 * Scène de l'éditeur : le rush au ratio réel, coins arrondis, sur fond noir.
 *
 * La fenêtre s'inscrit dans la place laissée par la timeline et le dock : c'est
 * la hauteur disponible qui décide de la largeur, jamais l'inverse — sur un
 * petit écran la vidéo rétrécit, les contrôles restent atteignables.
 */
export function PreviewStage({
  player,
  aspect,
  playing,
  loading,
  text,
  onTogglePlay,
}: PreviewStageProps) {
  const [area, setArea] = useState({ width: 0, height: 0 });

  const maxWidth = Math.max(0, area.width - VideoEditorMetrics.stageGutter * 2);
  const maxHeight = Math.max(0, area.height - Spacing.two);
  let width = maxWidth;
  let height = aspect > 0 ? width / aspect : maxHeight;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * aspect;
  }

  return (
    <View
      style={styles.area}
      onLayout={(event) => {
        const { width: measuredWidth, height: measuredHeight } = event.nativeEvent.layout;
        setArea((previous) =>
          previous.width === measuredWidth && previous.height === measuredHeight
            ? previous
            : { width: measuredWidth, height: measuredHeight },
        );
      }}>
      {width > 0 && height > 0 ? (
        <View style={[styles.stage, { width, height }]}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            // Une `TextureView` est un vrai View : sur Android, une `SurfaceView`
            // resterait dans une couche native séparée, hors des coins arrondis.
            surfaceType="textureView"
            nativeControls={false}
            pointerEvents="none"
          />
          {/* Le texte incrusté est redessiné ici, jamais gravé dans le fichier :
              c'est le même rendu que le fil et l'aperçu de publication. */}
          <MediaTextOverlay
            text={text?.text}
            width={width}
            scale={text?.scale}
            font={text?.font}
            color={text?.color}
            textStyle={text?.style}
            textAlign={text?.align}
            x={text?.x}
            y={text?.y}
            rotation={text?.rotation}
          />
          <Pressable
            onPress={onTogglePlay}
            accessibilityRole="button"
            accessibilityLabel={playing ? fr.social.editsPause : fr.social.editsPlay}
            accessibilityState={{ selected: playing }}
            style={StyleSheet.absoluteFill}>
            {!playing ? (
              <View style={styles.playBadge}>
                <Icon
                  icon={Play}
                  size={30}
                  color={FeedSurface.onMedia}
                  fill={FeedSurface.onMedia}
                />
              </View>
            ) : null}
          </Pressable>
          {loading ? (
            <View pointerEvents="none" style={styles.loading}>
              <ActivityIndicator color={FeedSurface.onMedia} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  area: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    borderRadius: VideoEditorMetrics.stageRadius,
    overflow: 'hidden',
    backgroundColor: FeedSurface.mediaLoading,
  },
  playBadge: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 64,
    height: 64,
    marginTop: -32,
    marginLeft: -32,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.thumbBadge,
  },
  loading: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
