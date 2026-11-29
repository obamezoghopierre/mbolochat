/**
 * Préférence de son du feed, partagée par tous les pagers.
 *
 * Chaque `FeedPager` (fil, onglet Reels, Reels ouverts depuis une carte,
 * visionneuse de la grille) gardait son propre état : couper le son dans
 * l'onglet puis ouvrir un Reel depuis une carte le remettait à plein volume,
 * et un simple remontage repartait avec du son. La préférence vit donc en
 * mémoire de module, comme les positions de lecture — elle survit au
 * démontage, sans store.
 *
 * `null` = l'utilisateur n'a jamais touché au son : chaque surface applique
 * alors son défaut (fil muet, Reels avec le son — comme Instagram). Dès que
 * l'utilisateur coupe ou remet le son une fois, son choix vaut partout.
 */
let feedMuted: boolean | null = null;

export function readFeedMuted(): boolean | null {
  return feedMuted;
}

export function writeFeedMuted(muted: boolean | null): void {
  feedMuted = muted;
}
