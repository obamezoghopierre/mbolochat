import { fr } from '@/i18n/fr';

/**
 * Animations du texte incrusté : les presets du panneau Animation de
 * l'éditeur vidéo, dans l'ordre de la capture Instagram (Typewriter, Pop,
 * Jump, Step by Step, Step Fade, Fade, Zoom, Float, Hop, Reveal, Slide
 * Right, Flicker, Karaoke Screen, Emphasize, Drift Up, Loud, Slide Left,
 * Fall, Headline, Slide Up).
 *
 * Règles pures, sans React : le catalogue et sa garde vivent ici, le rendu
 * animé dans `media-text-animation.tsx`. Même contrat que les styles
 * (`edit-text-style.ts`) : `null` = immobile, le rendu d'origine, et le
 * serveur borne la même liste (`MEDIA_TEXT_ANIMATION_VALUES` côté API,
 * migration `0082`).
 */
export const TEXT_ANIMATION_PRESETS = [
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'pop', label: 'Pop' },
  { id: 'jump', label: 'Jump' },
  { id: 'step-by-step', label: 'Step by Step' },
  { id: 'step-fade', label: 'Step Fade' },
  { id: 'fade', label: 'Fade' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'float', label: 'Float' },
  { id: 'hop', label: 'Hop' },
  { id: 'reveal', label: 'Reveal' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'flicker', label: 'Flicker' },
  { id: 'karaoke-screen', label: 'Karaoke Screen' },
  { id: 'emphasize', label: 'Emphasize' },
  { id: 'drift-up', label: 'Drift Up' },
  { id: 'loud', label: 'Loud' },
  // Tuile entre Loud et Fall sur la capture, saisie en plein vol : l'entrée
  // symétrique de Slide Right, confirmée par le catalogue public d'Edits.
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'fall', label: 'Fall' },
  { id: 'headline', label: 'Headline' },
  { id: 'slide-up', label: 'Slide Up' },
] as const;

export type TextAnimationId = (typeof TEXT_ANIMATION_PRESETS)[number]['id'];

/** Tous les identifiants connus, dans l'ordre du panneau. */
export const TEXT_ANIMATION_VALUES: readonly TextAnimationId[] =
  TEXT_ANIMATION_PRESETS.map((preset) => preset.id);

/**
 * Bornes de la durée d'animation réglable dans l'éditeur, en millisecondes.
 * En dessous, l'entrée est trop rapide pour être vue ; au-delà, elle traîne
 * sur un clip court. Le serveur borne plus large (60 s), pour ne pas refuser
 * une valeur venue d'un autre client.
 */
export const MIN_TEXT_ANIMATION_DURATION_MS = 200;
export const MAX_TEXT_ANIMATION_DURATION_MS = 5000;
export const TEXT_ANIMATION_DURATION_STEP_MS = 100;
/** Durée minimale d'une fenêtre de texte : en dessous, rien ne se lit. */
export const MIN_TEXT_WINDOW_MS = 300;

/** L'animation reçue est-elle un preset connu ? */
export function isKnownTextAnimation(
  value: string | null | undefined,
): value is TextAnimationId {
  return (
    typeof value === 'string' &&
    (TEXT_ANIMATION_VALUES as readonly string[]).includes(value)
  );
}

/** Libellé d'une animation, pour les tuiles et les lecteurs d'écran. */
export function textAnimationLabel(animation: string | null | undefined): string {
  if (!isKnownTextAnimation(animation)) {
    return fr.social.editStyleNone;
  }
  return TEXT_ANIMATION_PRESETS.find((preset) => preset.id === animation)?.label ?? animation;
}
