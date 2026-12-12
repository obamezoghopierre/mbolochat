import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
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
/**
 * Texte incrusté par média (outil « Texte » de l'éditeur). La borne est celle de
 * la migration `0072` : six lignes de 300 caractères n'ont plus de sens sur une
 * image, et la base refuserait de toute façon.
 */
export const MAX_MEDIA_TEXT_LENGTH = 300;
/** Six lignes au maximum : au-delà, le texte dépasse la hauteur du média. */
export const MAX_MEDIA_TEXT_LINES = 6;
/**
 * Taille du texte incrusté, en fraction de la largeur du média. Bornes alignées
 * sur la contrainte `CHECK` de la migration `0073` : plus petit, le texte n'est
 * plus lisible ; plus grand, il déborde du média.
 */
export const MIN_MEDIA_TEXT_SCALE = 0.02;
export const MAX_MEDIA_TEXT_SCALE = 0.3;
/**
 * Police du texte incrusté : identifiant court du catalogue de l'éditeur. Même
 * forme que la contrainte `CHECK` de la migration `0074`.
 */
export const MAX_MEDIA_TEXT_FONT_LENGTH = 24;
export const MEDIA_TEXT_FONT_PATTERN = /^[a-z0-9-]{1,24}$/;
/**
 * Couleur du texte incrusté : `#rrggbb`, comme la contrainte `CHECK` de la
 * migration `0075`. Le blanc est la couleur par défaut (rien à stocker).
 *
 * La saisie accepte les majuscules (`#FF3B5C`) : la normalisation les passe en
 * minuscules avant l'enregistrement, et refuser une casse différente serait
 * hostile pour un client qui n'a rien fait de faux.
 */
export const MEDIA_TEXT_COLOR_PATTERN = /^#[0-9a-f]{6}$/;
export const MEDIA_TEXT_COLOR_INPUT_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_MEDIA_TEXT_COLOR = '#ffffff';

/**
 * Styles du texte incrusté, ceux du cycle du bouton « A » (migration `0076`).
 * L'ordre n'a pas d'importance ici : c'est le client qui décide du cran
 * suivant ; le serveur vérifie seulement que le style existe.
 */
export const MEDIA_TEXT_STYLE_VALUES = [
  'background',
  'background-soft',
  'outline',
  'shadow',
] as const;
/**
 * Animations du texte incrusté (panneau Animation de l'éditeur vidéo,
 * migration `0082`) : les identifiants du catalogue, dans l'ordre du
 * panneau. Le serveur vérifie seulement que l'animation existe.
 */
export const MEDIA_TEXT_ANIMATION_VALUES = [
  'typewriter',
  'pop',
  'jump',
  'step-by-step',
  'step-fade',
  'fade',
  'zoom',
  'float',
  'hop',
  'reveal',
  'slide-right',
  'flicker',
  'karaoke-screen',
  'emphasize',
  'drift-up',
  'loud',
  'slide-left',
  'fall',
  'headline',
  'slide-up',
] as const;
/**
 * Effets du texte incrusté (panneau Effets, migration `0082`) : même
 * contrat que les animations, autre catalogue.
 */
export const MEDIA_TEXT_EFFECT_VALUES = [
  'hard-shadow',
  'block-offset',
  'neon',
  'halo',
  'shimmer',
  'digital',
  'dreamy',
  'pixel',
  'sparkle',
  '3d-offset',
  'black-offset',
  'knockout',
  'twinkle',
  'stop-motion',
] as const;
/**
 * Alignements du texte incrusté : le même triplet que les posts texte et les
 * cartes texte de carrousel (`text_align` des uns, `align` des autres).
 * `center` vaut absence : c'est le rendu d'avant ce champ.
 */
export const MEDIA_TEXT_ALIGN_VALUES = ['left', 'center', 'right'] as const;
/**
 * Durée de l'animation du texte incrusté, en millisecondes. En dessous de
 * 200 ms l'animation est invisible ; au-delà d'une minute elle n'a plus de
 * sens sur une vidéo courte. Mêmes bornes que la contrainte `CHECK` de la
 * migration `0083`.
 */
