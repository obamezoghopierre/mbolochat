import type { PublicationMediaEdit } from '@/lib/api';
import type { MediaAdjustments, MediaCrop } from '@/lib/types';

import {
  adjustmentsEqual,
  hasAdjustments,
  NEUTRAL_ADJUSTMENTS,
} from '@/features/media/media-adjustments';

import { cropEquals, effectiveCrop, FULL_CROP, rotateCrop } from './edit-crop';

/**
 * État d'édition de l'éditeur de publication, sans React Native : testé sous
 * Node.
 *
 * Un média édité porte ce qui a été changé, et rien de plus : un média jamais
 * touché n'a pas d'entrée, et le serveur lui applique son rendu brut. C'est ce
 * qui évite d'envoyer un cadrage « média entier » ou six curseurs à zéro qui
 * passeraient pour un choix.
 */
export interface EditedMedia {
  assetId: string;
  /** `null` = média entier ; le serveur stocke `null` dans ce cas. */
  crop: MediaCrop | null;
  rotation: 0 | 90 | 180 | 270;
  altText: string | null;
  /**
   * Texte incrusté sur le média, centré (outil « Texte »). `null` = aucun texte.
   * Il vit sur l'image, pas dans la légende : c'est ce que l'auteur a composé.
   */
  text: string | null;
  /**
   * Taille du texte, en fraction de la largeur du média (barre de
   * redimensionnement). `null` = taille par défaut de l'éditeur, rien à envoyer.
   */
  textScale: number | null;
  /**
   * Police du texte incrusté (identifiant du catalogue `text-fonts.ts`).
   * `null` = police par défaut de l'éditeur.
   */
  textFont: string | null;
  /**
   * Couleur du texte incrusté, en `#rrggbb`. `null` = blanc, le rendu d'origine.
   */
  textColor: string | null;
  /**
   * Style du texte incrusté (bouton « A ») : `background`, `background-soft`,
   * `outline`, `shadow`. `null` = texte nu.
   */
  textStyle: string | null;
  /**
   * Alignement du texte incrusté : `left`, `center` ou `right`.
   * `null` = centré, le rendu d'origine.
   */
  textAlign: string | null;
  /**
   * Centre du texte sur le média, en fractions du cadre (0–1 sur chaque axe).
   * `null` sur les deux = texte centré, la composition d'origine : un texte que
   * l'auteur n'a pas déplacé n'a rien à envoyer.
   */
  textX: number | null;
  textY: number | null;
  /**
   * Rotation du texte, en degrés (−180 à 180). `null` = droit.
   */
  textRotation: number | null;
  /** Réglages photo ; neutres tant que l'auteur n'a rien touché. */
  adjustments: MediaAdjustments;
  /** Miroir horizontal, appliqué après la rotation. */
  mirrored: boolean;
  /**
   * Fenêtre de lecture d'une vidéo, en millisecondes dans le fichier
   * d'origine. Les deux vont ensemble ; `null` sur les deux = vidéo entière.
   */
  trimStartMs: number | null;
  trimEndMs: number | null;
  /**
   * Couverture personnalisée d'une vidéo : identifiant d'un média image déjà
   * téléversé (frame extraite côté client). `null` = poster automatique.
   */
  coverAssetId: string | null;
}

/** Composition initiale d'un média qui n'a jamais été modifié. */
export function pristineMedia(assetId: string): EditedMedia {
  return {
    assetId,
    crop: null,
    rotation: 0,
    altText: null,
    text: null,
    textScale: null,
    textFont: null,
    textColor: null,
    textStyle: null,
    textAlign: null,
    textX: null,
    textY: null,
    textRotation: null,
    adjustments: { ...NEUTRAL_ADJUSTMENTS },
    mirrored: false,
    trimStartMs: null,
    trimEndMs: null,
    coverAssetId: null,
  };
}

/** Un média porte-t-il réellement une modification ? */
export function isMediaEdited(media: EditedMedia): boolean {
  return (
    !cropEquals(media.crop, FULL_CROP) ||
    media.rotation !== 0 ||
    media.mirrored ||
    hasAdjustments(media.adjustments) ||
    (media.altText !== null && media.altText.trim().length > 0) ||
    (media.text !== null && media.text.trim().length > 0) ||
    (media.trimStartMs !== null && media.trimEndMs !== null) ||
    media.coverAssetId !== null
  );
}

/**
 * Compose le tableau envoyé au serveur, aligné sur l'ordre des médias.
 *
 * Une entrée vide (`{}`) est légitime : elle dit « ce média reste brut » sans
 * décaler les suivants — le serveur aligne `mediaEdits` sur `assetIds` par
 * index, donc un média ne peut pas être « sauté ».
 */
