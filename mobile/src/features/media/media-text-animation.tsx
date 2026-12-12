import { useEffect, type ComponentProps, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  createAnimatedComponent,
  Easing,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { isKnownTextAnimation } from '@/features/social/create/edit-text-animation';
import type { TextEffectRecipe } from '@/features/social/create/edit-text-effect';

import {
  countWords,
  isAmbientTextAnimation,
  karaokeHighlight,
  KARAOKE_DIM_OPACITY,
  stepWordOpacity,
  textAnimationElapsedAt,
  textMotionPeriodMs,
  textMotionSpanMs,
  textPoseAt,
  typewriterFrame,
} from './text-motion';

/**
 * Animations du texte incrusté, façon Instagram Edits : à l'entrée du texte
 * (fondu, zoom, pop élastique, saut, chute…), par mots (step-by-step,
 * step-fade, karaoke) ou lettre par lettre (typewriter, curseur compris).
 *
 * Un seul moteur pour trois usages : la scène de l'éditeur (rejouée à chaque
 * choix de preset via `replayKey`), le fil (jouée au montage de la page) et
 * les tuiles du panneau Animation (en boucle, pour choisir en voyant
 * l'animation se faire). Les animations d'ambiance (float, flicker,
 * karaoke) bouclent partout ; les autres ne se jouent qu'à l'entrée, sauf
 * en boucle demandée (tuiles).
 *
 * Fluidité : une seule horloge Reanimated (`elapsed`, en ms) pilote la pose
 * du bloc, les mots et la machine à écrire sur le thread UI — aucun
 * `setState` par image ni par caractère, aucun intervalle JS.
 */
export const AnimatedText = createAnimatedComponent(Text);

/** Texte rendu en machine à écrire : sa couche visible est un `TextInput` animé. */
const AnimatedTextInput = createAnimatedComponent(TextInput);

type WordKind = 'step-by-step' | 'step-fade' | 'karaoke-screen';

interface WordSegment {
  text: string;
  wordIndex: number | null;
}

/** Découpe en mots et espaces, en gardant les espaces pour le rendu. */
function splitWords(text: string): WordSegment[] {
  let wordIndex = -1;
  return text.split(/(\s+)/).map((segment) => {
    if (segment.trim().length === 0) {
      return { text: segment, wordIndex: null };
    }
    wordIndex += 1;
    return { text: segment, wordIndex };
  });
}

/**
 * Un mot des modes pas à pas et karaoke. Il lit l'horloge partagée du texte :
 * aucun timer par mot, aucun `setState`.
 */
function MotionWord({
  text,
  index,
  kind,
  count,
  elapsed,
  fill,
  highlightColor,
}: {
  text: string;
  index: number;
  kind: WordKind;
  count: number;
  elapsed: SharedValue<number>;
  fill: string;
  highlightColor: string;
}) {
  const style = useAnimatedStyle(() => {
    if (kind === 'karaoke-screen') {
      const current = karaokeHighlight(elapsed.value, index, count);
      return {
        opacity: current ? 1 : KARAOKE_DIM_OPACITY,
        color: current ? highlightColor : fill,
      };
    }
    return { opacity: stepWordOpacity(kind, index, elapsed.value) };
  });
  return <Animated.Text style={style}>{text}</Animated.Text>;
}

/**
 * Moteur d'animation d'un texte. Une seule horloge (`elapsed`, en ms) pilote
 * tout : la pose du bloc, les mots et la machine à écrire. L'horloge redémarre
 * quand le preset, le texte (si sa durée change), `replayKey` ou `loop` change.
 *
 * Retourne :
 * - `poseStyle` : style animé du bloc entier (à mettre sur la vue englobante) ;
 * - `content` : le contenu du `Text` (texte complet, ou mots pour pas à pas et karaoke) ;
 * - `typewriter` : non nul en machine à écrire ; la couche visible est alors
 *   un `TypewriterLayer`, et le `Text` reste là, transparent, pour la mise en page.
 */
export function useTextMotion({
  animation,
  text,
  fontSize,
  fill,
  highlightColor,
  replayKey,
  loop,
  playhead,
  startMs,
  endMs,
  animationDurationMs,
  animationLoop,
}: {
  animation: string | null | undefined;
  text: string;
  fontSize: number;
  /** Couleur du texte, reprise par les mots non mis en avant. */
  fill: string;
  /** Couleur du mot mis en avant en karaoke. */
  highlightColor: string;
  /** Incrémenté pour rejouer l'animation (choix d'un preset dans l'éditeur). */
  replayKey?: number;
  /** Boucle permanente (tuiles). Les ambiances bouclent toujours. */
  loop?: boolean;
  /**
   * Position de lecture de la vidéo, en millisecondes. Fournie, l'animation
   * suit la vidéo : elle se fige en pause, repart au seek et à la boucle.
   * Absente, elle garde son horloge locale (tuiles, fil d'avant ce champ).
   */
  playhead?: SharedValue<number> | null;
  /** Début de la fenêtre du texte, en ms. Absent = 0. */
  startMs?: number | null;
  /** Fin de la fenêtre du texte, en ms. Absente = jusqu'à la fin. */
  endMs?: number | null;
  /** Durée de l'animation, en ms. Absente = durée naturelle du preset. */
  animationDurationMs?: number | null;
  /** Boucle enregistrée avec le texte. */
  animationLoop?: boolean;
}) {
  const id = isKnownTextAnimation(animation) ? animation : null;
  const kind = id ?? 'none';
  const shouldLoop =
    loop === true || animationLoop === true || isAmbientTextAnimation(id);
  const period = textMotionPeriodMs(id, text, shouldLoop);
  const span = textMotionSpanMs(id, text);
  /** Pause entre deux passes en boucle (0 pour les ambiances). */
  const pause = span !== null && period !== null ? Math.max(0, period - span) : 0;
  const elapsed = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(elapsed);
    // Avec une tête de lecture, la réaction ci-dessous écrit `elapsed` : une
    // horloge interne en plus ferait deux sources de temps concurrentes.
    if (playhead) {
      return undefined;
    }
    elapsed.value = 0;
    if (period === null) {
      return undefined;
    }
    const run = withTiming(period, { duration: period, easing: Easing.linear });
    elapsed.value = shouldLoop ? withRepeat(run, -1, false) : run;
    return () => cancelAnimation(elapsed);
  }, [elapsed, period, playhead, replayKey, shouldLoop]);

  /**
   * Une seule horloge, celle de la vidéo : le temps du preset est déduit de la
   * position de lecture, jamais d'un minuteur séparé. Le texte est masqué hors
   * de sa fenêtre, ce qui règle début, fin et rejeu au seek du même coup.
   */
  useAnimatedReaction(
    () => (playhead ? playhead.value : 0),
    (position) => {
      if (!playhead || span === null) {
        return;
      }
      // eslint-disable-next-line react-hooks/immutability -- horloge Reanimated
      elapsed.value = textAnimationElapsedAt(
        position - (startMs ?? 0),
        span,
        animationDurationMs ?? span,
        shouldLoop,
        pause,
      );
    },
    [playhead, span, animationDurationMs, shouldLoop, pause, startMs],
  );

  const poseStyle = useAnimatedStyle(() => {
    const pose = textPoseAt(kind, elapsed.value, fontSize);
    const windowStart = startMs ?? 0;
    const inWindow = !playhead
      ? 1
      : playhead.value < windowStart ||
          (endMs !== null && endMs !== undefined && playhead.value > endMs)
        ? 0
        : 1;
    return {
      opacity: pose.opacity * inWindow,
      transform: [
        { translateX: pose.translateX },
        { translateY: pose.translateY },
        { scale: pose.scale },
        { scaleY: pose.scaleY },
      ],
    };
  });

  const typewriterProps = useAnimatedProps(() => ({
    text: typewriterFrame(text, elapsed.value, shouldLoop),
  }));

  const wordKind: WordKind | null =
    id === 'step-by-step' || id === 'step-fade' || id === 'karaoke-screen' ? id : null;
  const wordCount = countWords(text);
  const content: ReactNode = wordKind
    ? splitWords(text).map((segment, index) =>
        segment.wordIndex === null ? (
          <Text key={index}>{segment.text}</Text>
        ) : (
          <MotionWord
            key={index}
            text={segment.text}
            index={segment.wordIndex}
            kind={wordKind}
            count={wordCount}
            elapsed={elapsed}
            fill={fill}
            highlightColor={highlightColor}
          />
        ),
      )
    : text;

  return {
    poseStyle,
    content,
    typewriter:
      id === 'typewriter'
        ? {
            animatedProps: typewriterProps as unknown as ComponentProps<
              typeof AnimatedTextInput
            >['animatedProps'],
          }
        : null,
  };
}

