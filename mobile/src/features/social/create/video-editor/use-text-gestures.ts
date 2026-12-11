import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, PanResponder } from 'react-native';

import { EditorMetrics } from '@/constants/theme';
import { clampTextScale } from '@/features/social/create/edit-text';
import {
  TEXT_CENTER_DEFAULT,
  normalizeTextCenter,
  normalizeTextRotation,
  rotationFromGesture,
  textCenterFromDrag,
  textOffset,
  textScaleFromPinch,
  type TextCenter,
} from '@/features/social/create/edit-text-transform';

import type { MontageTextDressing } from './montage';

/**
 * Gestes du texte incrusté sur la scène de l'éditeur vidéo, façon Instagram :
 * un doigt déplace, deux doigts agrandissent et tournent.
 *
 * Adaptation du responder de l'éditeur de publication (`edit.tsx`, mêmes
 * règles pures de `edit-text-transform.ts`) à notre modèle : le déplacement
 * suit le doigt sur le fil natif (`animatedOffset`, aucun rendu pendant le
 * geste), le pincement se prévisualise en direct, et tout est posé en **une
 * seule fois** au relâchement (`onCommit`, une seule étape d'historique).
 * Pas de sélection ni de corbeille ici : en édition, le texte est le seul
 * objet du geste, et il se retire par la saisie.
 */