export const MIN_MEDIA_TEXT_ANIMATION_DURATION_MS = 200;
export const MAX_MEDIA_TEXT_ANIMATION_DURATION_MS = 60000;
/**
 * Centre du texte sur le média, en fractions du cadre : 0–1 sur chaque axe,
 * 0,5 = centré. Mêmes bornes que la contrainte `CHECK` de la migration `0077`.
 * Le centre d'origine (0,5 / 0,5) vaut absence : rien à stocker.
 */
export const MIN_MEDIA_TEXT_CENTER = 0;
export const MAX_MEDIA_TEXT_CENTER = 1;
export const DEFAULT_MEDIA_TEXT_CENTER = 0.5;
/**
 * Rotation du texte, en degrés. Un tour complet ne dit rien : on borne à
 * −180–180, arrondi au dixième — un doigt ne fait pas mieux.
 */
export const MIN_MEDIA_TEXT_ROTATION = -180;
export const MAX_MEDIA_TEXT_ROTATION = 180;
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
   * Texte incrusté sur le média, dessiné par-dessus à l'aperçu comme dans le
   * fil. Facultatif et nullable : `null` ou vide vaut « aucun texte ».
   */
  @IsOptional()
  @MaxLength(MAX_MEDIA_TEXT_LENGTH, {
    message: `Le texte du média ne peut pas dépasser ${MAX_MEDIA_TEXT_LENGTH} caractères.`,
  })
  text?: string | null;

  /**
   * Taille du texte incrusté, en fraction de la largeur du média (barre de
   * redimensionnement de l'éditeur). Absente ou `null` = taille par défaut.
   */
  @IsOptional()
  @Min(MIN_MEDIA_TEXT_SCALE, {
    message: `Le texte du média ne peut pas être plus petit que ${MIN_MEDIA_TEXT_SCALE}.`,
  })
  @Max(MAX_MEDIA_TEXT_SCALE, {
    message: `Le texte du média ne peut pas être plus grand que ${MAX_MEDIA_TEXT_SCALE}.`,
  })
  textScale?: number | null;

  /**
   * Police du texte incrusté : identifiant du catalogue de l'éditeur
   * (`classic`, `signature`…). Absent ou `null` = police par défaut.
   */
  @IsOptional()
  @MaxLength(MAX_MEDIA_TEXT_FONT_LENGTH, {
    message: 'La police du texte n’est pas une police connue.',
  })
  @Matches(MEDIA_TEXT_FONT_PATTERN, {
    message: 'La police du texte n’est pas une police connue.',
  })
  textFont?: string | null;

  /**
   * Couleur du texte incrusté, en `#rrggbb`. Absente ou `null` = blanc.
   */
  @IsOptional()
  @Matches(MEDIA_TEXT_COLOR_INPUT_PATTERN, {
    message: 'La couleur du texte n’est pas une couleur hexadécimale.',
  })
  textColor?: string | null;
  /**
   * Style du texte incrusté (bouton « A ») : `background`, `background-soft`,
   * `outline` ou `shadow`. Absent = texte nu.
   */
  @IsOptional()
  @IsIn(MEDIA_TEXT_STYLE_VALUES, {
    message: 'Le style du texte n’est pas un style connu.',
  })
  textStyle?: string | null;

  /**
   * Animation du texte incrusté (panneau Animation). Absente = immobile.
   */
  @IsOptional()
  @IsIn(MEDIA_TEXT_ANIMATION_VALUES, {
    message: 'L’animation du texte n’est pas une animation connue.',
  })
  textAnimation?: string | null;

  /**
   * Effet du texte incrusté (panneau Effets). Absent = aucun effet.
   */
  @IsOptional()
  @IsIn(MEDIA_TEXT_EFFECT_VALUES, {
    message: 'L’effet du texte n’est pas un effet connu.',
  })
  textEffect?: string | null;

  /**
   * Alignement du texte incrusté : `left`, `center` ou `right`. Absent =
   * centré.
   */
  @IsOptional()
  @IsIn(MEDIA_TEXT_ALIGN_VALUES, {
    message: 'L’alignement du texte n’est pas un alignement connu.',
  })
  textAlign?: string | null;

  /**
   * Fenêtre d'affichage du texte, en millisecondes du média. Les deux bornes
   * vont ensemble ; `null` sur les deux = texte visible sur tout le média.
   */
  @IsOptional()
  @IsInt({ message: 'Le début du texte doit être un entier.' })
  @Min(0, { message: 'Le début du texte doit être positif.' })
  textStartMs?: number | null;

  @IsOptional()
  @IsInt({ message: 'La fin du texte doit être un entier.' })
  @Min(0, { message: 'La fin du texte doit être positive.' })
  textEndMs?: number | null;

  /**
   * Durée de l'animation, en millisecondes. Absente = rythme propre au preset.
   */
  @IsOptional()
  @IsInt({ message: 'La durée de l’animation doit être un entier.' })
  @Min(MIN_MEDIA_TEXT_ANIMATION_DURATION_MS, {
    message: `La durée de l’animation ne peut pas être inférieure à ${MIN_MEDIA_TEXT_ANIMATION_DURATION_MS} ms.`,
  })
  @Max(MAX_MEDIA_TEXT_ANIMATION_DURATION_MS, {
    message: `La durée de l’animation ne peut pas dépasser ${MAX_MEDIA_TEXT_ANIMATION_DURATION_MS} ms.`,
  })
  textAnimationDurationMs?: number | null;

  /**
   * Animation jouée en boucle pendant la fenêtre du texte. Absente = une fois.
   */
  @IsOptional()
  @IsBoolean({ message: 'La boucle de l’animation doit être un booléen.' })
  textAnimationLoop?: boolean;

  /**
   * Centre du texte sur le média, en fractions du cadre : `textX` sur la largeur,
   * `textY` sur la hauteur, 0,5 au centre. Ils vont ensemble : l'un sans l'autre
   * retombe au centre.
   */
  @IsOptional()
  @Min(MIN_MEDIA_TEXT_CENTER, {
    message: 'La position du texte sort du média.',
  })
  @Max(MAX_MEDIA_TEXT_CENTER, {
    message: 'La position du texte sort du média.',
  })
  textX?: number | null;

  @IsOptional()
  @Min(MIN_MEDIA_TEXT_CENTER, {
    message: 'La position du texte sort du média.',
  })
  @Max(MAX_MEDIA_TEXT_CENTER, {
    message: 'La position du texte sort du média.',
  })
  textY?: number | null;

  /**
   * Rotation du texte incrusté, en degrés (−180 à 180). Absente = droit.
   */
  @IsOptional()
  @Min(MIN_MEDIA_TEXT_ROTATION, {
    message: 'La rotation du texte sort des bornes.',
  })
  @Max(MAX_MEDIA_TEXT_ROTATION, {
    message: 'La rotation du texte sort des bornes.',
  })
  textRotation?: number | null;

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

  /**
   * Début de la fenêtre de lecture d'une vidéo, en millisecondes dans le
   * fichier d'origine. Va avec `trimEndMs` ; une paire incohérente retombe
   * sur « vidéo entière » — voir `normalizeMediaTrim`.
   */
  @IsOptional()
  @IsInt({ message: 'Le début de la découpe doit être un entier.' })
  @Min(0, { message: 'Le début de la découpe doit être positif.' })
  trimStartMs?: number | null;

  /** Fin de la fenêtre de lecture d'une vidéo, en millisecondes. */
  @IsOptional()
  @IsInt({ message: 'La fin de la découpe doit être un entier.' })
  @Min(0, { message: 'La fin de la découpe doit être positive.' })
  trimEndMs?: number | null;

  /**
   * Couverture personnalisée d'une vidéo : identifiant d'un `media_assets`
   * image déjà téléversé par l'auteur (frame extraite côté client).
   * Prioritaire sur le poster automatique du worker. Le serveur vérifie la
   * propriété et le type à l'enregistrement (service), pas ici.
   */
  @IsOptional()
  @IsString({ message: 'La couverture doit être un identifiant.' })
  coverAssetId?: string | null;
}

