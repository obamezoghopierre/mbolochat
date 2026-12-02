import type { PickedAttachment } from '@/features/media/pickMedia';
import type { PublicationMediaEdit } from '@/lib/api';

/**
 * Transfert ponctuel entre les écrans de création : la caméra et la galerie
 * déposent les médias choisis (et le filtre courant), l'éditeur les règle,
 * puis l'écran de publication les consomme une fois. Même pattern que
 * `pending-post-share`.
 */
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
}

let pending: PendingCreation | null = null;

export function setPendingCreation(creation: PendingCreation | null): void {
  pending = creation;
}

export function consumePendingCreation(): PendingCreation | null {
  const value = pending;
  pending = null;
  return value;
}
