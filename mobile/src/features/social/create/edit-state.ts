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
  /** Réglages photo ; neutres tant que l'auteur n'a rien touché. */
  adjustments: MediaAdjustments;
  /** Miroir horizontal, appliqué après la rotation. */
  mirrored: boolean;
}

/** Composition initiale d'un média qui n'a jamais été modifié. */
export function pristineMedia(assetId: string): EditedMedia {
  return {
    assetId,
    crop: null,
    rotation: 0,
    altText: null,
    adjustments: { ...NEUTRAL_ADJUSTMENTS },
    mirrored: false,
  };
}

/** Un média porte-t-il réellement une modification ? */
export function isMediaEdited(media: EditedMedia): boolean {
  return (
    !cropEquals(media.crop, FULL_CROP) ||
    media.rotation !== 0 ||
    media.mirrored ||
    hasAdjustments(media.adjustments) ||
    (media.altText !== null && media.altText.trim().length > 0)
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
