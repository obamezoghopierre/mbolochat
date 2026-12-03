/**
 * Transformations tactiles du texte incrusté : position sur l'image, échelle au
 * pincement, rotation à deux doigts, et la zone de la corbeille.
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

/** Cadre de la corbeille, en points d'écran, dans la zone média. */
export interface TrashBox {
  /** Centre du cadre. */
  x: number;
  y: number;
  /** Côté du cadre : la cible tactile, plus large que l'icône. */
  size: number;
}

/** Bornes et géométrie de la couche tactile, telles que le thème les définit. */
export interface TextTransformTheme extends OverlayTextTheme {
  textTrashSize: number;
  textTrashBottomInset: number;
  /** Rayon d'aimantation : au-delà, la corbeille reste allumée. */
  textTrashSnapRatio: number;
  /** Échelle du texte pendant qu'il survole la corbeille. */
  textTrashDragScale: number;
  /** Échelle du texte au relâchement sur la corbeille : il finit avalé. */
  textTrashDropScale: number;
}

/** Ramène un axe dans 0–1, arrondi à la précision stockée. */
export function clampTextAxis(value: number): number {
  if (!Number.isFinite(value)) {
    return TEXT_CENTER_DEFAULT;
  }
  const bounded = Math.min(1, Math.max(0, value));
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
): TextCenter {
  const nextX = width > 0 ? start.x + dx / width : start.x;
  const nextY = height > 0 ? start.y + dy / height : start.y;
  return { x: clampTextAxis(nextX), y: clampTextAxis(nextY) };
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
 * Cadre de la corbeille : au bas de la zone média, centré horizontalement,
 * posé à `textTrashBottomInset` du bord bas.
 *
 * La cible tactile est un carré (`textTrashSize`) plus large que l'icône, pour
 * qu'un pouce n'ait pas à viser au pixel près — et elle reste **dans** la zone
 * média, jamais sous la barre d'outils.
 */
export function trashBox(
  areaWidth: number,
  areaHeight: number,
  theme: Pick<TextTransformTheme, 'textTrashSize' | 'textTrashBottomInset'>,
): TrashBox {
  const size = theme.textTrashSize;
  return {
    x: Math.round(areaWidth / 2),
    y: Math.round(areaHeight - theme.textTrashBottomInset - size / 2),
    size,
  };
}

/** Un rectangle en points d'écran : la zone de contact d'un élément. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Deux rectangles se touchent-ils ?
 *
 * Comparaison **inclusive** : un texte posé pile sur le bord de la corbeille
 * compte comme dedans. Un doigt qui s'arrête sur la limite est déjà dans la
 * cible — refuser ce cas ferait rater la suppression d'un pixel, ce qui se lit
 * comme un bug d'application sur un écran tactile.
 */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

/**
 * Zone de contact d'un texte : son bloc mesuré, centré sur le point où l'auteur
 * l'a posé. C'est cette boîte — pas le doigt, pas le centre seul — qui entre en
 * collision avec la corbeille.
 */
export function textBlockRect(
  block: { width: number; height: number },
  center: TextCenter,
  width: number,
  height: number,
): Rect {
  const point = textCenterPoint(center, width, height);
  return {
    x: point.x - block.width / 2,
    y: point.y - block.height / 2,
    width: block.width,
    height: block.height,
  };
}

/** Cadre de la corbeille en rectangle, élargi du facteur d'aimantation. */
export function trashRect(box: TrashBox, snapRatio = 1): Rect {
  const size = box.size * snapRatio;
  return { x: box.x - size / 2, y: box.y - size / 2, width: size, height: size };
}

/**
 * Le bloc de texte entre-t-il dans la corbeille ?
 *
 * Détection géométrique en temps réel : on intersecte la boîte mesurée du texte
 * avec le cadre de la corbeille, à chaque mouvement du doigt. Un texte plus
 * large que la corbeille la touche par son bord — il suffit qu'un coin ou qu'un
 * flanc y entre pour que la cible s'allume.
 */
export function isTextBlockOverTrash(
  block: { width: number; height: number },
  center: TextCenter,
  width: number,
  height: number,
  box: TrashBox,
  snapRatio = 1,
): boolean {
  // Rien de mesuré (ou de dessiné) : aucune collision possible plutôt qu'une
  // suppression au hasard sur une géométrie de zéro.
  if (!(block.width > 0) || !(block.height > 0)) {
    return false;
  }
  return rectsIntersect(
    textBlockRect(block, center, width, height),
    trashRect(box, snapRatio),
  );
}

/**
 * Échelle appliquée pendant que l'élément est sur la corbeille : il rétrécit
 * pour dire « lâche ici et je disparais ». Pure, donc testable et identique
 * partout — l'éditeur ne fait que passer la valeur au rendu.
 */
export function textTrashDragScale(
  theme: Pick<TextTransformTheme, 'textTrashDragScale'>,
): number {
  const value = theme.textTrashDragScale;
  return Number.isFinite(value) && value > 0 && value < 1 ? value : 1;
}

/**
 * Échelle au moment où l'auteur relâche sur la corbeille : le bloc finit de se
 * ranger dedans avant de disparaître. Presque zéro, mais jamais zéro — un bloc
 * de taille nulle ne se dessine plus, et l'engloutissement ne se lirait pas.
 */
export function textTrashDropScale(
  theme: Pick<TextTransformTheme, 'textTrashDropScale'>,
): number {
  const value = theme.textTrashDropScale;
  return Number.isFinite(value) && value > 0 && value < 1 ? value : 0.06;
}

/**
 * Le doigt est-il sur la corbeille ? On compare au **centre du cadre de texte**
 * (et non au doigt) : c'est le texte qu'on jette, pas le point touché.
 *
 * `snapRatio` élargit la cible d'un facteur donné : approcher suffit à
 * allumer la corbeille, sinon il faudrait poser le texte exactement dessus.
 */
export function isOverTrash(
  center: Point,
  box: TrashBox,
  snapRatio = 1,
): boolean {
  const half = (box.size * snapRatio) / 2;
  return Math.abs(center.x - box.x) <= half && Math.abs(center.y - box.y) <= half;
}

/**
 * Position en points du centre du texte dans la zone média : sert à dessiner
 * la bordure de sélection et à savoir si le texte est au-dessus de la corbeille.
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
