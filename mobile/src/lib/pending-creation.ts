import type { PickedAttachment } from '@/features/media/pickMedia';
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
}

let pending: PendingCreation | null = null;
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
}

export function consumePendingCreation(): PendingCreation | null {
  const value = pending;
  pending = null;
  if (value) {
    lastConsumed = value;
  }
  return value;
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
