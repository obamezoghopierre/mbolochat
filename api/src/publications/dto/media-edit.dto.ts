import { IsIn, IsInt, IsObject, IsOptional, Max, MaxLength, Min } from 'class-validator';

/**
 * Composition d'un média dans un carrousel : cadrage, rotation, couverture.
 *
 * Les valeurs sont des **fractions du média d'origine** (0–1), pas des pixels :
 * le client les rejoue à l'identique en aperçu et dans le fil, quel que soit
 * l'écran. Elles sont stockées telles quelles dans `publication_media` (voir
 * `MediaCrop` au schéma) — c'est le seul moyen pour que ce qui est montré à
 * l'édition soit exactement ce qui est publié.
 *
 * Bornes alignées sur les contraintes `CHECK` de la migration `0070` : le
 * serveur refuse en 400 ce que la base refuserait de toute façon.
 */
export const MIN_MEDIA_CROP = 0.0001;
/** Texte alternatif par média : borne courante (Instagram : 100 caractères). */
export const MAX_ALT_TEXT_LENGTH = 1000;

const ROTATIONS = [0, 90, 180, 270] as const;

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
}

/** Rotation par défaut d'un média jamais tourné. */
export const DEFAULT_ROTATION = 0;

/** Composition validée et normalisée, prête à être stockée. */
export interface MediaEdit {
  crop: { x: number; y: number; w: number; h: number } | null;
  rotation: 0 | 90 | 180 | 270;
  altText: string | null;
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
    return {
      ok: true,
      value: { crop: null, rotation: DEFAULT_ROTATION, altText: null },
    };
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
    },
  };
}