export function useMontageTextGestures({
  enabled,
  hasText,
  width,
  height,
  center,
  scale,
  rotation,
  onPreview,
  onCommit,
}: {
  /** Gestes actifs seulement pendant l'édition du texte. */
  enabled: boolean;
  hasText: boolean;
  /** Dimensions du cadre vidéo, en points. */
  width: number;
  height: number;
  /** Centre effectif courant, en fractions du cadre. */
  center: TextCenter;
  /** Échelle effective courante (fraction de la largeur du média). */
  scale: number;
  /** Rotation effective courante, en degrés. */
  rotation: number;
  /** Aperçu en direct pendant le pincement (sans créer d'étape). */
  onPreview: (patch: MontageTextDressing) => void;
  /** Pose définitive au relâchement (une étape d'historique). */
  onCommit: (patch: MontageTextDressing) => void;
}) {
  // État courant lu par le responder, créé une fois pour ne pas perdre le
  // doigt en cours de geste : remise à jour après chaque rendu, comme dans
  // l'éditeur de publication.
  const stateRef = useRef({
    center,
    scale,
    rotation,
    width,
    height,
    hasText,
    enabled,
  });
  const callbacksRef = useRef({ onPreview, onCommit });
  useEffect(() => {
    stateRef.current = { center, scale, rotation, width, height, hasText, enabled };
    callbacksRef.current = { onPreview, onCommit };
  });

  /** Dimensions mesurées du bloc : elles bornent le déplacement dans le cadre. */
  const blockSize = useRef({ width: 0, height: 0 });
  const rememberBlock = useCallback((size: { width: number; height: number }) => {
    blockSize.current = size;
  }, []);

  // `useMemo` et non `useRef` : les règles React Compiler interdisent de lire
  // `.current` pendant le rendu, et les valeurs ne changent jamais.
  const dragX = useMemo(() => new Animated.Value(0), []);
  const dragY = useMemo(() => new Animated.Value(0), []);

  // L'offset animé suit la position posée hors geste (chargement, commit) : le
  // bloc se dessine exactement là où la composition le dit. Dépendances sur
  // les primitives : un nouvel objet centre à chaque rendu ne doit pas
  // réarmer l'animé pendant un geste.
  const centerX = center.x;
  const centerY = center.y;
  useEffect(() => {
    const point = textOffset({ x: centerX, y: centerY }, width, height);
    dragX.setValue(point.x);
    dragY.setValue(point.y);
  }, [centerX, centerY, width, height, dragX, dragY]);

  /** Le geste en cours : origine, mode, et dernières valeurs connues. */
  const activeGesture = useRef<{
    center: TextCenter;
    lastCenter: TextCenter;
    scale: number;
    rotation: number;
    mode: 'drag' | 'pinch';
    pinchDistance: number;
    pinchAngle: number;
  } | null>(null);

  /** Un rendu par image au plus : le pincement respire entre deux trames. */
  const animationFrame = useRef<number | null>(null);
  const scheduleFrame = useCallback((run: () => void) => {
    if (animationFrame.current !== null) {
      return;
    }
    animationFrame.current = requestAnimationFrame(() => {
      animationFrame.current = null;
      run();
    });
  }, []);
  useEffect(
    () => () => {
      if (animationFrame.current !== null) {
        cancelAnimationFrame(animationFrame.current);
        animationFrame.current = null;
      }
    },
    [],
  );

  // Les callbacks du responder lisent les refs au moment du geste, jamais
  // pendant le rendu — même patron que les gestes de la timeline.
  const responder = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () =>
          stateRef.current.enabled && stateRef.current.hasText,
        // Capture : le texte est un `Text` qui prendrait le doigt avant son
        // parent ; on veut l'inverse, le bloc capte le geste dès le contact.
        onStartShouldSetPanResponderCapture: () =>
          stateRef.current.enabled && stateRef.current.hasText,
        onMoveShouldSetPanResponder: () =>
          stateRef.current.enabled && stateRef.current.hasText,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const state = stateRef.current;
          const touches = event.nativeEvent.touches;
          activeGesture.current = {
            center: state.center,
            lastCenter: state.center,
            scale: state.scale,
            rotation: state.rotation,
            mode: touches.length >= 2 ? 'pinch' : 'drag',
            pinchDistance: 0,
            pinchAngle: 0,
          };
          // Le bloc part de la position posée : on recale l'animé, puis il
          // n'écoute plus que le doigt.
          const point = textOffset(state.center, state.width, state.height);
          dragX.setValue(point.x);
          dragY.setValue(point.y);
        },
        onPanResponderMove: (event, gestureState) => {
          const active = activeGesture.current;
          const state = stateRef.current;
          if (!active) {
            return;
          }
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const [first, second] = touches;
            const distance = Math.max(
              1,
              Math.hypot(second.pageX - first.pageX, second.pageY - first.pageY),
            );
            const angle =
              (Math.atan2(second.pageY - first.pageY, second.pageX - first.pageX) * 180) /
              Math.PI;
            if (active.mode !== 'pinch') {
              // Deux doigts viennent d'arriver : on repart de la distance de
              // maintenant, sinon le texte sauterait d'un coup.
              active.mode = 'pinch';
              active.pinchDistance = distance;
              active.pinchAngle = angle;
              active.scale = state.scale;
              active.rotation = state.rotation;
              return;
            }
            const factor = distance / active.pinchDistance;
            active.scale = textScaleFromPinch(active.scale, factor, EditorMetrics);
            active.rotation = rotationFromGesture(active.rotation, angle - active.pinchAngle);
            const { scale: nextScale, rotation: nextRotation } = active;
            scheduleFrame(() => {
              callbacksRef.current.onPreview({
                scale:
                  nextScale === EditorMetrics.textOverlayRatio
                    ? null
                    : clampTextScale(nextScale, EditorMetrics),
                rotation: normalizeTextRotation(nextRotation),
              });
            });
            return;
          }
          // Un pincement ne redevient pas un glissement quand un doigt se lève.
          if (active.mode === 'pinch') {
            return;
          }
          const nextCenter = textCenterFromDrag(
            active.center,
            gestureState.dx,
            gestureState.dy,
            state.width,
            state.height,
            blockSize.current.width > 0 && blockSize.current.height > 0
              ? blockSize.current
              : undefined,
          );
          active.lastCenter = nextCenter;
          // Le bloc suit le doigt directement sur le fil natif : aucun rendu
          // React ne s'intercale entre le doigt et l'image.
          dragX.setValue((nextCenter.x - TEXT_CENTER_DEFAULT) * state.width);
          dragY.setValue((nextCenter.y - TEXT_CENTER_DEFAULT) * state.height);
        },
        onPanResponderRelease: () => {
          commitGesture();
        },
        onPanResponderTerminate: () => {
          commitGesture();
        },
      }),
    [dragX, dragY, scheduleFrame],
  );

  /**
   * Pose la composition une seule fois, au relâchement : centre, échelle et
   * rotation partent dans le même patch — une seule étape d'historique pour
   * tout le geste. Sans mouvement, le patch rend le montage inchangé et
   * l'historique ne compte rien.
   */
  function commitGesture() {
    const active = activeGesture.current;
    activeGesture.current = null;
    if (!active) {
      return;
    }
    const centerPatch = normalizeTextCenter(active.lastCenter);
    callbacksRef.current.onCommit({
      x: centerPatch?.x ?? null,
      y: centerPatch?.y ?? null,
      scale:
        active.scale === EditorMetrics.textOverlayRatio
          ? null
          : clampTextScale(active.scale, EditorMetrics),
      rotation: normalizeTextRotation(active.rotation),
    });
  }

  return { panHandlers: responder.panHandlers, animatedOffset: { x: dragX, y: dragY }, rememberBlock };
}
