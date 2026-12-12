import { VideoView, type VideoPlayer } from 'expo-video';
import { Play } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
  type NativeTouchEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, type SharedValue } from 'react-native-reanimated';

import { Icon } from '@/components/icon';
import { EditorMetrics, FeedSurface, Radii, Spacing, VideoEditorMetrics } from '@/constants/theme';
import { clampTextScale } from '@/features/social/create/edit-text';
import { textCenter, textRotation } from '@/features/social/create/edit-text-transform';
import { MediaTextOverlay } from '@/features/media/media-text-overlay';
import { fr } from '@/i18n/fr';

import type { MontageText, MontageTextDressing } from './montage';
import { useMontageTextGestures } from './use-text-gestures';

interface PreviewStageProps {
  player: VideoPlayer;
  /** Ratio largeur / hauteur du rush, déjà borné par `clipAspect`. */
  aspect: number;
  playing: boolean;
  loading: boolean;
  /** Texte incrusté du montage ; `null` = aucun texte. */
  text: MontageText | null;
  onTogglePlay: () => void;
  /** Édition du texte ouverte : scène assombrie par la feuille, gestes actifs, plus de bascule lecture. */
  editing: boolean;
  /** Toucher le texte posé (hors édition) : rouvrir l'édition. */
  onTextPress: () => void;
  /** Aperçu du geste en cours (pincement), sans créer d'étape d'historique. */
  onTextPreview: (patch: MontageTextDressing) => void;
  /** Pose définitive du geste au relâchement (une étape d'historique). */
  onTextCommit: (patch: MontageTextDressing) => void;
  /** Incrémenté à chaque choix d'animation : rejoue l'animation sur la scène. */
  animationReplayKey: number;
  /** Position de lecture de la vidéo : l'animation du texte la suit. */
  playheadMs: SharedValue<number>;
  /** Taille courante du texte en pourcentage de la largeur du média. */
  textScalePercent: number;
  onScalePercentPreview: (percent: number) => void;
  onScalePercentCommit: (percent: number) => void;
}

/**
 * Scène de l'éditeur : une carte verticale fixe, coins arrondis, sur fond noir
 * — le ratio de la capture Instagram, quel que soit le rush.
 *
 * La carte s'inscrit dans la place laissée par la timeline et le dock ; le
 * rush s'y letterboxe au ratio réel (« contain ») et le texte incrusté suit ce
 * cadre-là, pas la carte : les positions restent celles de l'image publiée.
 *
 * Pendant l'édition du texte, la scène est au repos : plus de bascule
 * lecture, le texte est sélectionné et se déplace/se pince/se tourne au
 * doigt, et la taille se règle au curseur vertical de gauche — comme la
 * capture. Le voile assombri vient du backdrop de la feuille.
 */