export const MEDIA_SLIDE_KINDS = ['media', 'text'] as const;
/**
 * Contenu d'une diapositive texte : même borne qu'une page de post texte
 * (`MAX_TEXT_PAGE_LENGTH` = 2000, dans `create-publication.dto.ts`). La valeur
 * est répétée ici plutôt qu'importée : `create-publication.dto.ts` importe déjà
 * ce fichier, un import en sens inverse créerait un cycle.
 */
export const MAX_TEXT_SLIDE_CONTENT_LENGTH = 2000;
/**
 * Nombre maximal de diapositives d'un carrousel, médias et cartes texte
 * confondus : la même règle que `MAX_PUBLICATION_MEDIA` côté mobile. Le
 * protocole `mediaSlides` ne doit pas permettre de la dépasser à la mise à
 * jour alors que la création la borne.
 */
export const MAX_CAROUSEL_SLIDES = 10;
/**
 * Bornes de la taille manuelle d'une carte texte, en points. Elles reprennent
 * `TEXT_MANUAL_FONT` du compositeur mobile (16–64) : sans elles, un client
 * pourrait stocker une taille arbitraire, et le rendu du fil la rejoue dans
 * l'auto-fit de `TextCarouselSlide`, qui cherche la taille qui tient en
 * décrémentant de un — une valeur démesurée y coûterait des millions
 * d'itérations par rendu, chez chaque lecteur.
 */
