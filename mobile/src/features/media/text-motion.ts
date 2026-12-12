import type { TextAnimationId } from '@/features/social/create/edit-text-animation';

/**
 * Mouvement pur des animations du texte incrusté (étape 1 : entrées et
 * boucles). Chaque preset est une fonction du temps écoulé, en millisecondes :
 * Reanimated l'exécute sur le thread UI à chaque image, sans repasser par
 * React. Les fonctions marquées `'worklet'` s'appellent depuis
 * `useAnimatedStyle` ou `useAnimatedProps`.
 *
 * Aucune dépendance React ici : les tests Vitest couvrent les courbes.
 */

/** Durées d'entrée, en millisecondes (même rythme que la version précédente). */
const FADE_MS = 500;
const ZOOM_MS = 420;
const POP_MS = 700;
const JUMP_MS = 810;
const HOP_MS = 580;
const REVEAL_MS = 600;
const SLIDE_MS = 480;
const SLIDE_UP_MS = 500;
const DRIFT_UP_MS = 1100;
const FLICKER_MS = 800;
const EMPHASIZE_MS = 820;
const LOUD_MS = 650;
const FALL_MS = 820;
const HEADLINE_MS = 650;
const FLOAT_PERIOD_MS = 2600;
/** Pause avant de rejouer une animation en boucle. */
const LOOP_PAUSE_MS = 550;

/** Machine à écrire : un caractère toutes les 55 ms, puis une pause avant de recommencer. */
const TYPE_STEP_MS = 55;
const TYPE_HOLD_MS = 700;
const CARET_BLINK_MS = 530;

/** Mots : décalage entre deux mots, puis durée propre à chaque mode. */
const WORD_STEP_MS = 160;
const STEP_BY_STEP_TAIL_MS = 60;
const STEP_FADE_TAIL_MS = 280;

/** Karaoke : un mot est mis en avant toutes les 380 ms. */
const KARAOKE_STEP_MS = 380;
/** Opacité des mots non mis en avant en karaoke. */
export const KARAOKE_DIM_OPACITY = 0.45;

/** Points (temps en ms, valeur), reliés linéairement. */
type Keyframes = readonly (readonly [number, number])[];

const JUMP_LIFT: Keyframes = [
  [0, 0],
  [70, 0],
  [250, -0.38],
  [460, 0],
  [500, 0],
  [640, -0.15],
  [JUMP_MS, 0],
];
const JUMP_SCALE_Y: Keyframes = [
  [0, 1],
  [80, 0.84],
  [250, 1.1],
  [440, 0.9],
  [590, 1.04],
  [JUMP_MS, 1],
];
const HOP_LIFT: Keyframes = [
  [0, 0],
  [70, 0],
  [280, -0.52],
  [HOP_MS, 0],
];
const HOP_SCALE_Y: Keyframes = [
  [0, 1],
  [80, 0.86],
  [250, 1.08],
  [470, 1],
  [HOP_MS, 1],
];
const FLICKER_OPACITY: Keyframes = [
  [0, 1],
  [60, 0],
  [100, 1],
  [170, 0.15],
  [220, 1],
  [300, 0.35],
  [420, 1],
  [510, 0.5],
  [FLICKER_MS, 1],
];
const EMPHASIZE_SCALE: Keyframes = [
  [0, 1],
  [170, 1.16],
  [410, 1],
  [580, 1.16],
  [EMPHASIZE_MS, 1],
];
const FALL_LIFT: Keyframes = [
  [0, -1.4],
  [380, 0],
  [470, 0.07],
  [630, 0],
  [700, 0.03],
  [FALL_MS, 0],
];
const FALL_SCALE_Y: Keyframes = [
  [0, 1.08],
  [380, 1.08],
  [460, 0.88],
  [640, 1],
  [FALL_MS, 1],
];

/** Durée d'entrée de chaque preset ; les ambiances ont leur propre horloge. */
const ENTER_MS: Partial<Record<TextAnimationId, number>> = {
  fade: FADE_MS,
  zoom: ZOOM_MS,
  pop: POP_MS,
  jump: JUMP_MS,
  hop: HOP_MS,
  reveal: REVEAL_MS,
  'slide-right': SLIDE_MS,
  'slide-left': SLIDE_MS,
  'slide-up': SLIDE_UP_MS,
  'drift-up': DRIFT_UP_MS,
  emphasize: EMPHASIZE_MS,
  loud: LOUD_MS,
  fall: FALL_MS,
  headline: HEADLINE_MS,
};

/** Pose d'un texte à un instant donné : opacité, décalages et échelles. */
export interface TextPose {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  scaleY: number;
}