export function PreviewStage({
  player,
  aspect,
  playing,
  loading,
  text,
  onTogglePlay,
  editing,
  onTextPress,
  onTextPreview,
  onTextCommit,
  animationReplayKey,
  playheadMs,
  textScalePercent,
  onScalePercentPreview,
  onScalePercentCommit,
}: PreviewStageProps) {
  const [area, setArea] = useState({ width: 0, height: 0 });

  const maxWidth = Math.max(0, area.width - VideoEditorMetrics.stageGutter * 2);
  const maxHeight = Math.max(0, area.height - Spacing.two);
  // Carte fixe au ratio de la capture : elle décide de la place disponible et
  // le rush vient s'y letterboxer, jamais l'inverse.
  const cardWidth = Math.min(maxWidth, maxHeight * VideoEditorMetrics.stageAspect);
  const cardHeight = cardWidth / VideoEditorMetrics.stageAspect;
  // Cadre du rush dans la carte (« contain ») : la vidéo et le texte partagent
  // ce rectangle, pour que le texte reste posé sur l'image qui sera publiée.
  let videoWidth = cardWidth;
  let videoHeight = aspect > 0 ? cardWidth / aspect : cardHeight;
  if (videoHeight > cardHeight) {
    videoHeight = cardHeight;
    videoWidth = cardHeight * aspect;
  }

  const { panHandlers, animatedOffset, rememberBlock } = useMontageTextGestures({
    enabled: editing,
    hasText: (text?.text ?? '').length > 0,
    width: videoWidth,
    height: videoHeight,
    center: textCenter(text?.x, text?.y),
    scale: clampTextScale(text?.scale ?? EditorMetrics.textOverlayRatio, EditorMetrics),
    rotation: textRotation(text?.rotation),
    onPreview: onTextPreview,
    onCommit: onTextCommit,
  });

  // Taille mesurée du bloc de texte : elle sert aussi à reconnaître un tap
  // sur le texte posé. Le `Text` de l'overlay ne reçoit pas le tap ici (le
  // Pressable plein cadre de la scène le capte avant, hiérarchie à l'appui) :
  // la scène aiguille donc elle-même, sur la même géométrie que le geste.
  const blockSizeRef = useRef({ width: 0, height: 0 });
  const rememberTextBlock = useCallback(
    (size: { width: number; height: number }) => {
      blockSizeRef.current = size;
      rememberBlock(size);
    },
    [rememberBlock],
  );

  const handleStagePress = (event: NativeSyntheticEvent<NativeTouchEvent>) => {
    if (!editing && (text?.text ?? '').length > 0) {
      const center = textCenter(text?.x, text?.y);
      const block = blockSizeRef.current;
      const { locationX, locationY } = event.nativeEvent;
      const centerX = (cardWidth - videoWidth) / 2 + center.x * videoWidth;
      const centerY = (cardHeight - videoHeight) / 2 + center.y * videoHeight;
      // Marge de toucher autour du bloc mesuré : le doigt vise les glyphes, pas
      // leur boîte exacte — la zone de tap suit la taille réelle du geste.
      if (
        block.width > 0 &&
        Math.abs(locationX - centerX) <= block.width / 2 + Spacing.two &&
        Math.abs(locationY - centerY) <= block.height / 2 + Spacing.two
      ) {
        onTextPress();
        return;
      }
    }
    onTogglePlay();
  };

  // Curseur de taille vertical, à gauche de la scène pendant l'édition :
  // glisser vers le haut grossit, vers le bas rapetisse (aide Instagram).
  // L'aperçu suit le doigt sans créer d'étape ; le relâchement pose l'étape.
  const minPercent = Math.round(EditorMetrics.textScaleMin * 100);
  const maxPercent = Math.round(EditorMetrics.textScaleMax * 100);
  const sliderStartPercent = useRef(0);
  const clampPercent = useCallback(
    (value: number) => Math.min(maxPercent, Math.max(minPercent, value)),
    [maxPercent, minPercent],
  );
  const beginSlide = useCallback(() => {
    sliderStartPercent.current = textScalePercent;
  }, [textScalePercent]);
  const slidePercent = useCallback(
    (translationY: number) => {
      const range = maxPercent - minPercent;
      return Math.round(
        clampPercent(
          sliderStartPercent.current -
            (translationY / VideoEditorMetrics.textSizeSliderHeight) * range,
        ),
      );
    },
    [clampPercent, maxPercent, minPercent],
  );
  const moveSlide = useCallback(
    (translationY: number) => {
      onScalePercentPreview(slidePercent(translationY));
    },
    [onScalePercentPreview, slidePercent],
  );
  const endSlide = useCallback(
    (translationY: number) => {
      onScalePercentCommit(slidePercent(translationY));
    },
    [onScalePercentCommit, slidePercent],
  );
  // Callbacks RNGH via runOnJS, construits pendant le rendu : ils ne lisent
  // les refs qu'au moment du geste (même patron que la timeline).
  const sliderGesture = Gesture.Pan()
    // eslint-disable-next-line react-hooks/refs
    .onBegin(() => {
      runOnJS(beginSlide)();
    })
    // eslint-disable-next-line react-hooks/refs
    .onUpdate((event) => {
      runOnJS(moveSlide)(event.translationY);
    })
    // eslint-disable-next-line react-hooks/refs
    .onEnd((event) => {
      runOnJS(endSlide)(event.translationY);
    });
  const sliderTravel =
    VideoEditorMetrics.textSizeSliderHeight - VideoEditorMetrics.textSizeSliderThumb;
  const sliderFraction =
    maxPercent > minPercent
      ? (clampPercent(textScalePercent) - minPercent) / (maxPercent - minPercent)
      : 0;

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
      {cardWidth > 0 && cardHeight > 0 ? (
        <View style={[styles.stage, { width: cardWidth, height: cardHeight }]}>
          {/* Le rush letterboxé dans la carte : ce cadre garde le ratio réel
              du fichier, la vidéo y vit seule — le texte est dessiné par-dessus
              le voile d'édition, dans le même rectangle. */}
          <View
            style={[
              styles.clipFrame,
              {
                width: videoWidth,
                height: videoHeight,
                left: (cardWidth - videoWidth) / 2,
                top: (cardHeight - videoHeight) / 2,
              },
            ]}>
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
          </View>
          {editing ? (
            <View
              pointerEvents="none"
              style={[
                styles.dim,
                { width: cardWidth, height: cardHeight },
              ]}
            />
          ) : null}
          {!editing ? (
            <Pressable
              onPress={handleStagePress}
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
          ) : null}
          {/* Le texte incrusté est redessiné ici, jamais gravé dans le fichier :
              c'est le même rendu que le fil et l'aperçu de publication, par-dessus
              le voile de la feuille pendant l'édition. */}
          <View
            style={[
              styles.textFrame,
              {
                width: videoWidth,
                height: videoHeight,
                left: (cardWidth - videoWidth) / 2,
                top: (cardHeight - videoHeight) / 2,
              },
            ]}>
            <MediaTextOverlay
              text={text?.text}
              width={videoWidth}
              scale={text?.scale}
              font={text?.font}
              color={text?.color}
              textStyle={text?.style}
              textAlign={text?.align}
              x={text?.x}
              y={text?.y}
              rotation={text?.rotation}
              textAnimation={text?.animation}
              textEffect={text?.effect}
              textStartMs={text?.startMs}
              textEndMs={text?.endMs}
              textAnimationDurationMs={text?.animationDurationMs}
              textAnimationLoop={text?.animationLoop}
              playheadMs={playheadMs}
              animationReplayKey={animationReplayKey}
              selected={editing}
              gestureHandlers={editing ? panHandlers : undefined}
              animatedOffset={editing ? animatedOffset : null}
              onTextLayout={rememberTextBlock}
              onPress={editing ? undefined : onTextPress}
            />
          </View>
          {loading ? (
            <View pointerEvents="none" style={styles.loading}>
              <ActivityIndicator color={FeedSurface.onMedia} />
            </View>
          ) : null}
        </View>
      ) : null}

      {editing ? (
        <GestureDetector gesture={sliderGesture}>
          <View style={styles.sizeSlider} accessibilityLabel={fr.social.editTextSize}>
            <View style={styles.sizeSliderTrack} />
            <View
              style={[
                styles.sizeSliderThumb,
                { top: (1 - sliderFraction) * sliderTravel },
              ]}
            />
          </View>
        </GestureDetector>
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
    backgroundColor: FeedSurface.editorBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: FeedSurface.videoEditorTrack,
  },
  clipFrame: {
    position: 'absolute',
  },
  dim: {
    position: 'absolute',
    backgroundColor: FeedSurface.videoEditorTextDim,
  },
  textFrame: {
    position: 'absolute',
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
  sizeSlider: {
    position: 'absolute',
    left: Spacing.two,
    top: '50%',
    marginTop: -VideoEditorMetrics.textSizeSliderHeight / 2,
    width: VideoEditorMetrics.textSizeSliderWidth,
    height: VideoEditorMetrics.textSizeSliderHeight,
    alignItems: 'center',
  },
  sizeSliderTrack: {
    width: Spacing.one,
    height: '100%',
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.videoEditorTick,
  },
  sizeSliderThumb: {
    position: 'absolute',
    width: VideoEditorMetrics.textSizeSliderThumb,
    height: VideoEditorMetrics.textSizeSliderThumb,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.onMedia,
  },
});