export const MIN_TEXT_SLIDE_SIZE = 16;
export const MAX_TEXT_SLIDE_SIZE = 64;

/** Contenu d'une diapositive `slideKind = 'text'` : texte et style de la carte. */
export class TextSlideContentDto {
  @IsString({
    message: 'Le contenu de la diapositive texte doit être une chaîne.',
  })
  @IsNotEmpty({
    message: 'Le contenu de la diapositive texte ne peut pas être vide.',
  })
  @MaxLength(MAX_TEXT_SLIDE_CONTENT_LENGTH, {
    message: `Le contenu ne peut pas dépasser ${MAX_TEXT_SLIDE_CONTENT_LENGTH} caractères.`,
  })
  content!: string;

  @IsOptional()
  @Matches(MEDIA_TEXT_COLOR_INPUT_PATTERN, {
    message: 'Le fond doit être une couleur valide.',
  })
  background?: string | null;

  @IsOptional()
  @MaxLength(MAX_MEDIA_TEXT_FONT_LENGTH)
  @Matches(MEDIA_TEXT_FONT_PATTERN, { message: 'Police invalide.' })
  font?: string | null;

  @IsOptional()
  @IsIn(['left', 'center', 'right'], { message: 'Alignement invalide.' })
  align?: string | null;

  @IsOptional()
  @Matches(MEDIA_TEXT_COLOR_INPUT_PATTERN, {
    message: 'La couleur doit être valide.',
  })
  color?: string | null;

  @IsOptional()
  @IsNumber({}, { message: 'La taille doit être un nombre.' })
  @Min(MIN_TEXT_SLIDE_SIZE, {
    message: `La taille ne peut pas être inférieure à ${MIN_TEXT_SLIDE_SIZE}.`,
  })
  @Max(MAX_TEXT_SLIDE_SIZE, {
    message: `La taille ne peut pas dépasser ${MAX_TEXT_SLIDE_SIZE}.`,
  })
  size?: number | null;
}

