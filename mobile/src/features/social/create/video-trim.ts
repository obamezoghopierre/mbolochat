import { MAX_VIDEO_DURATION_MS } from '@/features/media/mediaLimits';

/**
 * Fenêtre de lecture d'une vidéo (découpe début/fin), en millisecondes dans
 * le fichier d'origine. Lecture seule : aucune fonction d'ici ne retraite le
 * fichier, elles ne font que borner deux nombres, même contrat que
 * `trimStartMs`/`trimEndMs` côté serveur (`media-edit.dto.ts`).
 *
 * Module pur, sans React Native : testable sous Node, comme `edit-crop.ts`.
 */

/** Durée minimale d'un extrait, pour qu'une poignée ne puisse pas écraser l'autre. */
export const MIN_TRIM_DURATION_MS = 1000;

export interface VideoTrimRange {
  startMs: number;
  endMs: number;
}

/** Format `m:ss` d'une durée en millisecondes. */
export function formatTrimTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Durée minimale réellement applicable : jamais plus que la vidéo elle-même. */
function effectiveMinGap(durationMs: number): number {
  return Math.min(MIN_TRIM_DURATION_MS, Math.max(0, durationMs));
}

/** Durée maximale réellement applicable : jamais plus que la vidéo elle-même. */
function effectiveMaxGap(durationMs: number): number {
  return Math.min(MAX_VIDEO_DURATION_MS, Math.max(0, durationMs));
}

/**
 * Fenêtre proposée à l'ouverture de l'outil : vidéo entière jusqu'à trois
 * minutes, puis les trois premières minutes pour une source plus longue.
 */
export function initialTrimRange(durationMs: number): VideoTrimRange {
  return clampTrimRange({ startMs: 0, endMs: durationMs }, durationMs);
}

/**
 * Ramène une fenêtre dans les bornes de la vidéo, avec un écart minimal entre
 * les deux poignées et une longueur maximale de trois minutes.
 */
export function clampTrimRange(
  range: VideoTrimRange,
  durationMs: number,
): VideoTrimRange {
  const total = Math.max(0, durationMs);
  const minGap = effectiveMinGap(total);
  const maxGap = effectiveMaxGap(total);
  const startMs = Math.min(
    Math.max(0, Math.round(range.startMs)),
    Math.max(0, total - minGap),
  );
  const endMs = Math.min(
    Math.max(startMs + minGap, Math.round(range.endMs)),
    total,
    startMs + maxGap,
  );
  return { startMs, endMs };
}

/**
 * Déplace la poignée de début sans toucher à la fin : elle reste dans la
 * source, ne croise jamais la fin et ne crée jamais plus de trois minutes.
 *
 * Précondition : range est déjà une fenêtre valide produite par ce module.
 */
export function moveTrimStart(
  range: VideoTrimRange,
  nextStartMs: number,
  durationMs: number,
): VideoTrimRange {
  const minGap = effectiveMinGap(durationMs);
  const maxGap = effectiveMaxGap(durationMs);
  const startMs = Math.max(
    0,
    range.endMs - maxGap,
    Math.min(Math.round(nextStartMs), range.endMs - minGap),
  );
  return { startMs, endMs: range.endMs };
}

/**
 * Déplace la poignée de fin sans toucher au début : elle reste dans la source,
 * ne croise jamais le début et ne crée jamais plus de trois minutes.
 *
 * Précondition : range est déjà une fenêtre valide produite par ce module.
 */
export function moveTrimEnd(
  range: VideoTrimRange,
  nextEndMs: number,
  durationMs: number,
): VideoTrimRange {
  const minGap = effectiveMinGap(durationMs);
  const maxGap = effectiveMaxGap(durationMs);
  const total = Math.max(0, durationMs);
  const endMs = Math.min(
    total,
    range.startMs + maxGap,
    Math.max(Math.round(nextEndMs), range.startMs + minGap),
  );
  return { startMs: range.startMs, endMs };
}

/**
 * La découpe couvre-t-elle déjà toute la vidéo ? Dans ce cas elle n'a rien à
 * envoyer au serveur, comme `isMediaEdited` le fait pour le cadrage.
 */
export function isFullTrimRange(range: VideoTrimRange, durationMs: number): boolean {
  return range.startMs <= 0 && range.endMs >= Math.max(0, durationMs);
}
