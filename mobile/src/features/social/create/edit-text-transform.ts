/**
 * Transformations tactiles du texte incrusté : position sur l'image, échelle au
 * pincement, et rotation à deux doigts.
 *
 * Règles pures, sans React ni React Native, testées sous Node — comme
 * `edit-text.ts`, dont ce module suit le contrat : le client nettoie ce qu'il
 * montre, le serveur ce qu'il stocke (`normalizeMediaEdit`), et les deux
 * tombent d'accord sur les mêmes bornes.
 *
 * Deux choix de fond, hérités de l'échelle du texte :
 *
 * 1. **La position est une fraction du média** (0–1 sur chaque axe, 0,5 =
 *    centré), jamais des points. Le même texte retombe donc au même endroit sur
 *    un aperçu, une vignette de 60 points et un plein écran.
 * 2. **Le centre par défaut n'est jamais stocké** (`null`) : un texte que
 *    l'auteur n'a pas déplacé n'a pas de position à écrire, et la base reste
 *    propre.
 */

import { clampTextScale, type OverlayTextTheme } from './edit-text';

/** Centre du média : la position d'un texte jamais déplacé. */
export const TEXT_CENTER_DEFAULT = 0.5;

/** Bornes de la rotation, en degrés : au-delà, un tour complet ne dit rien. */
export const MIN_TEXT_ROTATION = -180;
export const MAX_TEXT_ROTATION = 180;

/** Précision stockée : trois décimales, comme l'échelle (contraintes 0073/0077). */
const CENTER_PRECISION = 1000;
/** La rotation se garde au dixième de degré : un doigt ne fait pas mieux. */
const ROTATION_PRECISION = 10;

/** Un point de la zone média, en points d'écran. */
export interface Point {
  x: number;
  y: number;
}

/** Centre du texte, en fractions du média (0–1 sur chaque axe). */
export interface TextCenter {
  x: number;
  y: number;
}

/**
 * Ramène un axe dans `margin`–`1 − margin`, arrondi à la précision stockée.
 *
 * `margin` est la part du média que le **demi-bloc** occupe (en fraction) : sans
 * elle, le centre pouvait se poser au bord et la moitié du texte sortait du
 * cadre. Sans marge (défaut), le comportement reste le clamp [0, 1] historique.
 */
export function clampTextAxis(value: number, margin = 0): number {
  if (!Number.isFinite(value)) {
    return TEXT_CENTER_DEFAULT;
  }
  const bounded = Math.min(1 - margin, Math.max(margin, value));
  return Math.round(bounded * CENTER_PRECISION) / CENTER_PRECISION;
}

/**
 * Centre effectif d'un texte : la position stockée, ou le centre du média
 * quand l'auteur ne l'a jamais déplacé.
 */
export function textCenter(
  x?: number | null,
  y?: number | null,
): TextCenter {
  return {
    x: typeof x === 'number' && Number.isFinite(x) ? clampTextAxis(x) : TEXT_CENTER_DEFAULT,
    y: typeof y === 'number' && Number.isFinite(y) ? clampTextAxis(y) : TEXT_CENTER_DEFAULT,
  };
}

/**
 * Position après un glissement d'un doigt.
 *
 * `dx`/`dy` sont des **points d'écran** : on les ramène en fraction du média
 * avant de les ajouter, ce qui rend le geste identique sur une vignette et en
 * plein écran. Une zone non mesurée (`0`) laisse la position intacte plutôt que
 * de la faire sauter à l'infini.
 */
export function textCenterFromDrag(
  start: TextCenter,
  dx: number,
  dy: number,
  width: number,
  height: number,
  blockSize?: { width: number; height: number },
): TextCenter {
  const nextX = width > 0 ? start.x + dx / width : start.x;
  const nextY = height > 0 ? start.y + dy / height : start.y;
  // Le centre ne peut approcher d'un bord que de la moitié du bloc : le texte
  // reste alors entièrement dans le cadre. `Math.min(0.5, …)` borne la marge
  // quand le bloc dépasse le média — l'intervalle `margin`–`1 − margin` reste
  // alors valide (centre forcé au milieu, texte déjà plus large que le cadre).
  const marginX =
    blockSize && width > 0 ? Math.min(0.5, blockSize.width / 2 / width) : 0;
  const marginY =
    blockSize && height > 0 ? Math.min(0.5, blockSize.height / 2 / height) : 0;
  return {
    x: clampTextAxis(nextX, marginX),
    y: clampTextAxis(nextY, marginY),
  };
}

/** Échelle après un pincement : le facteur du geste multiplie l'échelle de départ. */
export function textScaleFromPinch(
  startScale: number,
  pinchFactor: number,
  theme: OverlayTextTheme,
): number {
  if (!Number.isFinite(pinchFactor) || pinchFactor <= 0) {
    return clampTextScale(startScale, theme);
  }
  return clampTextScale(startScale * pinchFactor, theme);
}

/** Ramène un angle dans −180–180, arrondi au dixième de degré. */
export function clampTextRotation(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  // Un tour complet ramène au même cadrage : on borne au lieu d'empiler les tours.
  const wrapped = (((value + MAX_TEXT_ROTATION) % 360) + 360) % 360 - MAX_TEXT_ROTATION;
  // Un demi-tour à droite et un demi-tour à gauche sont le même cadre : on garde
  // le signe du geste, sinon tourner vers la droite afficherait −180.
  const signed = wrapped === MIN_TEXT_ROTATION && value > 0 ? MAX_TEXT_ROTATION : wrapped;
  const bounded = Math.min(MAX_TEXT_ROTATION, Math.max(MIN_TEXT_ROTATION, signed));
  return Math.round(bounded * ROTATION_PRECISION) / ROTATION_PRECISION;
}

/** Rotation effective d'un texte : la valeur stockée, ou 0 (droit). */
export function textRotation(value?: number | null): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clampTextRotation(value)
    : 0;
}

/** Rotation après avoir tourné deux doigts d'un angle donné (en degrés). */
export function rotationFromGesture(startRotation: number, deltaDegrees: number): number {
  return clampTextRotation(startRotation + deltaDegrees);
}

/**
 * Centre à envoyer au serveur : `null` quand le texte n'a pas bougé, pour ne
 * pas salir la publication d'un texte resté au centre.
 */
export function normalizeTextCenter(center: TextCenter): TextCenter | null {
  const x = clampTextAxis(center.x);
  const y = clampTextAxis(center.y);
  return x === TEXT_CENTER_DEFAULT && y === TEXT_CENTER_DEFAULT ? null : { x, y };
}

/** Rotation à envoyer au serveur : `null` quand le texte n'a pas tourné. */
export function normalizeTextRotation(rotation: number): number | null {
  const value = clampTextRotation(rotation);
  return value === 0 ? null : value;
}

/**
 * Position en points du centre du texte dans la zone média : sert à dessiner
 * la bordure de sélection.
 */
export function textCenterPoint(
  center: TextCenter,
  width: number,
  height: number,
): Point {
  return { x: center.x * width, y: center.y * height };
}

/**
 * Décalage en points d'un centre de texte par rapport au centre du média :
 * c'est ce que le rendu applique en translation, donc l'aperçu et le fil
 * partent exactement de la même valeur que l'éditeur.
 */
export function textOffset(
  center: TextCenter,
  width: number,
  height: number,
): Point {
  return {
    x: Math.round((center.x - TEXT_CENTER_DEFAULT) * width),
    y: Math.round((center.y - TEXT_CENTER_DEFAULT) * height),
  };
}