/**
 * Diapositive unifiée d'un carrousel mixte : un média (`assetId`, composition
 * de `MediaEditDto`) ou une carte texte (`textSlide`), jamais les deux — la
 * contrainte `publication_media_slide_kind_check` le garantit en base.
 */
export class MediaSlideDto extends MediaEditDto {
  /** Identifiant de la ligne `publication_media` existante (édition uniquement). */
  @IsOptional()
  @IsString()
  id?: string;

  @IsIn(MEDIA_SLIDE_KINDS, {
    message: "slideKind doit valoir 'media' ou 'text'.",
  })
  slideKind!: (typeof MEDIA_SLIDE_KINDS)[number];

  @ValidateIf((slide: MediaSlideDto) => slide.slideKind === 'media')
  @IsString({ message: 'assetId est requis pour une diapositive média.' })
  assetId?: string;

  @ValidateIf((slide: MediaSlideDto) => slide.slideKind === 'text')
  @IsObject()
  @ValidateNested()
  @Type(() => TextSlideContentDto)
  textSlide?: TextSlideContentDto;
}

/** Rotation par défaut d'un média jamais tourné. */
export const DEFAULT_ROTATION = 0;

/** Composition validée et normalisée, prête à être stockée. */
export interface MediaEdit {
  crop: { x: number; y: number; w: number; h: number } | null;
  rotation: 0 | 90 | 180 | 270;
  altText: string | null;
  text: string | null;
  textScale: number | null;
  textFont: string | null;
  textColor: string | null;
  textStyle: string | null;
  /** Animation du texte incrusté ; `null` = immobile. */
  textAnimation: string | null;
  /** Effet du texte incrusté ; `null` = aucun effet. */
  textEffect: string | null;
  /** Alignement du texte incrusté ; `null` = centré. */
  textAlign: string | null;
  /** Centre du texte en fractions du cadre ; `null` = centré. */
  textX: number | null;
  textY: number | null;
  /** Rotation du texte en degrés ; `null` = droit. */
  textRotation: number | null;
  /** Début de la fenêtre du texte, en ms ; `null` = début du média. */
  textStartMs: number | null;
  /** Fin de la fenêtre du texte, en ms ; `null` = fin du média. */
  textEndMs: number | null;
  /** Durée de l'animation, en ms ; `null` = rythme du preset. */
  textAnimationDurationMs: number | null;
  /** Animation jouée en boucle pendant la fenêtre du texte. */
  textAnimationLoop: boolean;
  adjustments: MediaAdjustments | null;
  mirrored: boolean;
  trimStartMs: number | null;
  trimEndMs: number | null;
  coverAssetId: string | null;
}

/** Composition d'un média jamais touché : rendu brut, rien à stocker. */
export function pristineMediaEdit(): MediaEdit {
  return {
    crop: null,
    rotation: DEFAULT_ROTATION,
    altText: null,
    text: null,
    textScale: null,
    textFont: null,
    textColor: null,
    textStyle: null,
    textAnimation: null,
    textEffect: null,
    textAlign: null,
    textX: null,
    textY: null,
    textRotation: null,
    textStartMs: null,
    textEndMs: null,
    textAnimationDurationMs: null,
    textAnimationLoop: false,
    adjustments: null,
    mirrored: false,
    trimStartMs: null,
    trimEndMs: null,
    coverAssetId: null,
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
    const rounded = Math.round(
      Math.min(ADJUSTMENT_MAX, Math.max(ADJUSTMENT_MIN, raw)),
    );
    const value = field === 'vignette' ? Math.max(0, rounded) : rounded;
    result[field] = value;
    touched = touched || value !== 0;
  }
  return touched ? result : null;
}

/**
 * Normalise la fenêtre de lecture d'une vidéo : les deux bornes vont
 * ensemble, arrondies à la milliseconde entière. Toute paire incohérente
 * (borne manquante, négative, ou fin ≤ début) retombe sur « vidéo entière »
 * plutôt que de faire échouer l'enregistrement — un client fautif ne doit
 * pas bloquer la publication, seulement perdre la découpe.
 */
