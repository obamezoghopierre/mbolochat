/**
 * Position de la piste musicale d'une vidéo du fil. Logique pure, sans React
 * Native ni module natif : testée sous Node.
 */

/** Écart maximal entre la piste et la vidéo avant rattrapage, en secondes. */
export const SYNC_TOLERANCE_S = 0.3;

/**
 * Position de la piste correspondant à une position de la vidéo, en secondes.
 *
 * La piste démarre à `startMs`. Plus courte que la vidéo, elle reprend depuis
 * son début ; `trackDurationS` nul ou inconnu la laisse simplement avancer.
 */
export function trackPositionAt(
  videoTimeS: number,
  startMs: number,
  trackDurationS: number,
): number {
  const offset = Math.max(0, startMs) / 1000 + Math.max(0, videoTimeS);
  if (!(trackDurationS > 0) || offset < trackDurationS) {
    return offset;
  }
  return offset % trackDurationS;
}

/** L'écart entre la piste et la vidéo dépasse-t-il la tolérance de rattrapage ? */
export function needsSeek(currentS: number, targetS: number): boolean {
  return Math.abs(targetS - currentS) > SYNC_TOLERANCE_S;
}
