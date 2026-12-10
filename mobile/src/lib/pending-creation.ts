import type { PickedAttachment } from '@/features/media/pickMedia';
import type { EditedMedia } from '@/features/social/create/edit-state';
import type { VideoTrimRange } from '@/features/social/create/video-trim';
import type { PublicationMediaEdit } from '@/lib/api';
import type { TextSlideContent } from '@/lib/types';

/**
 * Transfert ponctuel entre les écrans de création : la caméra et la galerie
 * déposent les médias choisis (et le filtre courant), l'éditeur les règle,
 * puis l'écran de publication les consomme une fois. Même pattern que
 * `pending-post-share`.
 */

/**
 * Une diapositive du carrousel en cours de création : un média (repéré par
 * son `uri`, comme `assets`/`mediaEdits`) ou une carte texte (son contenu,
 * sans asset). L'ordre du tableau est celui envoyé en `mediaSlides`.
 */
export type SlideRef =
  | { kind: 'media'; uri: string }
  | { kind: 'text'; id: string; content: TextSlideContent };

export interface PendingCreation {
  assets: PickedAttachment[];
  /** Clé de filtre servie par l'API, `null` = rendu brut. */
  filter: string | null;
  /** Intensité du filtre (0–100), 100 = rendu du catalogue. */
  filterIntensity?: number;
  /**
   * Composition de chaque média, alignée sur `assets` : cadrage, rotation,
   * miroir, réglages photo, texte alternatif. Absente quand rien n'a été
   * modifié dans l'éditeur.
   */
  mediaEdits?: PublicationMediaEdit[];
  /**
   * Ordre complet des diapositives (médias + cartes texte) quand le carrousel
   * en contient au moins une de texte ; absente pour un carrousel 100 %
   * média, qui garde le protocole `assetIds`/`mediaEdits` historique.
   */
  slides?: SlideRef[];
  /**
   * Découpe choisie pour une vidéo seule, avant l'éditeur (`/create/trim`).
   * Lecture seule, jamais un retraitement du fichier : l'éditeur la reporte
   * sur le média correspondant via `setMediaTrim`. Absente = vidéo entière,
   * ou l'auteur a choisi de ne pas découper.
   */
  videoTrim?: VideoTrimRange;
}

let pending: PendingCreation | null = null;
/**
 * Brouillon de l'éditeur : ce qu'il faut pour repeupler `/create/edit` quand il
 * remonte (Fast Refresh, restauration de route) **sans perdre les retouches**.
 *
 * Slot distinct de `pending` à dessein : `pending` porte « l'entrée du prochain
 * écran » et se consomme une seule fois. Écrire le brouillon dedans réarmerait
 * ce slot et `preview` pourrait lire un brouillon au lieu du lot à publier.
 *
 * Jamais vidé au démontage : un remontage Fast Refresh passe par le cleanup,
 * qui effacerait justement ce qu'on veut retrouver. Le seul point de remise à
 * zéro est `setPendingCreation` — toute entrée fraîche dans l'éditeur y passe.
 * En mémoire de module, donc perdu à la mort du process : c'est accepté, le
 * repli est alors la création seule.
 */
export interface EditorDraft {
  /** Médias du carrousel, tuile « + » comprise. */
  assets: PickedAttachment[];
  /** Compositions alignées sur `assets` : cadrage, rotation, texte, réglages. */
  edits: EditedMedia[];
  /** Ordre des diapositives (médias + cartes texte). */
  slideOrder: SlideRef[];
  /** Média affiché (index dans `assets`). */
  index: number;
  filter: string | null;
  filterIntensity: number;
}

let draft: EditorDraft | null = null;

/**
 * Dernière création réellement livrée par `consumePendingCreation`. Le slot
 * `pending` est libéré pour l'écran suivant, mais celle-ci reste lisible :
 * sans elle, un écran remonté sans nouvelle sélection (Fast Refresh, restauration
 * de route) relisait `null` et se retrouvait avec un carrousel vide — l'éditeur
 * lisait son `assets` dans une valeur à usage unique, et jetait au rendu.
 *
 * En mémoire de module, volontairement : rien de sensible, rien à persister, et
 * Fast Refresh ne réévalue que le fichier modifié. Une mort de process vide la
 * mémoire JS : le repli est alors l'écran vide d'aujourd'hui (spinner puis
 * retour à `/create`), jamais une exception.
 */
let lastConsumed: PendingCreation | null = null;

export function setPendingCreation(creation: PendingCreation | null): void {
  pending = creation;
  // Entrée fraîche : le brouillon d'une session précédente ne doit pas
  // repeupler l'éditeur par-dessus la nouvelle sélection.
  draft = null;
}

/**
 * Mémorise l'état courant de l'éditeur. Assignation d'une variable de module :
 * aucun état React n'est touché, donc **aucun rendu** n'est déclenché par cet
 * appel, même à chaque frappe.
 */
export function setEditorDraft(next: EditorDraft | null): void {
  draft = next;
}

/** Lit le brouillon sans le consommer : `null` s'il n'y en a pas. */
export function peekEditorDraft(): EditorDraft | null {
  return draft;
}

export function consumePendingCreation(): PendingCreation | null {
  const value = pending;
  pending = null;
  if (value) {
    lastConsumed = value;
  }
  return value;
}

/** Lit uniquement le lot frais, sans reprendre la dernière création déjà consommée. */
export function peekFreshPendingCreation(): PendingCreation | null {
  return pending;
}

/**
 * Lit la création en attente **sans la consommer** : la valeur encore non
 * livrée si elle existe, sinon la dernière livrée. Réservé aux écrans qui
 * doivent repeupler un remontage (l'éditeur) ; `preview.tsx` continue de
 * consommer une seule fois, comme avant.
 */
export function peekPendingCreation(): PendingCreation | null {
  return pending ?? lastConsumed;
}