export function normalizeMediaTrim(
  trimStartMs: number | null | undefined,
  trimEndMs: number | null | undefined,
): { trimStartMs: number | null; trimEndMs: number | null } {
  if (
    trimStartMs === null ||
    trimStartMs === undefined ||
    trimEndMs === null ||
    trimEndMs === undefined ||
    !Number.isFinite(trimStartMs) ||
    !Number.isFinite(trimEndMs) ||
    trimStartMs < 0 ||
    trimEndMs <= trimStartMs
  ) {
    return { trimStartMs: null, trimEndMs: null };
  }
  return {
    trimStartMs: Math.round(trimStartMs),
    trimEndMs: Math.round(trimEndMs),
  };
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
  const text = normalizeMediaText(edit.text);
  const textAnimation = normalizeMediaTextAnimation(edit.textAnimation, text);
  const textWindow = normalizeMediaTextWindow(text, edit.textStartMs, edit.textEndMs);
  return {
    ok: true,
    value: {
      crop,
      rotation: edit.rotation ?? DEFAULT_ROTATION,
      altText,
      text,
      textScale: normalizeMediaTextScale(edit.textScale, text),
      textFont: normalizeMediaTextFont(edit.textFont, text),
      textColor: normalizeMediaTextColor(edit.textColor, text),
      textStyle: normalizeMediaTextStyle(edit.textStyle, text),
      textAnimation,
      textEffect: normalizeMediaTextEffect(edit.textEffect, text),
      textAlign: normalizeMediaTextAlign(edit.textAlign, text),
      textX: normalizeMediaTextCenter(edit.textX, text),
      textY: normalizeMediaTextCenter(edit.textY, text),
      textRotation: normalizeMediaTextRotation(edit.textRotation, text),
      ...textWindow,
      textAnimationDurationMs: normalizeMediaTextAnimationDuration(
        edit.textAnimationDurationMs,
        text,
        textAnimation,
      ),
      textAnimationLoop:
        text !== null && textAnimation !== null && edit.textAnimationLoop === true,
      adjustments: normalizeAdjustments(edit.adjustments),
      mirrored: edit.mirrored === true,
      ...normalizeMediaTrim(edit.trimStartMs, edit.trimEndMs),
      coverAssetId: edit.coverAssetId?.trim() ? edit.coverAssetId.trim() : null,
    },
  };
}

/**
 * Normalise la couleur du texte incrusté : `#rrggbb` minuscules. Blanc vaut
 * `null` — c'est la couleur par défaut, donc l'absence de choix.
 *
 * `null` aussi quand il n'y a pas de texte, ou quand la valeur n'est pas une
 * couleur : un texte lisible en blanc vaut mieux qu'un rendu cassé.
 */
export function normalizeMediaTextColor(
  input: string | null | undefined,
  text: string | null,
): string | null {
  if (text === null || typeof input !== 'string') {
    return null;
  }
  const value = input.trim().toLowerCase();
  if (!MEDIA_TEXT_COLOR_PATTERN.test(value)) {
    return null;
  }
  return value === DEFAULT_MEDIA_TEXT_COLOR ? null : value;
}

/**
 * Normalise le style du texte incrusté : un des styles du cycle. `null` (ou un
 * style inconnu) = texte nu, le rendu d'origine.
 *
 * `null` aussi quand il n'y a pas de texte : un style sans texte n'a pas de
 * sens et ferait croire à une modification du média.
 */
export function normalizeMediaTextStyle(
  input: string | null | undefined,
  text: string | null,
): string | null {
  if (text === null || typeof input !== 'string') {
    return null;
  }
  const value = input.trim().toLowerCase();
  return (MEDIA_TEXT_STYLE_VALUES as readonly string[]).includes(value)
    ? value
    : null;
}

