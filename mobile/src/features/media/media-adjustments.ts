import type { MediaAdjustments } from '@/lib/types';

import type { MediaFilterLayer } from './media-filter';

/**
 * Réglages photo d'un média, **même contrat que les filtres**.
 *
 * Le fichier n'est jamais retraité : chaque curseur se traduit par une pile de
 * calques colorés fusionnés par-dessus le média (`mixBlendMode`), exactement
 * comme `media-filter.tsx`. Ce module est pur — ni React Native ni module natif
 * — pour rester testable sous Node : c'est lui qui décide de ce qui sera publié.
 *
 * Ce que ce modèle ne sait pas faire : `structure`, `netteté`, `hautes
 * lumières` et `ombres` demandent un traitement par pixel (retraitement serveur
 * ou shader). Instagram les propose ; ici, ils restent hors du modèle
 * déclaratif et ne sont pas annoncés dans l'interface.
 */

/** Champs de réglage, dans l'ordre où l'éditeur les présente. */
export const ADJUSTMENT_FIELDS = [
  'brightness',
  'contrast',
  'saturation',
  'warmth',
  'fade',
  'vignette',
] as const;

export type AdjustmentField = (typeof ADJUSTMENT_FIELDS)[number];

export const ADJUSTMENT_MIN = -100;
export const ADJUSTMENT_MAX = 100;

/**
 * Catalogue des curseurs. `labelKey` pointe une entrée de `fr.social` ; la
 * vignette décrit une intensité (0–100) et non un écart signé, comme dans
 * Instagram.
 */
export interface AdjustmentSpec {
  key: AdjustmentField;
  labelKey: string;
  min: number;
  max: number;
}

export const ADJUSTMENT_SPECS: readonly AdjustmentSpec[] = [
  { key: 'brightness', labelKey: 'adjustBrightness', min: ADJUSTMENT_MIN, max: ADJUSTMENT_MAX },
  { key: 'contrast', labelKey: 'adjustContrast', min: ADJUSTMENT_MIN, max: ADJUSTMENT_MAX },
  { key: 'saturation', labelKey: 'adjustSaturation', min: ADJUSTMENT_MIN, max: ADJUSTMENT_MAX },
  { key: 'warmth', labelKey: 'adjustWarmth', min: ADJUSTMENT_MIN, max: ADJUSTMENT_MAX },
  { key: 'fade', labelKey: 'adjustFade', min: ADJUSTMENT_MIN, max: ADJUSTMENT_MAX },
  { key: 'vignette', labelKey: 'adjustVignette', min: 0, max: ADJUSTMENT_MAX },
];

/** Aucun réglage : le rendu brut, ce que porte un média jamais touché. */
export const NEUTRAL_ADJUSTMENTS: MediaAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  vignette: 0,
};

/** Ramène une valeur dans l'intervalle d'un curseur, en entier. */
export function clampAdjustment(key: AdjustmentField, value: number): number {
  const spec = ADJUSTMENT_SPECS.find((entry) => entry.key === key);
  if (!spec || !Number.isFinite(value)) {
    return 0;
  }
  return Math.round(Math.min(spec.max, Math.max(spec.min, value)));
}

/**
 * Complète des réglages partiels (ce que renvoie l'API pour une vieille
 * publication) en réglages complets, bornés. Jamais `null` : l'éditeur travaille
 * toujours sur six curseurs, et `hasAdjustments` dit s'ils ont un effet.
 */
export function normalizeAdjustments(
  input: Partial<MediaAdjustments> | null | undefined,
): MediaAdjustments {
  const result: MediaAdjustments = { ...NEUTRAL_ADJUSTMENTS };
  if (!input) {
    return result;
  }
  for (const field of ADJUSTMENT_FIELDS) {
    const raw = input[field];
    if (raw === undefined || raw === null) {
      continue;
    }
    result[field] = clampAdjustment(field, raw);
  }
  return result;
}

/** Au moins un curseur a-t-il un effet ? */
export function hasAdjustments(
  input: Partial<MediaAdjustments> | null | undefined,
): boolean {
  if (!input) {
    return false;
  }
  return ADJUSTMENT_FIELDS.some((field) => (input[field] ?? 0) !== 0);
}

/** Deux jeux de réglages sont-ils équivalents ? */
export function adjustmentsEqual(
  a: Partial<MediaAdjustments> | null | undefined,
  b: Partial<MediaAdjustments> | null | undefined,
): boolean {
  return ADJUSTMENT_FIELDS.every((field) => (a?.[field] ?? 0) === (b?.[field] ?? 0));
}

