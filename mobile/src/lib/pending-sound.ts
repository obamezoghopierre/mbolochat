import type { Sound } from './types';

/**
 * Piste choisie dans la bibliothèque musicale, en attente d'être reprise par le
 * compositeur.
 *
 * La bibliothèque est un écran à part : elle ne peut pas passer la piste par les
 * paramètres de route (objet complet, URL illisible), et l'aperçu de publication
 * est déjà monté quand on y revient. Cette valeur de passage, courte et unique,
 * fait le lien sans ajouter d'état global.
 */
let pending: Sound | null = null;

export function setPendingSound(sound: Sound | null): void {
  pending = sound;
}

/** Consomme la piste choisie : elle n'est remise qu'une seule fois. */
export function takePendingSound(): Sound | null {
  const value = pending;
  pending = null;
  return value;
}