/**
 * Normalise l'animation du texte incrusté : un des presets du panneau
 * Animation. `null` (ou un preset inconnu) = immobile, le rendu d'origine.
 *
 * `null` aussi quand il n'y a pas de texte : une animation sans texte n'a
 * pas de sens et ferait croire à une modification du média.
 */
export function normalizeMediaTextAnimation(
  input: string | null | undefined,
  text: string | null,
): string | null {
  if (text === null || typeof input !== 'string') {
    return null;
  }
  const value = input.trim().toLowerCase();
  return (MEDIA_TEXT_ANIMATION_VALUES as readonly string[]).includes(value)
    ? value
    : null;
}

/**
 * Normalise l'effet du texte incrusté : un des presets du panneau Effets.
 * `null` (ou un preset inconnu) = aucun effet, le rendu d'origine.
 *
 * `null` aussi quand il n'y a pas de texte, même raison que l'animation.
 */
export function normalizeMediaTextEffect(
  input: string | null | undefined,
  text: string | null,
): string | null {
  if (text === null || typeof input !== 'string') {
    return null;
  }
  const value = input.trim().toLowerCase();
  return (MEDIA_TEXT_EFFECT_VALUES as readonly string[]).includes(value)
    ? value
    : null;
}

/**
 * Normalise l'alignement du texte incrusté : `left`, `center` ou `right`.
 * `center` vaut `null` — c'est le rendu d'origine, donc l'absence de choix.
 *
 * `null` aussi quand il n'y a pas de texte : un alignement sans texte n'a pas
 * de sens et ferait croire à une modification du média.
 */
export function normalizeMediaTextAlign(
  input: string | null | undefined,
  text: string | null,
): string | null {
  if (text === null || typeof input !== 'string') {
    return null;
  }
  const value = input.trim().toLowerCase();
  if (!(MEDIA_TEXT_ALIGN_VALUES as readonly string[]).includes(value)) {
    return null;
  }
  return value === 'center' ? null : value;
}

/**
 * Normalise la police du texte incrusté : un identifiant du catalogue, en
 * minuscules et tirets. Une valeur d'une autre forme est ignorée plutôt que
 * refusée — la validation du DTO la rejette déjà pour un client fautif, et un
 * texte sans police reste parfaitement lisible.
 *
 * `null` quand il n'y a pas de texte : une police sans texte n'a pas de sens.
 */
export function normalizeMediaTextFont(
  input: string | null | undefined,
  text: string | null,
): string | null {
  if (text === null || typeof input !== 'string') {
    return null;
  }
  const value = input.trim().toLowerCase();
  // La police par défaut est l'absence de choix : rien à stocker.
  if (value.length === 0 || value === 'default') {
    return null;
  }
  return MEDIA_TEXT_FONT_PATTERN.test(value) ? value : null;
}

/**
 * Normalise la taille du texte incrusté : bornée, arrondie au millième.
 *
 * `null` quand il n'y a pas de texte : une échelle sans texte n'a pas de sens
 * et ferait croire à un réglage qui n'existe pas.
 */
export function normalizeMediaTextScale(
  input: number | null | undefined,
  text: string | null,
): number | null {
  if (text === null || input === null || input === undefined) {
    return null;
  }
  if (!Number.isFinite(input)) {
    return null;
  }
  const bounded = Math.min(
    MAX_MEDIA_TEXT_SCALE,
    Math.max(MIN_MEDIA_TEXT_SCALE, input),
  );
  return Math.round(bounded * 1000) / 1000;
}

/**
 * Normalise le texte incrusté : fins de ligne unifiées, lignes vides de bord
 * retirées, espaces de fin de ligne supprimés. Un texte vide (ou fait de blancs)
 * vaut `null` — la base refuse la chaîne vide, et l'absence est un état réel.
 *
 * Au-delà de {@link MAX_MEDIA_TEXT_LINES} lignes, le texte est tronqué : mieux
 * vaut un texte coupé proprement qu'un 400 sur un collage un peu long.
 */