function clamp01(value: number): number {
  'worklet';
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

/** Avancement de `elapsed` entre `start` et `end`, borné entre 0 et 1. */
function windowProgress(elapsed: number, start: number, end: number): number {
  'worklet';
  return clamp01((elapsed - start) / (end - start));
}

function easeOutCubic(x: number): number {
  'worklet';
  const inverse = 1 - x;
  return 1 - inverse * inverse * inverse;
}

/** Léger dépassement puis retour à 1 : l'élan d'un pop. */
function easeOutOvershoot(x: number): number {
  'worklet';
  return 1 - Math.exp(-7 * x) * Math.cos(10 * x);
}

/** Valeur linéaire entre les points ; au-delà du dernier, la dernière valeur. */
function track(elapsed: number, keys: Keyframes): number {
  'worklet';
  let previous = keys[0];
  if (elapsed <= previous[0]) {
    return previous[1];
  }
  for (let index = 1; index < keys.length; index += 1) {
    const next = keys[index];
    if (elapsed <= next[0]) {
      const ratio = (elapsed - previous[0]) / (next[0] - previous[0]);
      return previous[1] + (next[1] - previous[1]) * ratio;
    }
    previous = next;
  }
  return keys[keys.length - 1][1];
}

function restPose(partial: Partial<TextPose>): TextPose {
  'worklet';
  return {
    opacity: partial.opacity ?? 1,
    translateX: partial.translateX ?? 0,
    translateY: partial.translateY ?? 0,
    scale: partial.scale ?? 1,
    scaleY: partial.scaleY ?? 1,
  };
}

/**
 * Pose du texte entier à `elapsedMs` pour un preset d'entrée ou d'ambiance.
 * `size` est la taille de police : les décalages sont relatifs à elle.
 * Les presets piloté par mot ou par caractère (typewriter, step, karaoke)
 * restent à la pose de repos : leur rendu passe par les fonctions dédiées.
 */
export function textPoseAt(id: string, elapsedMs: number, size: number): TextPose {
  'worklet';
  const e = elapsedMs;
  switch (id) {
    case 'fade':
      return restPose({ opacity: easeOutCubic(windowProgress(e, 0, FADE_MS)) });
    case 'zoom': {
      const grow = easeOutCubic(windowProgress(e, 0, 220));
      const settle = easeOutCubic(windowProgress(e, 220, ZOOM_MS));
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 260)),
        scale: e < 220 ? 0.4 + 0.68 * grow : 1.08 - 0.08 * settle,
      });
    }
    case 'pop':
      return restPose({
        opacity: windowProgress(e, 0, 150),
        scale: 0.25 + 0.75 * easeOutOvershoot(windowProgress(e, 0, POP_MS)),
      });
    case 'jump':
      return restPose({
        translateY: track(e, JUMP_LIFT) * size,
        scaleY: track(e, JUMP_SCALE_Y),
      });
    case 'hop':
      return restPose({
        translateY: track(e, HOP_LIFT) * size,
        scaleY: track(e, HOP_SCALE_Y),
      });
    case 'float':
      return restPose({
        translateY: -0.06 * size * Math.sin((2 * Math.PI * e) / FLOAT_PERIOD_MS),
      });
    case 'reveal': {
      const progress = easeOutCubic(windowProgress(e, 0, REVEAL_MS));
      return restPose({ opacity: progress, translateY: 0.2 * size * (1 - progress) });
    }
    case 'slide-right':
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 280)),
        translateX: -0.7 * size * (1 - easeOutCubic(windowProgress(e, 0, SLIDE_MS))),
      });
    case 'slide-left':
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 280)),
        translateX: 0.7 * size * (1 - easeOutCubic(windowProgress(e, 0, SLIDE_MS))),
      });
    case 'slide-up':
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 320)),
        translateY: 0.5 * size * (1 - easeOutCubic(windowProgress(e, 0, SLIDE_UP_MS))),
      });
    case 'drift-up':
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 600)),
        translateY: 0.35 * size * (1 - easeOutCubic(windowProgress(e, 0, DRIFT_UP_MS))),
      });
    case 'flicker':
      return restPose({ opacity: track(e, FLICKER_OPACITY) });
    case 'emphasize':
      return restPose({ scale: track(e, EMPHASIZE_SCALE) });
    case 'loud': {
      const bounce = windowProgress(e, 180, LOUD_MS);
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 180)),
        scale:
          e < 180
            ? 0.25 + 1.2 * easeOutCubic(windowProgress(e, 0, 180))
            : 1 + 0.45 * Math.exp(-8 * bounce) * Math.cos(9 * bounce),
      });
    }
    case 'fall':
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 220)),
        translateY: track(e, FALL_LIFT) * size,
        scaleY: track(e, FALL_SCALE_Y),
      });
    case 'headline':
      return restPose({
        opacity: easeOutCubic(windowProgress(e, 0, 380)),
        scale: 1 + 0.12 * (1 - easeOutCubic(windowProgress(e, 0, HEADLINE_MS))),
      });
    default:
      return restPose({});
  }
}

