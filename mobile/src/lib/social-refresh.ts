/**
 * Signal de rafraîchissement du réseau social.
 *
 * Publier une photo, supprimer une publication ou changer de photo de profil
 * modifie des données que d'autres écrans affichent déjà : le fil, la grille
 * du profil, les compteurs. Ces écrans restent montés (onglets, pile de
 * navigation) et ne se rechargeaient qu'au premier affichage — la nouvelle
 * publication n'apparaissait qu'après un rafraîchissement manuel.
 *
 * Le compteur évite l'inverse : un écran qui reprend le focus sans que rien
 * n'ait changé ne relance aucune requête.
 */
let version = 0;
const listeners = new Set<() => void>();

/** À appeler après toute écriture qui change ce que voient les autres écrans. */
export function markSocialChanged(): void {
  version += 1;
  for (const listener of listeners) {
    listener();
  }
}

/** Version courante du contenu social : comparer pour savoir s'il faut relire. */
export function socialVersion(): number {
  return version;
}

/** Écoute les changements ; la fonction renvoyée se désabonne. */
export function subscribeSocialChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