export function normalizeMediaText(
  input: string | null | undefined,
): string | null {
  if (typeof input !== 'string') {
    return null;
  }
  const lines = input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, index, all) => {
      // Les lignes vides de bord disparaissent, celles du milieu restent :
      // c'est un saut de ligne voulu par l'auteur.
      const edge = index === 0 || index === all.length - 1;
      return !(edge && line.trim().length === 0);
    });
  const text = lines.slice(0, MAX_MEDIA_TEXT_LINES).join('\n').trim();
  return text.length > 0 ? text.slice(0, MAX_MEDIA_TEXT_LENGTH) : null;
}

/**
 * Normalise un axe du centre du texte : borné à 0–1, arrondi au millième (ce que
 * la base stocke). Le centre d'origine vaut `null` — c'est l'absence de choix.
 *
 * La valeur est toujours `null` quand il n'y a pas de texte : une position sans
 * texte n'a pas de sens et ferait croire à une modification du média.
 */
export function normalizeMediaTextCenter(
  input: number | null | undefined,
  text: string | null,
): number | null {
  if (text === null || input === null || input === undefined) {
    return null;
  }
  if (!Number.isFinite(input)) {
    return null;
  }
  const bounded = Math.min(
    MAX_MEDIA_TEXT_CENTER,
    Math.max(MIN_MEDIA_TEXT_CENTER, input),
  );
  const value = Math.round(bounded * 1000) / 1000;
  return value === DEFAULT_MEDIA_TEXT_CENTER ? null : value;
}

/**
 * Normalise la rotation du texte : bornée à −180–180, arrondie au dixième.
 * Droit (0°) vaut `null` — le rendu d'origine, pas un choix.
 */
export function normalizeMediaTextRotation(
  input: number | null | undefined,
  text: string | null,
): number | null {
  if (text === null || input === null || input === undefined) {
    return null;
  }
  if (!Number.isFinite(input)) {
    return null;
  }
  const bounded = Math.min(
    MAX_MEDIA_TEXT_ROTATION,
    Math.max(MIN_MEDIA_TEXT_ROTATION, input),
  );
  const value = Math.round(bounded * 10) / 10;
  return value === 0 ? null : value;
}

/**
 * Normalise la fenêtre d'affichage du texte : les deux bornes vont ensemble,
 * arrondies à la milliseconde. Toute paire incohérente (borne manquante,
 * négative, ou fin ≤ début) retombe sur « tout le média » plutôt que de faire
 * échouer l'enregistrement.
 *
 * `null` sur les deux aussi quand il n'y a pas de texte : une fenêtre sans
 * texte n'a pas de sens et ferait croire à une modification du média.
 */
export function normalizeMediaTextWindow(
  text: string | null,
  startMs: number | null | undefined,
  endMs: number | null | undefined,
): { textStartMs: number | null; textEndMs: number | null } {
  if (
    text === null ||
    startMs === null ||
    startMs === undefined ||
    endMs === null ||
    endMs === undefined ||
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    startMs < 0 ||
    endMs <= startMs
  ) {
    return { textStartMs: null, textEndMs: null };
  }
  return { textStartMs: Math.round(startMs), textEndMs: Math.round(endMs) };
}

/**
 * Normalise la durée de l'animation : bornée et arrondie à la milliseconde.
 * `null` sans texte ou sans animation, ou quand la valeur manque : le preset
 * garde alors son rythme naturel.
 */
export function normalizeMediaTextAnimationDuration(
  input: number | null | undefined,
  text: string | null,
  animation: string | null,
): number | null {
  if (
    text === null ||
    animation === null ||
    input === null ||
    input === undefined ||
    !Number.isFinite(input)
  ) {
    return null;
  }
  const bounded = Math.min(
    MAX_MEDIA_TEXT_ANIMATION_DURATION_MS,
    Math.max(MIN_MEDIA_TEXT_ANIMATION_DURATION_MS, input),
  );
  return Math.round(bounded);
}
