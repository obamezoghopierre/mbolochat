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
  /**
   * Animation du texte (panneau Animation) : identifiant du catalogue
   * (`pop`, `typewriter`…). `null` = immobile, le rendu par défaut.
   */
  animation: string | null;
  /**
   * Fenêtre d'affichage du texte, en millisecondes du montage. `null` sur les
   * deux = texte visible pendant tout le clip. La fin est toujours après le
   * début ; le serveur retombe sur « tout le clip » si la paire est incohérente.
   */
  startMs: number | null;
  endMs: number | null;
  /**
   * Durée de l'animation, en millisecondes ; `null` = rythme propre au preset.
   * Le preset est étiré ou compressé sur cette durée.
   */
  animationDurationMs: number | null;
  /** Animation jouée en boucle pendant la fenêtre du texte. */
  animationLoop: boolean;
  /**
   * Effet du texte (panneau Effets) : identifiant du catalogue (`neon`,
   * `hard-shadow`…). `null` = aucun effet.
   */
  effect: string | null;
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
    animation: null,
    startMs: null,
    endMs: null,
    animationDurationMs: null,
    animationLoop: false,
    effect: null,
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

/**
 * Fenêtre proposée à l'ouverture : le rush entier jusqu'au plafond de
 * publication, puis ses premières minutes. Reprend le comportement de
 * l'ancien écran de découpe, retiré au profit de cet éditeur (E1 du plan) :
 * sans cela, un rush de plus de trois minutes s'ouvrirait sur une fenêtre
 * que le serveur refuse. Une durée inconnue (0) part sur le minimum, que
 * `setClipDuration` étendra ensuite — toujours plafonnée, ici aussi.
 */
export function initialTrim(durationMs: number): Trim {
  const total = Math.max(0, Math.round(durationMs));
  return {
    startMs: 0,
    endMs: Math.min(Math.max(total, MIN_TRIM_MS), MAX_TRIM_WINDOW_MS),
  };
}

export function createMontage(clips: readonly VideoClip[], name: string): Montage {
  const trims: Record<string, Trim> = {};
  for (const clip of clips) {
    trims[clip.id] = initialTrim(clip.durationMs);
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
  const wasWhole = previous.startMs === 0 && previous.endMs === initialTrim(clip.durationMs).endMs;
  const nextTrim: Trim = wasWhole ? initialTrim(durationMs) : clampTrim(previous, durationMs);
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
  textAnimation?: string;
  textStartMs?: number;
  textEndMs?: number;
  textAnimationDurationMs?: number;
  textAnimationLoop?: boolean;
  textEffect?: string;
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
  if (text.animation !== null) {
    edit.textAnimation = text.animation;
  }
  if (text.startMs !== null && text.endMs !== null) {
    edit.textStartMs = text.startMs;
    edit.textEndMs = text.endMs;
  }
  if (text.animationDurationMs !== null) {
    edit.textAnimationDurationMs = text.animationDurationMs;
  }
  if (text.animationLoop) {
    edit.textAnimationLoop = true;
  }
  if (text.effect !== null) {
    edit.textEffect = text.effect;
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

/**
 * Historique annuler/rétablir du montage (les deux boutons du transport,
 * comme la capture). Pur et borné : l'écran décide ce qui crée une étape
 * (`pushHistory`) et ce qui fusionne dans l'étape précédente
 * (`replacePresent`) — la frappe continue dans la feuille Texte ne doit pas
 * compter un pas par caractère, et la durée réelle du rush, qui n'est pas
 * une action de l'auteur, ne doit pas être annulable.
 */
export interface MontageHistory {
  /** États précédents, du plus ancien au plus récent (présent exclu). */
  past: Montage[];
  present: Montage;
  /** États annulés, restaurables par rétablir (le prochain en tête). */
  future: Montage[];
}

/** Au-delà, les étapes les plus anciennes tombent : les garder sans fin grossirait l'écran pour rien. */
export const HISTORY_LIMIT = 50;

export function createHistory(initial: Montage): MontageHistory {
  return { past: [], present: initial, future: [] };
}

export function canUndoHistory(history: MontageHistory): boolean {
  return history.past.length > 0;
}

export function canRedoHistory(history: MontageHistory): boolean {
  return history.future.length > 0;
}

/**
 * Enregistre une action de l'auteur : l'état courant devient annulable et le
 * futur est abandonné (toute action nouvelle invalide le rétablir, comme
 * dans tout éditeur). Un montage inchangé — même référence, ce que rendent
 * les mutations pures ci-dessus quand rien ne change — ne crée pas d'étape.
 */
export function pushHistory(history: MontageHistory, next: Montage): MontageHistory {
  if (next === history.present) {
    return history;
  }
  const past = [...history.past, history.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [] };
}

/**
 * Remplace le présent sans créer d'étape ni toucher au futur : la frappe
 * fusionnée avec l'étape précédente, et la synchronisation de la durée
 * réelle du rush.
 */
export function replacePresent(history: MontageHistory, next: Montage): MontageHistory {
  return next === history.present ? history : { ...history, present: next };
}

export function undoHistory(history: MontageHistory): MontageHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) {
    return history;
  }
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory(history: MontageHistory): MontageHistory {
  const next = history.future[0];
  if (!next) {
    return history;
  }
  return {
    past: [...history.past, history.present].slice(-HISTORY_LIMIT),
    present: next,
    future: history.future.slice(1),
  };
}
