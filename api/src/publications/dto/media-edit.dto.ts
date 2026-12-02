import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import type { MediaAdjustments } from '../../db/schema.js';

/**
 * Composition d'un média dans un carrousel : cadrage, rotation, couverture,
 * miroir et réglages photo.
 *
 * Les valeurs sont des **fractions du média d'origine** (0–1), pas des pixels :
 * le client les rejoue à l'identique en aperçu et dans le fil, quel que soit
 * l'écran. Elles sont stockées telles quelles dans `publication_media` (voir
 * `MediaCrop` et `MediaAdjustments` au schéma) — c'est le seul moyen pour que
 * ce qui est montré à l'édition soit exactement ce qui est publié.
 *
 * Bornes alignées sur les contraintes `CHECK` de la migration `0070` (cadrage,
 * rotation) et `0071` (réglages) : le serveur refuse en 400 ce que la base
 * refuserait de toute façon.
 */
export const MIN_MEDIA_CROP = 0.0001;
/** Texte alternatif par média : borne courante (Instagram : 100 caractères). */
export const MAX_ALT_TEXT_LENGTH = 1000;
/** Bornes d'un curseur de réglage photo, en pourcentage. */
export const ADJUSTMENT_MIN = -100;
export const ADJUSTMENT_MAX = 100;

const ROTATIONS = [0, 90, 180, 270] as const;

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

export class MediaCropDto {
  @Min(0, { message: 'Le cadrage doit rester dans le média.' })
  @Max(1, { message: 'Le cadrage doit rester dans le média.' })
  x!: number;

  @Min(0, { message: 'Le cadrage doit rester dans le média.' })
  @Max(1, { message: 'Le cadrage doit rester dans le média.' })
  y!: number;

  @Min(MIN_MEDIA_CROP, { message: 'La largeur du cadrage doit être positive.' })
  @Max(1, { message: 'Le cadrage doit rester dans le média.' })
  w!: number;

  @Min(MIN_MEDIA_CROP, { message: 'La hauteur du cadrage doit être positive.' })
  @Max(1, { message: 'Le cadrage doit rester dans le média.' })
  h!: number;
}

/**
 * Réglages photo d'un média, en pourcentage. Tous facultatifs : un champ absent
 * vaut 0 (aucun effet), ce qui permet d'envoyer seulement les curseurs touchés.
 */
export class MediaAdjustmentsDto {
  @IsOptional()
  @IsInt({ message: 'La luminosité doit être un entier.' })
  @Min(ADJUSTMENT_MIN)
  @Max(ADJUSTMENT_MAX)
  brightness?: number;

  @IsOptional()
  @IsInt({ message: 'Le contraste doit être un entier.' })
  @Min(ADJUSTMENT_MIN)
  @Max(ADJUSTMENT_MAX)
  contrast?: number;

  @IsOptional()
  @IsInt({ message: 'La saturation doit être un entier.' })
  @Min(ADJUSTMENT_MIN)
  @Max(ADJUSTMENT_MAX)
  saturation?: number;

  @IsOptional()
  @IsInt({ message: 'La chaleur doit être un entier.' })
  @Min(ADJUSTMENT_MIN)
  @Max(ADJUSTMENT_MAX)
  warmth?: number;

  @IsOptional()
  @IsInt({ message: 'Le fondu doit être un entier.' })
  @Min(ADJUSTMENT_MIN)
  @Max(ADJUSTMENT_MAX)
  fade?: number;

  /**
   * Vignette : elle ne fait qu'assombrir les bords, donc jamais en négatif.
   */
  @IsOptional()
  @IsInt({ message: 'La vignette doit être un entier.' })
  @Min(0)
  @Max(ADJUSTMENT_MAX)
  vignette?: number;
}

/**
 * Paramètres de composition d'un média, aligné sur `assetIds` par index.
 *
 * Un média sans entrée garde son rendu brut (comportement historique) : le
 * client n'envoie que ce qu'il a réellement modifié.
 */
export class MediaEditDto {
  @IsOptional()
  @IsObject({ message: 'Le cadrage doit être un objet.' })
  crop?: MediaCropDto | null;

  @IsOptional()
  @IsIn(ROTATIONS, { message: 'La rotation doit valoir 0, 90, 180 ou 270.' })
  @IsInt({ message: 'La rotation doit être un entier.' })
  rotation?: (typeof ROTATIONS)[number];

