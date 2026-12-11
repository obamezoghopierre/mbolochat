import { fr } from '@/i18n/fr';

/**
 * Effets du texte incrusté : les presets du panneau Effets de l'éditeur
 * vidéo, dans l'ordre de la capture Instagram (Hard Shadow, Block Offset,
 * Neon, Halo, Shimmer, Digital, Dreamy, Pixel, Sparkle, 3D Offset, Black
 * Offset, Knockout, Twinkle, Stop Motion).
 *
 * Règles pures, sans React ni couleur de thème : une recette décrit des
 * **copies** du texte (décalages en fraction de la taille, opacité, rôle de
 * couleur) que le rendu empile derrière les glyphes — même mécanisme que le
 * contour et l'ombre de `media-text-overlay.tsx`, généralisé. Les rôles se
 * résolvent au rendu : `fill` = couleur du texte, `contrast` = couleur qui
 * s'en détache, `shadow` = ombre sombre, `white` = blanc franc.
 *
 * Même contrat que les styles : `null` = aucun effet, et le serveur borne
 * la même liste (`MEDIA_TEXT_EFFECT_VALUES` côté API, migration `0082`).
 * Les effets lumineux sont des approximations par copies translucides —
 * React Native ne floute pas un `Text`.
 */

/** Rôle de couleur d'une copie d'effet. */
export type TextEffectCopyRole = 'fill' | 'contrast' | 'shadow' | 'white';

/** Une copie du texte derrière les glyphes, en fractions de la taille. */
export interface TextEffectCopy {
  dx: number;
  dy: number;
  alpha: number;
  role: TextEffectCopyRole;
}

/** Ce que le rendu doit dessiner pour un effet, au-delà du texte lui-même. */
export interface TextEffectRecipe {
  /** Copies empilées derrière les glyphes, dans l'ordre de dessin. */
  copies: readonly TextEffectCopy[];
  /** Cœur blanc incandescent (néon) : les glyphes passent au blanc. */
  coreWhite?: boolean;
  /** Texte creux : seuls les contours portent la couleur (knockout). */
  mainTransparent?: boolean;
  /** Oscillation d'opacité des copies, en millisecondes (shimmer, twinkle). */
  pulsePeriodMs?: number;
  /** Le bloc saute par petits pas (stop motion, digital). */
  jitter?: boolean;
  /** Petites étincelles animées autour du bloc (sparkle, twinkle). */
  sparkles?: boolean;
}

/** Anneau de copies autour du texte, à `radius` (× taille) dans 8 directions. */
function ring(radius: number, alpha: number, role: TextEffectCopyRole): TextEffectCopy[] {
  const diagonal = radius * Math.SQRT1_2;
  return [
    { dx: radius, dy: 0, alpha, role },
    { dx: -radius, dy: 0, alpha, role },
    { dx: 0, dy: radius, alpha, role },
    { dx: 0, dy: -radius, alpha, role },
    { dx: diagonal, dy: diagonal, alpha, role },
    { dx: diagonal, dy: -diagonal, alpha, role },
    { dx: -diagonal, dy: diagonal, alpha, role },
    { dx: -diagonal, dy: -diagonal, alpha, role },
  ];
}

export interface TextEffectPreset {
  id: string;
  label: string;
  /** Couleur d'aperçu de la tuile, celle de la capture. */
  previewHex: string;
  recipe: TextEffectRecipe;
}