/** Nombre de curseurs réellement modifiés, pour le badge de l'onglet. */
export function adjustmentCount(input: Partial<MediaAdjustments> | null | undefined): number {
  if (!input) {
    return 0;
  }
  return ADJUSTMENT_FIELDS.filter((field) => (input[field] ?? 0) !== 0).length;
}

function layer(
  color: string,
  opacity: number,
  blend: MediaFilterLayer['blend'],
  fallback?: { color: string; opacity: number },
): MediaFilterLayer {
  return { color, opacity: Math.min(1, Math.max(0, opacity)), blend, fallback };
}

/**
 * Pile de calques d'un jeu de réglages, la vignette exceptée (elle se dessine
 * en dégradé radial, voir `media-adjustments.tsx`).
 *
 * L'ordre compte : luminosité, puis contraste, puis couleur. Chaque effet est
 * une **approximation par fusion de calques**, pas une courbe par pixel — c'est
 * la limite assumée du modèle déclaratif, et elle est identique à l'aperçu et
 * au fil puisque les deux passent par cette fonction.
 */
export function adjustmentLayers(
  input: Partial<MediaAdjustments> | null | undefined,
): MediaFilterLayer[] {
  const value = normalizeAdjustments(input);
  const layers: MediaFilterLayer[] = [];

  // Luminosité : un voile blanc qui éclaircit, un voile noir qui assombrit.
  const brightness = value.brightness / 100;
  if (brightness > 0) {
    layers.push(
      layer('#FFFFFF', 0.45 * brightness, 'screen', {
        color: '#FFFFFF',
        opacity: 0.1 * brightness,
      }),
    );
  } else if (brightness < 0) {
    layers.push(
      layer('#000000', 0.5 * -brightness, 'multiply', {
        color: '#000000',
        opacity: 0.12 * -brightness,
      }),
    );
  }

  // Contraste : on creuse les ombres et on pousse les hautes lumières en même
  // temps ; en négatif, on délavé les deux avec un voile clair.
  const contrast = value.contrast / 100;
  if (contrast > 0) {
    layers.push(
      layer('#000000', 0.3 * contrast, 'overlay', {
        color: '#000000',
        opacity: 0.06 * contrast,
      }),
      layer('#FFFFFF', 0.28 * contrast, 'overlay', {
        color: '#FFFFFF',
        opacity: 0.05 * contrast,
      }),
    );
  } else if (contrast < 0) {
    layers.push(
      layer('#8C93A3', 0.2 * -contrast, 'screen', {
        color: '#8C93A3',
        opacity: 0.07 * -contrast,
      }),
    );
  }

  // Saturation : la fusion `saturation` prend la saturation du calque et garde
  // teinte et luminosité du média, donc aucun virage de couleur.
  const saturation = value.saturation / 100;
  if (saturation > 0) {
    layers.push(
      layer('#FF2D2D', 0.4 * saturation, 'saturation', {
        color: '#FF7A3C',
        opacity: 0.05 * saturation,
      }),
    );
  } else if (saturation < 0) {
    layers.push(
      layer('#808080', 0.75 * -saturation, 'saturation', {
        color: '#6B7078',
        opacity: 0.16 * -saturation,
      }),
    );
  }

  // Chaleur : orange vers le chaud, bleu vers le froid.
  const warmth = value.warmth / 100;
  if (warmth > 0) {
    layers.push(
      layer('#FF8A3C', 0.32 * warmth, 'soft-light', {
        color: '#FF8A3C',
        opacity: 0.06 * warmth,
      }),
    );
  } else if (warmth < 0) {
    layers.push(
      layer('#3C7BFF', 0.32 * -warmth, 'soft-light', {
        color: '#3C7BFF',
        opacity: 0.06 * -warmth,
      }),
    );
  }

  // Fondu : le voile laiteux d'Instagram — les noirs remontent, l'image
  // s'adoucit. En négatif, on referme les noirs.
  const fade = value.fade / 100;
  if (fade > 0) {
    layers.push(
      layer('#FFFFFF', 0.2 * fade, 'screen', {
        color: '#FFFFFF',
        opacity: 0.08 * fade,
      }),
      layer('#9AA0A6', 0.12 * fade, 'lighten', {
        color: '#9AA0A6',
        opacity: 0.05 * fade,
      }),
    );
  } else if (fade < 0) {
    layers.push(
      layer('#0A0A0C', 0.16 * -fade, 'soft-light', {
        color: '#000000',
        opacity: 0.06 * -fade,
      }),
    );
  }

  return layers;
}

/** Force de la vignette, 0–1 : 0 = pas de dégradé du tout. */
export function vignetteStrength(
  input: Partial<MediaAdjustments> | null | undefined,
): number {
  return Math.min(1, Math.max(0, (input?.vignette ?? 0) / 100));
}