/**
 * Couche visible de la machine à écrire, posée sur le `Text` de mise en page.
 * `TextInput` non modifiable : seul son texte, animé côté UI, change.
 */
export function TypewriterLayer({
  animatedProps,
  style,
}: {
  animatedProps: ComponentProps<typeof AnimatedTextInput>['animatedProps'];
  style: StyleProp<TextStyle>;
}) {
  return (
    <AnimatedTextInput
      editable={false}
      multiline
      scrollEnabled={false}
      pointerEvents="none"
      underlineColorAndroid="transparent"
      defaultValue=""
      animatedProps={animatedProps}
      // Marge nulle : le texte doit tomber exactement sur le `Text` de mise en page.
      style={[StyleSheet.absoluteFill, { padding: 0 }, style]}
    />
  );
}

/**
 * Mouvement propre aux effets : pulsation des copies (shimmer, twinkle) au
 * rythme sinusoïdal, sautillement par pas francs du bloc (stop motion,
 * digital). Sans effet animé, tout reste à plat.
 */
export function useTextEffectMotion(recipe: TextEffectRecipe | null) {
  const pulse = useSharedValue(1);
  const jitterX = useSharedValue(0);
  const jitterY = useSharedValue(0);
  const pulsePeriodMs = recipe?.pulsePeriodMs;
  const jitter = recipe?.jitter === true;

  useEffect(() => {
    if (pulsePeriodMs) {
      const half = pulsePeriodMs / 2;
      pulse.value = withRepeat(
        withSequence(
          withTiming(0.35, { duration: half, easing: Easing.inOut(Easing.sin) }),
          withTiming(1, { duration: half, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
    if (jitter) {
      // Pas francs, sans interpolation : le bloc saute d'une position à
      // l'autre toutes les ~90 ms, comme une image de stop motion.
      const frames: readonly (readonly [number, number])[] = [
        [0, 0],
        [1.6, -1],
        [-1.6, 1],
        [1, 1.2],
        [-1.2, -0.6],
        [0, 0],
      ];
      const stepped = (values: readonly number[]) =>
        withSequence(
          ...values.slice(1).map((value, index) =>
            index === 0
              ? withTiming(value, { duration: 0 })
              : withDelay(80, withTiming(value, { duration: 0 })),
          ),
        );
      jitterX.value = withRepeat(
        stepped(frames.map(([x]) => x)),
        -1,
        false,
      );
      jitterY.value = withRepeat(
        stepped(frames.map(([, y]) => y)),
        -1,
        false,
      );
    } else {
      cancelAnimation(jitterX);
      cancelAnimation(jitterY);
      jitterX.value = 0;
      jitterY.value = 0;
    }
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(jitterX);
      cancelAnimation(jitterY);
    };
  }, [jitter, jitterX, jitterY, pulse, pulsePeriodMs]);

  const copiesStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scale: 0.97 + 0.05 * pulse.value }],
  }));
  const blockStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: jitterX.value }, { translateY: jitterY.value }],
  }));

  return { copiesStyle, blockStyle };
}

