import type { PickedAttachment } from '@/features/media/pickMedia';

/**
 * Modèle du montage vidéo, sans React Native : testé sous Node.
 *
 * Le temps est la seule unité stockée (millisecondes) ; les pixels de la
 * timeline sont dérivés (`montage-time.ts`). Un montage ne porte que ce qui a
 * été décidé — les rushes, leurs coupes et leur nom : tout le reste (durée
 * totale, place de chaque extrait) se recalcule.
 *
 * v1 publie une seule vidéo, mais le modèle en accepte plusieurs : c'est
 * l'écran qui limite, pas le type. Les pistes (texte, audio, voix) arrivent à
 * leurs étapes respectives, dans le même objet.
 */

export interface VideoClip {
  id: string;
  /** URI locale du rush (galerie, caméra ou rush de démonstration). */
  uri: string;
  /** Durée native du rush, en millisecondes. */
  durationMs: number;
  width: number;
  height: number;
}

/** Partie conservée d'un rush, en millisecondes depuis son début. */
export interface Trim {
  startMs: number;
  endMs: number;
}

export interface Montage {
  name: string;
  clips: VideoClip[];
  trims: Record<string, Trim>;
  /**
   * Texte incrusté sur le montage. Un seul, comme le contrat serveur : le média
   * porte `text`/`text*` (migrations `0072`–`0080`), pas une liste de calques.
   */
  text: MontageText | null;
}

/**
 * Texte incrusté : mêmes champs que `EditedMedia`, pour que l'éditeur vidéo et
 * l'éditeur de publication parlent au serveur avec la même composition.
 */
export interface MontageText {
  text: string;
  /** Taille en fraction de la largeur du média ; `null` = défaut du thème. */
  scale: number | null;
  font: string | null;
  color: string | null;
  style: string | null;
  align: string | null;
  /** Centre du texte en fractions du cadre ; `null` = centré. */
  x: number | null;
  y: number | null;
  rotation: number | null;
}

export function emptyMontageText(): MontageText {
  return {
    text: "",
    scale: null,
    font: null,
    color: null,
    style: null,
    align: null,
    x: null,
    y: null,
    rotation: null,
  };
}

/** Un extrait placé sur la timeline : sa coupe et sa position. */
export interface PlacedClip {
  clip: VideoClip;
  trim: Trim;
  /** Début de l'extrait sur la timeline. */
  startMs: number;
  /** Fin de l'extrait sur la timeline. */
  endMs: number;
}

/** En dessous, un extrait n'a plus de sens : on ne peut plus le voir ni le couper. */
export const MIN_TRIM_MS = 500;

/**
 * Plafond de publication d'une vidéo (3 min), comme le contrôle serveur
 * (`MAX_VIDEO_DURATION_MS`). La fenêtre ne peut pas dépasser cette durée, même
 * si le rush est plus long : c'est ce qui sera publié, pas le fichier.
 */
export const MAX_TRIM_WINDOW_MS = 180_000;

/** Pas d'aimantation des poignées : 100 ms, la précision d'un montage. */
export const TRIM_SNAP_MS = 100;

/** Bornes un peu larges : la scène s'adapte au rush, pas l'inverse. */
export const MIN_CLIP_ASPECT = 9 / 16;
export const MAX_CLIP_ASPECT = 1.91;

export function createMontage(clips: readonly VideoClip[], name: string): Montage {
  const trims: Record<string, Trim> = {};
  for (const clip of clips) {
    trims[clip.id] = { startMs: 0, endMs: Math.max(clip.durationMs, MIN_TRIM_MS) };
  }
  return { name, clips: [...clips], trims, text: null };
}

/** Coupe d'un rush ; un rush sans entrée est montré en entier. */
export function trimOf(montage: Montage, clipId: string): Trim {
  const known = montage.trims[clipId];
  if (known) {
    return known;
  }
  const clip = montage.clips.find((entry) => entry.id === clipId);
  const endMs = clip ? clip.durationMs : 0;
  return { startMs: 0, endMs };
}

/** Place les extraits bout à bout, dans l'ordre du montage. */
export function placedClips(montage: Montage): PlacedClip[] {
  let cursor = 0;
  return montage.clips.map((clip) => {
    const trim = trimOf(montage, clip.id);
    const startMs = cursor;
    // Une coupe incohérente (import, changement de durée) ne doit pas produire
    // une durée négative : la timeline resterait bloquée sur une largeur nulle.
    const durationMs = Math.max(0, trim.endMs - trim.startMs);
    cursor += durationMs;
    return { clip, trim, startMs, endMs: startMs + durationMs };
  });
}

