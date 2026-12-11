/**
 * Conversions temps ↔ pixels de la timeline, pures et testées sous Node.
 *
 * L'état du montage ne connaît que des millisecondes ; une seule échelle
 * (`pxPerSecond`) fait le pont avec l'écran. Changer le zoom ne touche donc
 * jamais aux données, seulement à l'affichage.
 */

/** Millisecondes → `m:ss`, ou `h:mm:ss` au-delà de l'heure. */
export function formatTimecode(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const minutesLabel = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  const prefix = hours > 0 ? `${hours}:` : '';
  return `${prefix}${minutesLabel}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Durée courte d'un extrait, comme le « 5s » posé au-dessus de la timeline.
 * Sous dix secondes, la décimale compte : c'est là que la coupe se règle.
 */
export function formatSecondsShort(ms: number): string {
  const seconds = Math.max(0, ms) / 1000;
  const rounded = seconds < 10 ? Math.round(seconds * 10) / 10 : Math.round(seconds);
  const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
  return `${label} s`;
}

export function msToPx(ms: number, pxPerSecond: number): number {
  return (ms / 1000) * pxPerSecond;
}

export function pxToMs(px: number, pxPerSecond: number): number {
  return pxPerSecond > 0 ? (px / pxPerSecond) * 1000 : 0;
}

export function clampMs(ms: number, totalMs: number): number {
  return Math.min(Math.max(ms, 0), Math.max(totalMs, 0));
}

export interface TimelineTick {
  ms: number;
  /** Position depuis le début de la timeline, en pixels. */
  x: number;
  /** Graduation portant un libellé. */
  major: boolean;
}

/**
 * Pas de la règle, en secondes : le premier qui laisse assez de place entre
 * deux libellés. Un rush de 30 s et un de 10 min n'ont donc pas la même
 * densité de graduations, sans réglage manuel.
 */
const TICK_STEPS_S = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600] as const;

export function timelineTicks(
  totalMs: number,
  pxPerSecond: number,
  minLabelGapPx = 64,
): TimelineTick[] {
  if (totalMs <= 0 || pxPerSecond <= 0) {
    return [];
  }
  const majorStepS =
    TICK_STEPS_S.find((step) => step * pxPerSecond >= minLabelGapPx) ??
    TICK_STEPS_S[TICK_STEPS_S.length - 1];
  // Cinq graduations par libellé : assez pour situer un point, assez peu pour
  // que le trait ne devienne pas un trait continu.
  const minorMs = Math.max(1, Math.round((majorStepS * 1000) / 5));
  const majorMs = Math.round(majorStepS * 1000);

  const ticks: TimelineTick[] = [];
  for (let ms = 0; ms <= totalMs; ms += minorMs) {
    ticks.push({
      ms,
      x: msToPx(ms, pxPerSecond),
      major: ms % majorMs === 0,
    });
  }
  return ticks;
}