export function toMediaEdits(media: readonly EditedMedia[]): PublicationMediaEdit[] {
  return media.map((entry) => {
    if (!isMediaEdited(entry)) {
      return {};
    }
    const edit: PublicationMediaEdit = {};
    if (!cropEquals(entry.crop, FULL_CROP)) {
      edit.crop = entry.crop;
    }
    if (entry.rotation !== 0) {
      edit.rotation = entry.rotation;
    }
    if (entry.mirrored) {
      edit.mirrored = true;
    }
    if (hasAdjustments(entry.adjustments)) {
      edit.adjustments = entry.adjustments;
    }
    if (entry.altText && entry.altText.trim().length > 0) {
      edit.altText = entry.altText.trim();
    }
    if (entry.text && entry.text.trim().length > 0) {
      edit.text = entry.text.trim();
      // Une échelle sans texte ne veut rien dire : elle ne part qu'avec lui.
      if (entry.textScale !== null) {
        edit.textScale = entry.textScale;
      }
      // Comme l'échelle, la police ne part qu'avec un texte à habiller.
      if (entry.textFont !== null) {
        edit.textFont = entry.textFont;
      }
      // La couleur suit la même règle : elle n'a de sens qu'avec un texte.
      if (entry.textColor !== null) {
        edit.textColor = entry.textColor;
      }
      // Le style suit la même règle : il n'a de sens qu'avec un texte.
      if (entry.textStyle !== null) {
        edit.textStyle = entry.textStyle;
      }
      // L'alignement suit la même règle : il n'a de sens qu'avec un texte.
      if (entry.textAlign !== null) {
        edit.textAlign = entry.textAlign;
      }
      // La position et la rotation suivent la même règle : elles n'habitent que
      // le texte, et le centre d'origine ne s'écrit jamais.
      if (entry.textX !== null && entry.textY !== null) {
        edit.textX = entry.textX;
        edit.textY = entry.textY;
      }
      if (entry.textRotation !== null) {
        edit.textRotation = entry.textRotation;
      }
    }
    // Les deux bornes vont ensemble, comme `textX`/`textY` : l'une sans
    // l'autre ne veut rien dire et ne doit pas partir seule.
    if (entry.trimStartMs !== null && entry.trimEndMs !== null) {
      edit.trimStartMs = entry.trimStartMs;
      edit.trimEndMs = entry.trimEndMs;
    }
    if (entry.coverAssetId !== null) {
      edit.coverAssetId = entry.coverAssetId;
    }
    return edit;
  });
}

/** La composition doit-elle être envoyée ? (aucune modification = rien à envoyer.) */
export function hasEdits(media: readonly EditedMedia[]): boolean {
  return media.some(isMediaEdited);
}

/** Applique une modification à un média, en gardant l'ordre du carrousel. */
export function patchMedia(
  media: readonly EditedMedia[],
  assetId: string,
  patch: Partial<Omit<EditedMedia, 'assetId'>>,
): EditedMedia[] {
  return media.map((entry) =>
    entry.assetId === assetId ? { ...entry, ...patch } : entry,
  );
}

/**
 * Tourne un média d'un quart de tour. La rotation change aussi le cadrage :
 * tourner une photo recadrée doit garder le même contenu sous la fenêtre.
 *
 * Le cadrage vit dans l'espace tourné : on fait tourner le rectangle visible
 * d'un quart de tour (transformation exacte), pas seulement son centre. Les
 * fractions restent dans 0–1, donc le serveur les accepte sans réécriture.
 *
 * Le miroir reste : retourner puis tourner sont deux gestes indépendants, comme
 * les deux boutons d'Instagram.
 */
export function rotateMedia(media: EditedMedia): EditedMedia {
  const nextRotation = ((media.rotation + 90) % 360) as EditedMedia['rotation'];
  return {
    ...media,
    rotation: nextRotation,
    crop: rotateCrop(effectiveCrop(media.crop), 1),
  };
}

/** Bascule le miroir horizontal du média affiché. */
export function mirrorMedia(media: EditedMedia): EditedMedia {
  return { ...media, mirrored: !media.mirrored };
}

/** Règle un curseur de réglage sur le média affiché. */
export function setAdjustment(
  media: EditedMedia,
  key: keyof MediaAdjustments,
  value: number,
): EditedMedia {
  if (media.adjustments[key] === value) {
    return media;
  }
  return { ...media, adjustments: { ...media.adjustments, [key]: value } };
}

/** Règle la fenêtre de lecture d'une vidéo affichée (découpe début/fin). */
export function setMediaTrim(
  media: EditedMedia,
  trimStartMs: number | null,
  trimEndMs: number | null,
): EditedMedia {
  if (media.trimStartMs === trimStartMs && media.trimEndMs === trimEndMs) {
    return media;
  }
  return { ...media, trimStartMs, trimEndMs };
}

/** Règle la couverture personnalisée d'une vidéo affichée. */
export function setMediaCover(
  media: EditedMedia,
  coverAssetId: string | null,
): EditedMedia {
  if (media.coverAssetId === coverAssetId) {
    return media;
  }
  return { ...media, coverAssetId };
}

/**
 * « Annuler » : la rotation, le cadrage, le miroir et les réglages reviennent à
 * zéro. Le texte alternatif n'est pas touché — un champ vide déjà vide ne
 * s'efface pas, et l'auteur qui a décrit le média ne veut pas le perdre en
 * réinitialisant le cadre.
 */
export function resetMedia(media: EditedMedia): EditedMedia {
  return {
    ...media,
    crop: null,
    rotation: 0,
    mirrored: false,
    adjustments: { ...NEUTRAL_ADJUSTMENTS },
  };
}

/** Les réglages du média ont-ils changé depuis la dernière composition ? */
export function adjustmentsChanged(media: EditedMedia): boolean {
  return !adjustmentsEqual(media.adjustments, NEUTRAL_ADJUSTMENTS);
}