/** Durée du montage entier, en millisecondes. */
export function montageDurationMs(montage: Montage): number {
  const placed = placedClips(montage);
  return placed.length === 0 ? 0 : placed[placed.length - 1].endMs;
}

/**
 * Annonce la durée réelle d'un rush, une fois le lecteur prêt : le sélecteur
 * peut se tromper sur un fichier exotique, et un rush de démonstration n'a
 * aucune durée connue à la création. La coupe « entière » suit la nouvelle
 * durée ; une coupe déjà choisie est seulement ramenée dans les bornes.
 */
export function setClipDuration(
  montage: Montage,
  clipId: string,
  durationMs: number,
): Montage {
  if (durationMs <= 0) {
    return montage;
  }
  const clip = montage.clips.find((entry) => entry.id === clipId);
  if (!clip || clip.durationMs === durationMs) {
    return montage;
  }
  const previous = trimOf(montage, clipId);
  const wasWhole = previous.startMs === 0 && previous.endMs === Math.max(clip.durationMs, MIN_TRIM_MS);
  const nextTrim: Trim = wasWhole
    ? { startMs: 0, endMs: durationMs }
    : clampTrim(previous, durationMs);
  return {
    ...montage,
    clips: montage.clips.map((entry) =>
      entry.id === clipId ? { ...entry, durationMs } : entry,
    ),
    trims: { ...montage.trims, [clipId]: nextTrim },
  };
}

/** Ramène une coupe dans les bornes du rush, sans jamais descendre sous `MIN_TRIM_MS`. */
export function clampTrim(trim: Trim, durationMs: number): Trim {
  const total = Math.max(durationMs, MIN_TRIM_MS);
  const startMs = Math.min(Math.max(0, Math.round(trim.startMs)), total - MIN_TRIM_MS);
  const endMs = Math.min(Math.max(startMs + MIN_TRIM_MS, Math.round(trim.endMs)), total);
  return { startMs, endMs };
}

/** Applique une coupe à un rush, en la gardant valide. */
export function setTrim(montage: Montage, clipId: string, trim: Trim): Montage {
  const clip = montage.clips.find((entry) => entry.id === clipId);
  if (!clip) {
    return montage;
  }
  const current = trimOf(montage, clipId);
  const next = clampTrim(trim, clip.durationMs);
  if (next.startMs === current.startMs && next.endMs === current.endMs) {
    return montage;
  }
  return { ...montage, trims: { ...montage.trims, [clipId]: next } };
}

export function renameMontage(montage: Montage, name: string): Montage {
  const clean = name.trim();
  return clean.length === 0 || clean === montage.name ? montage : { ...montage, name: clean };
}

/** Dimensions annoncées par le lecteur, ramenées à un ratio affichable. */
export function clipAspect(width: number, height: number): number {
  if (width <= 0 || height <= 0) {
    return 9 / 16;
  }
  return Math.min(MAX_CLIP_ASPECT, Math.max(MIN_CLIP_ASPECT, width / height));
}

/** Un rush choisi dans la galerie ou filmé : ce que l'éditeur sait de lui. */
export function clipFromAttachment(asset: PickedAttachment): VideoClip | null {
  if (asset.kind !== 'video') {
    return null;
  }
  return {
    // L'URI identifie le rush dans le montage : deux sélections du même fichier
    // sont le même extrait, comme dans l'éditeur de publication.
    id: asset.uri,
    uri: asset.uri,
    durationMs: asset.durationMs ?? 0,
    width: asset.width ?? 0,
    height: asset.height ?? 0,
  };
}

/** Rush de démonstration, sans métadonnées connues avant le chargement. */
export function demoClip(uri: string): VideoClip {
  return { id: uri, uri, durationMs: 0, width: 0, height: 0 };
}


/**
 * Fenêtre de lecture d'un extrait, en millisecondes dans le fichier.
 *
 * C'est le contrat de la découpe vidéo du serveur (`trimStartMs`/`trimEndMs`,
 * migration `0081`) : la lecture commence à `startMs`, s'arrête à `endMs` et
 * boucle. Aucun lecteur ne doit montrer une image hors de cette fenêtre.
 */
export interface PlaybackWindow {
  startMs: number;
  endMs: number;
  durationMs: number;
}

export function playbackWindow(placed: PlacedClip): PlaybackWindow {
  const startMs = Math.max(0, placed.trim.startMs);
  const endMs = Math.max(startMs, placed.trim.endMs);
  return { startMs, endMs, durationMs: endMs - startMs };
}