  @IsOptional()
  @MaxLength(MAX_ALT_TEXT_LENGTH, {
    message: `Le texte alternatif ne peut pas dépasser ${MAX_ALT_TEXT_LENGTH} caractères.`,
  })
  altText?: string | null;

  /**
   * Réglages photo. `Type` + `ValidateNested` sont nécessaires : sans eux, le
   * `whitelist` du pipe global supprimerait l'objet imbriqué et les réglages
   * seraient silencieusement perdus.
   */
  @IsOptional()
  @IsObject({ message: 'Les réglages doivent être un objet.' })
  @ValidateNested()
  @Type(() => MediaAdjustmentsDto)
  adjustments?: MediaAdjustmentsDto | null;

  /** Miroir horizontal, appliqué par-dessus la rotation. */
  @IsOptional()
  @IsBoolean({ message: 'Le miroir doit être un booléen.' })
  mirrored?: boolean;
}

/** Rotation par défaut d'un média jamais tourné. */
export const DEFAULT_ROTATION = 0;

/** Composition validée et normalisée, prête à être stockée. */
export interface MediaEdit {
  crop: { x: number; y: number; w: number; h: number } | null;
  rotation: 0 | 90 | 180 | 270;
  altText: string | null;
  adjustments: MediaAdjustments | null;
  mirrored: boolean;
}

/** Composition d'un média jamais touché : rendu brut, rien à stocker. */
export function pristineMediaEdit(): MediaEdit {
  return {
    crop: null,
    rotation: DEFAULT_ROTATION,
    altText: null,
    adjustments: null,
    mirrored: false,
  };
}

/**
 * Normalise les réglages : entiers, bornés, `vignette` jamais négative, et
 * **tous à zéro vaut `null`** — un client qui renvoie six curseurs à zéro ne
 * doit pas créer une composition « réglée » là où il n'y a rien à rejouer.
 */
export function normalizeAdjustments(
  input: MediaAdjustmentsDto | null | undefined,
): MediaAdjustments | null {
  if (!input) {
    return null;
  }
  const result: MediaAdjustments = {
    brightness: 0,
    contrast: 0,
    saturation: 0,
    warmth: 0,
    fade: 0,
    vignette: 0,
  };
  let touched = false;
  for (const field of ADJUSTMENT_FIELDS) {
    const raw = input[field];
    if (raw === undefined || raw === null || !Number.isFinite(raw)) {
      continue;
    }
    const rounded = Math.round(Math.min(ADJUSTMENT_MAX, Math.max(ADJUSTMENT_MIN, raw)));
    const value = field === 'vignette' ? Math.max(0, rounded) : rounded;
    result[field] = value;
    touched = touched || value !== 0;
  }
  return touched ? result : null;
}

/**
 * Vérifie les bornes qu'un décorateur ne peut pas exprimer (le cadrage doit
 * tenir dans le média : `x + w` et `y + h` ne dépassent pas 1) puis normalise.
 * Retourne le message d'erreur, ou la composition prête pour la base.
 */
export function normalizeMediaEdit(
  edit: MediaEditDto | undefined,
): { ok: true; value: MediaEdit } | { ok: false; message: string } {
  if (!edit) {
    return { ok: true, value: pristineMediaEdit() };
  }
  let crop: MediaEdit['crop'] = null;
  if (edit.crop) {
    const { x, y, w, h } = edit.crop;
    if (![x, y, w, h].every((value) => Number.isFinite(value))) {
      return { ok: false, message: 'Le cadrage contient une valeur invalide.' };
    }
    if (x + w > 1 + MIN_MEDIA_CROP || y + h > 1 + MIN_MEDIA_CROP) {
      return {
        ok: false,
        message: 'Le cadrage dépasse le média.',
      };
    }
    crop = { x, y, w, h };
  }
  // Le texte alternatif vide vaut absence : le client ne doit pas stocker ''.
  const altText = edit.altText?.trim() ? edit.altText.trim() : null;
  return {
    ok: true,
    value: {
      crop,
      rotation: edit.rotation ?? DEFAULT_ROTATION,
      altText,
      adjustments: normalizeAdjustments(edit.adjustments),
      mirrored: edit.mirrored === true,
    },
  };
}