/**
 * Une étincelle d'effet (sparkle, twinkle) : losange tournant qui pulse à
 * son propre rythme — chaque étincelle a son retard, jamais deux ensemble.
 */
export function EffectSparkle({
  size,
  delayMs,
  style,
}: {
  size: number;
  delayMs: number;
  style?: StyleProp<ViewStyle>;
}) {
  const pulse = useSharedValue(0.5);
  const scale = useSharedValue(0.7);
  useEffect(() => {
    pulse.value = withRepeat(
      withDelay(
        delayMs,
        withSequence(
          withTiming(1, { duration: 450, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.3, { duration: 450, easing: Easing.inOut(Easing.sin) }),
        ),
      ),
      -1,
      false,
    );
    scale.value = withRepeat(
      withDelay(
        delayMs,
        withSequence(
          withTiming(1.15, { duration: 450, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.65, { duration: 450, easing: Easing.inOut(Easing.sin) }),
        ),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(scale);
    };
  }, [delayMs, pulse, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ rotate: '45deg' }, { scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[style, { width: size, height: size }, animatedStyle]}
    />
  );
}

/**
 * Aperçu animé d'une tuile du panneau Animation : le nom du preset joue son
 * animation en boucle — on choisit en voyant, comme la capture.
 */
export function AnimatedTextSample({
  animation,
  text,
  fontSize,
  color,
  fontFamily,
  fontWeight,
  loop = true,
}: {
  animation: string | null;
  text: string;
  fontSize: number;
  color: string;
  fontFamily?: string | null;
  fontWeight?: TextStyle['fontWeight'];
  /** Boucle permanente (défaut, tuiles) ; les tuiles hors fenêtre jouent une fois. */
  loop?: boolean;
}) {
  const motion = useTextMotion({
    animation,
    text,
    fontSize,
    fill: color,
    highlightColor: color,
    loop,
  });
  const typeStyle = {
    fontSize,
    color: motion.typewriter ? 'transparent' : color,
    fontFamily: fontFamily ?? undefined,
    fontWeight,
  };
  return (
    <Animated.View style={motion.poseStyle}>
      <AnimatedText numberOfLines={1} style={typeStyle}>
        {motion.content}
      </AnimatedText>
      {motion.typewriter ? (
        <TypewriterLayer animatedProps={motion.typewriter.animatedProps} style={typeStyle} />
      ) : null}
    </Animated.View>
  );
}