/** Le texte visible en machine à écrire : caractères révélés, curseur clignotant. */
export function typewriterFrame(text: string, elapsedMs: number, loop: boolean): string {
  'worklet';
  const chars = Array.from(text);
  const total = chars.length * TYPE_STEP_MS;
  const cycle = loop ? elapsedMs % (total + TYPE_HOLD_MS) : elapsedMs;
  const shown = Math.min(chars.length, Math.floor(cycle / TYPE_STEP_MS));
  const typing = cycle < total;
  const caret = typing && Math.floor(cycle / CARET_BLINK_MS) % 2 === 0;
  return chars.slice(0, shown).join('') + (caret ? '|' : '');
}

/** Opacité d'un mot en mode pas à pas (net) ou pas à pas doux (fondu). */
export function stepWordOpacity(
  kind: 'step-by-step' | 'step-fade',
  index: number,
  elapsedMs: number,
): number {
  'worklet';
  const start = index * WORD_STEP_MS;
  if (kind === 'step-by-step') {
    return elapsedMs >= start ? 1 : 0;
  }
  return easeOutCubic(windowProgress(elapsedMs, start, start + STEP_FADE_TAIL_MS));
}

/** Le mot d'indice `index` est-il mis en avant à cet instant (karaoke) ? */
export function karaokeHighlight(elapsedMs: number, index: number, count: number): boolean {
  'worklet';
  if (count <= 0) {
    return false;
  }
  return Math.floor(elapsedMs / KARAOKE_STEP_MS) % count === index;
}

/** Nombre de mots, séparés par des espaces (même découpage que l'affichage). */
export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word.length > 0).length;
}

/** Les animations d'ambiance tournent toujours, même sans boucle demandée. */
export function isAmbientTextAnimation(id: TextAnimationId | null): boolean {
  return id === 'float' || id === 'flicker' || id === 'karaoke-screen';
}

function motionSpan(
  id: TextAnimationId,
  text: string,
  words: number,
): { span: number; pause: number } {
  switch (id) {
    case 'typewriter':
      return { span: Array.from(text).length * TYPE_STEP_MS, pause: TYPE_HOLD_MS };
    case 'step-by-step':
      return {
        span: Math.max(words - 1, 0) * WORD_STEP_MS + STEP_BY_STEP_TAIL_MS,
        pause: LOOP_PAUSE_MS,
      };
    case 'step-fade':
      return {
        span: Math.max(words - 1, 0) * WORD_STEP_MS + STEP_FADE_TAIL_MS,
        pause: LOOP_PAUSE_MS,
      };
    case 'karaoke-screen':
      return { span: Math.max(words, 1) * KARAOKE_STEP_MS, pause: 0 };
    case 'float':
      return { span: FLOAT_PERIOD_MS, pause: 0 };
    case 'flicker':
      return { span: FLICKER_MS, pause: 0 };
    default:
      return { span: ENTER_MS[id] ?? FADE_MS, pause: LOOP_PAUSE_MS };
  }
}

/**
 * Durée naturelle d'une passe d'animation, en millisecondes. `null` = aucun
 * preset, pas d'horloge. Sert à étirer le preset sur la durée choisie.
 */
export function textMotionSpanMs(
  id: TextAnimationId | null,
  text: string,
): number | null {
  if (id === null) {
    return null;
  }
  return motionSpan(id, text, countWords(text)).span;
}

/**
 * Temps interne du preset pour une position de lecture donnée.
 *
 * `timelineMs` part du début de la fenêtre du texte. `durationMs` est la durée
 * choisie : le preset est étiré ou compressé dessus. En boucle, une pause
 * sépare deux passes (sauf pour les ambiances, dont la pause vaut 0).
 */
export function textAnimationElapsedAt(
  timelineMs: number,
  spanMs: number,
  durationMs: number,
  loop: boolean,
  pauseMs: number,
): number {
  'worklet';
  if (spanMs <= 0 || durationMs <= 0) {
    return 0;
  }
  const timeline = Math.max(0, timelineMs);
  if (loop) {
    const cycle = timeline % (durationMs + Math.max(0, pauseMs));
    return cycle >= durationMs ? spanMs : (cycle / durationMs) * spanMs;
  }
  return timeline >= durationMs ? spanMs : (timeline / durationMs) * spanMs;
}

/**
 * Durée de l'horloge d'une animation, en millisecondes : la durée d'une
 * passe, plus la pause si elle boucle. `null` = aucun preset, pas d'horloge.
 */
export function textMotionPeriodMs(
  id: TextAnimationId | null,
  text: string,
  loop: boolean,
): number | null {
  if (id === null) {
    return null;
  }
  const { span, pause } = motionSpan(id, text, countWords(text));
  const repeat = loop || isAmbientTextAnimation(id);
  return Math.max(1, repeat ? span + pause : span);
}
