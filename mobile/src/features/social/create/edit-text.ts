/**
 * Texte incrusté sur un média : règles pures, partagées par l'éditeur et par
 * l'affichage. Ni React ni React Native ici, donc testable sous Node — c'est
 * aussi le contrat que suit le serveur (`normalizeMediaEdit` côté API) : le
 * client nettoie ce qu'il montre, le serveur ce qu'il stocke, et les deux
 * tombent d'accord.
 *
 * La taille est une **échelle** (fraction de la largeur du média), jamais des
 * points : c'est ce qui fait qu'un texte réglé dans l'éditeur se retrouve au
 * même endroit et à la même proportion dans le fil, en détail et sur une
 * vignette. L'échelle vient de la barre de redimensionnement, ou du défaut du
 * thème quand l'auteur n'y a pas touché.
 *
 * Les bornes géométriques viennent du thème (`EditorMetrics`), passé en
 * argument : ce module ne connaît aucune valeur de design en dur.
 */

/** Longueur maximale acceptée, alignée sur la contrainte de la base (0072). */
export const MAX_OVERLAY_TEXT = 300;

/** Bornes du texte incrusté, telles que `EditorMetrics` les définit. */
export interface OverlayTextTheme {
  textOverlaySize: number;
  textOverlayRatio: number;
  textOverlayMinSize: number;
  textOverlayMaxLines: number;
  textScaleMin: number;
  textScaleMax: number;
}

/**
 * Ramène une échelle dans ses bornes, arrondie au millième : le serveur stocke
 * trois décimales (contrainte `CHECK` de la migration `0073`), on ne lui envoie
 * donc jamais plus de précision qu'il n'en garde.
 */
export function clampTextScale(scale: number, theme: OverlayTextTheme): number {
  if (!Number.isFinite(scale)) {
    return theme.textOverlayRatio;
  }
  const bounded = Math.min(theme.textScaleMax, Math.max(theme.textScaleMin, scale));
  return Math.round(bounded * 1000) / 1000;
}

/**
 * Taille du texte incrusté pour une largeur de média donnée.
 *
 * `scale` est la fraction de la largeur choisie par l'auteur ; absente, on
 * prend le défaut du thème (ce que portent les publications d'avant la barre de
 * redimensionnement). Seule une borne basse s'applique : sur une vignette de
 * 60 points, 3 % ne feraient pas deux points de haut.
 */
export function overlayTextSize(
  width: number,
  theme: OverlayTextTheme,
  scale?: number | null,
): number {
  if (!(width > 0)) {
    return theme.textOverlaySize;
  }
  const ratio = typeof scale === 'number' && Number.isFinite(scale)
    ? clampTextScale(scale, theme)
    : theme.textOverlayRatio;
  return Math.max(theme.textOverlayMinSize, Math.round(width * ratio));
}

/**
 * Échelle obtenue en faisant glisser le curseur de la barre verticale.
 *
 * `dragUp` est la distance parcourue **vers le haut** (positive quand le doigt
 * monte) sur `trackLength` points de course : glisser vers le haut agrandit le
 * texte, vers le bas le réduit. La course complète couvre toute l'amplitude
 * autorisée, ce qui rend le geste prévisible quelle que soit la taille de
 * l'écran.
 */
export function textScaleFromDrag(
  startScale: number,
  dragUp: number,
  trackLength: number,
  theme: OverlayTextTheme,
): number {
  if (!(trackLength > 0)) {
    return clampTextScale(startScale, theme);
  }
  const span = theme.textScaleMax - theme.textScaleMin;
  return clampTextScale(startScale + (dragUp / trackLength) * span, theme);
}

/**
 * Position du curseur sur la barre, de 0 (échelle minimale, en bas) à 1
 * (échelle maximale, en haut). Sert au rendu : le curseur et le texte suivent
 * toujours la même valeur, dans les deux sens.
 */
export function textScaleToProgress(scale: number, theme: OverlayTextTheme): number {
  const span = theme.textScaleMax - theme.textScaleMin;
  if (!(span > 0)) {
    return 1;
  }
  const bounded = clampTextScale(scale, theme);
  return (bounded - theme.textScaleMin) / span;
}

/**
 * Nettoie le texte posé sur un média, exactement comme le serveur : fins de
 * ligne unifiées, espaces de fin de ligne retirés, lignes vides de bord
 * supprimées (celles du milieu sont un saut de ligne voulu), `maxLines` lignes
 * au plus.
 *
 * Un texte vide ou fait de blancs vaut `null` : l'absence de texte est un état
 * réel, et la base refuse la chaîne vide.
 */
export function normalizeOverlayText(
  text: string | null | undefined,
  maxLines: number,
): string | null {
  if (typeof text !== 'string') {
    return null;
  }
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, index, all) => {
      // Les lignes vides de bord disparaissent, celles du milieu restent :
      // c'est un saut de ligne voulu par l'auteur.
      const edge = index === 0 || index === all.length - 1;
      return !(edge && line.trim().length === 0);
    });
  const value = lines.slice(0, maxLines).join('\n').trim();
  return value.length > 0 ? value.slice(0, MAX_OVERLAY_TEXT) : null;
}