export const TEXT_EFFECT_PRESETS: readonly TextEffectPreset[] = [
  {
    id: 'hard-shadow',
    label: 'Hard Shadow',
    previewHex: '#F81C6E',
    recipe: { copies: [{ dx: 0.09, dy: 0.09, alpha: 1, role: 'shadow' }] },
  },
  {
    id: 'block-offset',
    label: 'Block Offset',
    previewHex: '#FFFFFF',
    recipe: {
      copies: [
        { dx: 0.16, dy: 0.16, alpha: 1, role: 'shadow' },
        { dx: 0.08, dy: 0.08, alpha: 1, role: 'shadow' },
      ],
    },
  },
  {
    id: 'neon',
    label: 'Neon',
    previewHex: '#B26BFF',
    recipe: {
      copies: [...ring(0.11, 0.28, 'fill'), ...ring(0.055, 0.55, 'fill')],
      coreWhite: true,
    },
  },
  {
    id: 'halo',
    label: 'Halo',
    previewHex: '#FFE04D',
    recipe: { copies: [...ring(0.14, 0.18, 'fill'), ...ring(0.07, 0.4, 'fill')] },
  },
  {
    id: 'shimmer',
    label: 'Shimmer',
    previewHex: '#FF3DF0',
    recipe: {
      copies: [...ring(0.1, 0.3, 'fill'), ...ring(0.05, 0.5, 'fill')],
      pulsePeriodMs: 1600,
    },
  },
  {
    id: 'digital',
    label: 'Digital',
    previewHex: '#B46BFF',
    recipe: {
      copies: [
        { dx: 0.06, dy: 0, alpha: 0.6, role: 'fill' },
        { dx: -0.06, dy: 0, alpha: 0.6, role: 'contrast' },
        { dx: 0, dy: 0.05, alpha: 0.35, role: 'fill' },
      ],
      jitter: true,
    },
  },
  {
    id: 'dreamy',
    label: 'Dreamy',
    previewHex: '#FF4D7E',
    recipe: { copies: [...ring(0.18, 0.2, 'fill'), ...ring(0.09, 0.45, 'fill')] },
  },
  {
    id: 'pixel',
    label: 'Pixel',
    previewHex: '#FF8A1E',
    recipe: { copies: [{ dx: 0.07, dy: 0.07, alpha: 1, role: 'shadow' }] },
  },
  {
    id: 'sparkle',
    label: 'Sparkle',
    previewHex: '#FFFFFF',
    recipe: {
      copies: [...ring(0.08, 0.35, 'fill')],
      pulsePeriodMs: 1200,
      sparkles: true,
    },
  },
  {
    id: '3d-offset',
    label: '3D Offset',
    previewHex: '#FF236B',
    recipe: {
      copies: [
        { dx: 0.05, dy: 0.05, alpha: 0.85, role: 'fill' },
        { dx: 0.1, dy: 0.1, alpha: 0.65, role: 'fill' },
        { dx: 0.15, dy: 0.15, alpha: 0.45, role: 'fill' },
        { dx: 0.2, dy: 0.2, alpha: 0.25, role: 'fill' },
      ],
    },
  },
  {
    id: 'black-offset',
    label: 'Black Offset',
    previewHex: '#FF3DF0',
    recipe: { copies: [{ dx: 0.07, dy: 0.07, alpha: 1, role: 'shadow' }] },
  },
  {
    id: 'knockout',
    label: 'Knockout',
    previewHex: '#2EE66B',
    recipe: { copies: ring(0.045, 1, 'fill'), mainTransparent: true },
  },
  {
    id: 'twinkle',
    label: 'Twinkle',
    previewHex: '#A06BFF',
    recipe: {
      copies: [...ring(0.12, 0.22, 'fill'), ...ring(0.06, 0.45, 'fill')],
      pulsePeriodMs: 900,
      sparkles: true,
    },
  },
  {
    id: 'stop-motion',
    label: 'Stop Motion',
    previewHex: '#FF7A1A',
    recipe: {
      copies: [{ dx: 0.06, dy: 0.06, alpha: 0.9, role: 'shadow' }],
      jitter: true,
    },
  },
] as const;

export type TextEffectId = (typeof TEXT_EFFECT_PRESETS)[number]['id'];

/** Tous les identifiants connus, dans l'ordre du panneau. */
export const TEXT_EFFECT_VALUES: readonly TextEffectId[] = TEXT_EFFECT_PRESETS.map(
  (preset) => preset.id,
);

/** L'effet reçu est-il un preset connu ? */
export function isKnownTextEffect(value: string | null | undefined): value is TextEffectId {
  return (
    typeof value === 'string' &&
    (TEXT_EFFECT_VALUES as readonly string[]).includes(value)
  );
}

/** Recette d'un effet, ou `null` s'il est inconnu (aucun effet). */
export function textEffectRecipe(
  effect: string | null | undefined,
): TextEffectRecipe | null {
  if (!isKnownTextEffect(effect)) {
    return null;
  }
  return TEXT_EFFECT_PRESETS.find((preset) => preset.id === effect)?.recipe ?? null;
}

/** Libellé d'un effet, pour les tuiles et les lecteurs d'écran. */
export function textEffectLabel(effect: string | null | undefined): string {
  if (!isKnownTextEffect(effect)) {
    return fr.social.editStyleNone;
  }
  return TEXT_EFFECT_PRESETS.find((preset) => preset.id === effect)?.label ?? effect;
}