/**
 * Champs de découpe envoyés dans `mediaEdits`, tels que le DTO serveur les
 * attend (`trimStartMs`/`trimEndMs`, entiers en millisecondes). Une fenêtre qui
 * couvre tout le rush n'est pas envoyée : c'est le rendu brut du serveur.
 */
export function toMediaTrimEdit(
  trim: Trim,
  durationMs: number,
): { trimStartMs?: number; trimEndMs?: number } {
  const startMs = Math.max(0, Math.round(trim.startMs));
  const endMs = Math.max(startMs, Math.round(trim.endMs));
  if (endMs - startMs <= 0) {
    return {};
  }
  const coversWholeClip = startMs === 0 && (durationMs <= 0 || endMs >= durationMs);
  return coversWholeClip ? {} : { trimStartMs: startMs, trimEndMs: endMs };
}


/**
 * Nouvelle fenêtre quand l'auteur déplace une poignée.
 *
 * Fonction pure : la timeline ne fait que convertir des pixels en millisecondes
 * et appeler ceci, ce qui rend les bornes testables — poignée qui ne franchit
 * pas l'autre, durée minimale, plafond de publication.
 */
export function trimFromHandle(
  trim: Trim,
  handle: 'start' | 'end',
  targetMs: number,
  clipDurationMs: number,
): Trim {
  const snapped = Math.round(targetMs / TRIM_SNAP_MS) * TRIM_SNAP_MS;
  if (handle === 'start') {
    const startMs = Math.min(Math.max(0, snapped), trim.endMs - MIN_TRIM_MS);
    return clampTrim({ startMs, endMs: trim.endMs }, clipDurationMs);
  }
  const maxEndMs = Math.min(
    Math.max(clipDurationMs, MIN_TRIM_MS),
    trim.startMs + MAX_TRIM_WINDOW_MS,
  );
  const endMs = Math.min(Math.max(trim.startMs + MIN_TRIM_MS, snapped), maxEndMs);
  return clampTrim({ startMs: trim.startMs, endMs }, clipDurationMs);
}


/**
 * Pose ou retire le texte incrusté du montage. Un texte vide retire la
 * composition : c'est l'état « aucun texte », que le serveur stocke `null`.
 */
export function setMontageText(montage: Montage, text: string): Montage {
  if (text.length === 0) {
    return montage.text === null ? montage : { ...montage, text: null };
  }
  const base = montage.text ?? emptyMontageText();
  if (base.text === text) {
    return montage;
  }
  return { ...montage, text: { ...base, text } };
}

/**
 * Champs `text*` envoyés dans `mediaEdits`. Un texte fait d'espaces ne part
 * pas ; les habillages (taille, police, couleur, style, alignement, position,
 * rotation) ne partent qu'avec un texte, comme dans l'éditeur de publication.
 */
export function toMediaTextEdit(text: MontageText | null): {
  text?: string;
  textScale?: number;
  textFont?: string;
  textColor?: string;
  textStyle?: string;
  textAlign?: string;
  textX?: number;
  textY?: number;
  textRotation?: number;
} {
  const value = text?.text.trim();
  if (!text || !value) {
    return {};
  }
  const edit: ReturnType<typeof toMediaTextEdit> = { text: value };
  if (text.scale !== null) {
    edit.textScale = text.scale;
  }
  if (text.font !== null) {
    edit.textFont = text.font;
  }
  if (text.color !== null) {
    edit.textColor = text.color;
  }
  if (text.style !== null) {
    edit.textStyle = text.style;
  }
  if (text.align !== null) {
    edit.textAlign = text.align;
  }
  if (text.x !== null && text.y !== null) {
    edit.textX = text.x;
    edit.textY = text.y;
  }
  if (text.rotation !== null) {
    edit.textRotation = text.rotation;
  }
  return edit;
}

/** Habillage du texte : tout ce qui n'est pas le texte lui-même. */
export type MontageTextDressing = Partial<Omit<MontageText, 'text'>>;

/**
 * Applique un habillage au texte du montage — police, couleur, style,
 * alignement, taille, position, rotation — sans toucher au texte.
 *
 * Sans texte encore posé, l'habillage crée la composition vide : l'auteur peut
 * régler la police ou la couleur avant d'écrire, et son choix l'attend. Une
 * valeur identique à celle déjà en place ne rend pas un nouveau montage.
 */
export function dressMontageText(
  montage: Montage,
  patch: MontageTextDressing,
): Montage {
  const base = montage.text ?? emptyMontageText();
  const keys = Object.keys(patch) as (keyof MontageTextDressing)[];
  const unchanged = keys.every((key) => base[key] === patch[key]);
  return unchanged ? montage : { ...montage, text: { ...base, ...patch } };
}
