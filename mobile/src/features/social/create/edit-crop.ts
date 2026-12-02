import type { MediaCrop } from '@/lib/types';

/**
 * Mathématique du recadrage de l'éditeur, sans React Native ni module natif :
 * testée sous Node.
 *
 * Conventions, identiques partout (aperçu, fil, base) :
 * - le média a des dimensions natives `naturalWidth × naturalHeight` ;
 * - un cadrage est une fenêtre en **fractions** du média : `x`, `y` = coin
 *   haut-gauche, `w`, `h` = taille, tous dans 0–1 ;
 * - `null` = média entier.
 *
 * Une fraction plutôt que des pixels : le cadrage se rejoue à l'identique sur
 * n'importe quel écran, et c'est exactement ce que le serveur stocke.
 */

/** Ratios proposés dans l'éditeur, dans l'ordre d'Instagram. */
export const EDITOR_ASPECTS = [
  { key: 'original', label: 'Original', ratio: null },
  { key: 'square', label: 'Carré', ratio: 1 },
  { key: 'portrait', label: 'Portrait', ratio: 4 / 5 },
  { key: 'landscape', label: 'Paysage', ratio: 16 / 9 },
] as const;

export type EditorAspectKey = (typeof EDITOR_ASPECTS)[number]['key'];

/** Cadrage « média entier » : ce que la base stocke quand rien n'est modifié. */
export const FULL_CROP: MediaCrop = { x: 0, y: 0, w: 1, h: 1 };

/** Ramène une valeur dans `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
  'worklet';
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

/** Cadrage effectif : `null` devient le média entier. */
export function effectiveCrop(crop: MediaCrop | null | undefined): MediaCrop {
  return crop ?? FULL_CROP;
}

/**
 * Deux cadrages sont-ils équivalents ? Comparaison à l'epsilon près : les
 * gestes produisent des flottants comme 0.9999999 qu'on ne veut pas stocker
 * comme un cadrage « modifié ».
 */
export function cropEquals(
  a: MediaCrop | null | undefined,
  b: MediaCrop | null | undefined,
): boolean {
  if (a === null || a === undefined) {
    return b === null || b === undefined || cropEqualsRaw(b, FULL_CROP);
  }
  if (b === null || b === undefined) {
    return cropEqualsRaw(a, FULL_CROP);
  }
  return cropEqualsRaw(a, b);
}

function cropEqualsRaw(a: MediaCrop, b: MediaCrop): boolean {
  const epsilon = 0.0001;
  return (
    Math.abs(a.x - b.x) < epsilon &&
    Math.abs(a.y - b.y) < epsilon &&
    Math.abs(a.w - b.w) < epsilon &&
    Math.abs(a.h - b.h) < epsilon
  );
}

/**
 * Cadrage qui isole le plus grand rectangle du ratio demandé, centré sur le
 * cadrage courant. C'est ce que fait Instagram quand on choisit un format :
 * la photo n'est pas écrasée, elle est rognée au bon ratio.
 *
 * `ratio = null` (Original) rend le cadrage courant, borné au média.
 */
export function cropForAspect(
  crop: MediaCrop | null,
  naturalWidth: number,
  naturalHeight: number,
  ratio: number | null,
): MediaCrop {
  const base = effectiveCrop(crop);
  if (ratio === null) {
    return clampCrop(base);
  }
  if (!(naturalWidth > 0) || !(naturalHeight > 0) || !(ratio > 0)) {
    return clampCrop(base);
  }
  // Dimensions du cadrage courant en pixels natifs.
  const baseWidthPx = base.w * naturalWidth;
  const baseHeightPx = base.h * naturalHeight;
  // Plus grand rectangle du ratio voulu qui tient dans le cadrage courant.
  let widthPx = baseWidthPx;
  let heightPx = widthPx / ratio;
  if (heightPx > baseHeightPx) {
    heightPx = baseHeightPx;
    widthPx = heightPx * ratio;
  }
  // Centré sur le cadrage courant, puis ramené dans les bornes du média.
  const centerX = (base.x + base.w / 2) * naturalWidth;
  const centerY = (base.y + base.h / 2) * naturalHeight;
  const xPx = clamp(
    centerX - widthPx / 2,
    0,
    Math.max(0, naturalWidth - widthPx),
  );
  const yPx = clamp(
    centerY - heightPx / 2,
    0,
    Math.max(0, naturalHeight - heightPx),
  );
  return clampCrop({
    x: xPx / naturalWidth,
    y: yPx / naturalHeight,
    w: widthPx / naturalWidth,
    h: heightPx / naturalHeight,
  });
}

/** Ramène un cadrage dans le média, sans changer son ratio quand c'est possible. */
export function clampCrop(crop: MediaCrop): MediaCrop {
  'worklet';
  const w = clamp(crop.w, 0.0001, 1);
  const h = clamp(crop.h, 0.0001, 1);
  const x = clamp(crop.x, 0, 1 - w);
  const y = clamp(crop.y, 0, 1 - h);
  return { x, y, w, h };
}

/**
 * Ratio affiché du cadrage, en pixels. C'est lui qui décide de la forme de
 * la fenêtre de recadrage à l'écran — et il vaut `null` tant qu'on ne connaît
 * pas les dimensions natives (vidéo pas encore chargée).
 */
export function cropAspect(
  crop: MediaCrop | null,
  naturalWidth: number,
  naturalHeight: number,
): number | null {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
    return null;
  }
  const c = effectiveCrop(crop);
  return (c.w * naturalWidth) / (c.h * naturalHeight);
}

/**
 * Bornes du ratio affichable : Instagram n'accepte pas un média plus étroit
 * que 4:5 ni plus large que 1.91:1 dans le fil — le reste est rogné.
 *
 * Recopiées ici plutôt qu'importées de `theme.ts` : ce module doit rester pur
 * pour être testé sous Node, et `theme.ts` tire React Native. Les valeurs sont
 * les mêmes que `EditorMetrics.minAspect`/`maxAspect`, vérifiées par test.
 */
const FEED_MIN_ASPECT = 4 / 5;
const FEED_MAX_ASPECT = 1.91;

export function clampFeedAspect(aspect: number): number {
  return clamp(aspect, FEED_MIN_ASPECT, FEED_MAX_ASPECT);
}

/**
 * Taille de la fenêtre de recadrage à l'écran, telle qu'elle doit tenir dans
 * une zone disponible. Le média est toujours montré en entier (`cover`) dans
 * cette fenêtre ; la fenêtre, elle, garde le ratio du cadrage.
 */
export function cropWindowSize(
  aspect: number,
  availableWidth: number,
  availableHeight: number,
): { width: number; height: number } {
  if (availableWidth <= 0 || availableHeight <= 0 || !(aspect > 0)) {
    return { width: 0, height: 0 };
  }
  // On part de la largeur : le média occupe l'écran, la hauteur suit.
  let width = availableWidth;
  let height = width / aspect;
  if (height > availableHeight) {
    height = availableHeight;
    width = height * aspect;
  }
  return { width: Math.round(width), height: Math.round(height) };
}

/**
 * Convertit un déplacement à l'écran en déplacement de cadrage.
 *
 * Le doigt pousse le média : le cadrage recule. La taille affichée du média
 * entier se déduit du cadrage : la fenêtre montre `crop.w` de sa largeur, donc
 * le média entier fait `windowWidth / crop.w`. Utiliser l'échelle « cover » du
 * média brut serait faux dès que le cadrage n'a pas le ratio du média (carré
 * sur une photo portrait, par exemple) : le geste irait à la mauvaise vitesse.
 */
export function translateCrop(
  crop: MediaCrop,
  deltaXPx: number,
  deltaYPx: number,
  naturalWidth: number,
  naturalHeight: number,
  windowWidth: number,
  windowHeight: number,
): MediaCrop {
  'worklet';
  const displayedWidth = crop.w > 0 ? windowWidth / crop.w : naturalWidth;
  const displayedHeight = crop.h > 0 ? windowHeight / crop.h : naturalHeight;
  if (!(displayedWidth > 0) || !(displayedHeight > 0)) {
    return crop;
  }
  return clampCrop({
    ...crop,
    x: crop.x - deltaXPx / displayedWidth,
    y: crop.y - deltaYPx / displayedHeight,
  });
}

/**
 * Applique un pincement au cadrage : zoomer réduit `w`/`h` autour du point
 * pincé, dézoomer l'agrandit jusqu'au média entier (jamais au-delà).
 *
 * `focusX`/`focusY` sont normalisés (0–1) dans la **fenêtre affichée** : le
 * point du média sous les doigts reste sous les doigts.
 */
export function zoomCrop(
  crop: MediaCrop,
  scaleFactor: number,
  focusX: number,
  focusY: number,
): MediaCrop {
  'worklet';
  if (!(scaleFactor > 0)) {
    return crop;
  }
  // Le nouveau cadrage est réduit d'autant : zoomer multiplie la taille
  // apparente, donc divise la fenêtre de cadrage.
  const nextW = clamp(crop.w / scaleFactor, 0.0001, 1);
  const nextH = clamp(crop.h / scaleFactor, 0.0001, 1);
  // Point du média sous le doigt, avant zoom.
  const anchorX = crop.x + crop.w * focusX;
  const anchorY = crop.y + crop.h * focusY;
  return clampCrop({
    x: anchorX - nextW * focusX,
    y: anchorY - nextH * focusY,
    w: nextW,
    h: nextH,
  });
}

/**
 * Réinitialise le cadrage sur le média entier, en gardant le ratio demandé.
 * C'est le geste « annuler le recadrage » de l'éditeur.
 */
export function resetCropForAspect(
  naturalWidth: number,
  naturalHeight: number,
  ratio: number | null,
): MediaCrop {
  return cropForAspect(FULL_CROP, naturalWidth, naturalHeight, ratio);
}

/**
 * Style de rendu du média dans sa fenêtre de recadrage : le média est placé
 * en absolu, à sa taille affichée, décalé pour que le cadrage tombe pile dans
 * la fenêtre. C'est exactement ce que le fil devra reproduire pour rejouer le
 * même cadrage — d'où l'export d'une seule fonction pour les deux.
 */
export function cropImageFrame(
  crop: MediaCrop,
  naturalWidth: number,
  naturalHeight: number,
  windowWidth: number,
  windowHeight: number,
): { width: number; height: number; left: number; top: number } {
  // L'échelle se déduit du zoom : la fenêtre montre `crop.w` du média sur
  // toute sa largeur, donc le média entier fait `windowWidth / crop.w`.
  // C'est indépendant du `cover` : la fenêtre a déjà le ratio du cadrage.
  const width = crop.w > 0 ? windowWidth / crop.w : naturalWidth;
  const height = crop.h > 0 ? windowHeight / crop.h : naturalHeight;
  return {
    width,
    height,
    left: -crop.x * width,
    top: -crop.y * height,
  };
}

/** Rotation normalisée dans `[0, 360)`. */
export function normalizeRotation(rotation: number): number {
  return ((rotation % 360) + 360) % 360;
}

/**
 * Dimensions natives du média **après** rotation : un quart de tour échange
 * largeur et hauteur. C'est dans cet espace que vit le cadrage stocké.
 */
export function rotatedSize(
  width: number,
  height: number,
  rotation: number,
): { width: number; height: number } {
  const turn = normalizeRotation(rotation);
  return turn === 90 || turn === 270
    ? { width: height, height: width }
    : { width, height };
}

/**
 * Ratio visible d'un média composé (rotation puis cadrage), dans l'espace
 * tourné. C'est lui qui doit dimensionner la fenêtre du fil : sinon un cadrage
 * carré dans un cadre 4:3 serait étiré.
 *
 * `null` tant que les dimensions natives ne sont pas connues.
 */
export function mediaAspect(
  crop: MediaCrop | null | undefined,
  rotation: number,
  naturalWidth: number,
  naturalHeight: number,
): number | null {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
    return null;
  }
  const size = rotatedSize(naturalWidth, naturalHeight, rotation);
  const c = effectiveCrop(crop);
  return (c.w * size.width) / (c.h * size.height);
}

/**
 * Cadrage réellement visible quand la fenêtre n'a pas le ratio du cadrage.
 *
 * Le fil partage un seul cadre pour tout un carrousel (celui de la première
 * diapositive) et borne les ratios extrêmes. Une diapositive dont le cadrage a
 * un autre ratio doit alors **couvrir** ce cadre, comme Instagram : on garde
 * le centre du cadrage et on rogne l'excédent sur l'axe le plus long, jamais
 * on n'ajoute de bandes.
 *
 * Quand les ratios coïncident — le cas normal de l'éditeur — le cadrage est
 * rendu tel quel.
 */
export function coverCrop(
  crop: MediaCrop | null | undefined,
  rotation: number,
  naturalWidth: number,
  naturalHeight: number,
  windowWidth: number,
  windowHeight: number,
): MediaCrop {
  const size = rotatedSize(naturalWidth, naturalHeight, rotation);
  const c = effectiveCrop(crop);
  const windowAspect = windowWidth / windowHeight;
  const cropWidth = c.w * size.width;
  const cropHeight = c.h * size.height;
  if (
    !(size.width > 0) ||
    !(size.height > 0) ||
    !(windowAspect > 0) ||
    !(cropWidth > 0) ||
    !(cropHeight > 0)
  ) {
    return clampCrop(c);
  }
  if (cropWidth / cropHeight > windowAspect) {
    const width = cropHeight * windowAspect;
    return clampCrop({
      x: c.x + (c.w - width / size.width) / 2,
      y: c.y,
      w: width / size.width,
      h: c.h,
    });
  }
  const height = cropWidth / windowAspect;
  return clampCrop({
    x: c.x,
    y: c.y + (c.h - height / size.height) / 2,
    w: c.w,
    h: height / size.height,
  });
}

/**
 * Géométrie du média **non tourné** à rendre dans une fenêtre de cadrage.
 *
 * La fenêtre a le ratio du cadrage, ou celui d'un cadre partagé. Le cadrage est
 * d'abord ajusté pour couvrir la fenêtre (`coverCrop`), puis le média est
 * affiché à sa taille native mise à l'échelle et tourné autour de son centre :
 * sa boîte englobante tournée couvre exactement la zone visible. On centre donc
 * la vue sur le centre de cette zone, et `rotation` est appliquée par le rendu.
 *
 * Sans rotation, on retrouve exactement `cropImageFrame` quand les ratios
 * coïncident.
 */
export function mediaFrame(
  crop: MediaCrop | null | undefined,
  rotation: number,
  naturalWidth: number,
  naturalHeight: number,
  windowWidth: number,
  windowHeight: number,
  /**
   * Miroir horizontal : la fenêtre montre la copie retournée du **même**
   * cadrage. La vue est ensuite retournée par `MediaFrame` (`scaleX(-1)` autour
   * du centre de la fenêtre), donc il faut décaler la boîte de
   * `1 - x - w` pour que le contenu reste en place : sans ce décalage, le
   * miroir changerait aussi la zone montrée.
   */
  mirrored = false,
): { width: number; height: number; left: number; top: number; rotation: number } {
  const turn = normalizeRotation(rotation);
  const size = rotatedSize(naturalWidth, naturalHeight, turn);
  if (
    !(naturalWidth > 0) ||
    !(naturalHeight > 0) ||
    !(size.width > 0) ||
    !(windowWidth > 0) ||
    !(windowHeight > 0)
  ) {
    return { width: windowWidth, height: windowHeight, left: 0, top: 0, rotation: turn };
  }
  const visible = coverCrop(
    crop,
    turn,
    naturalWidth,
    naturalHeight,
    windowWidth,
    windowHeight,
  );
  const placed = mirrored
    ? { ...visible, x: 1 - visible.x - visible.w }
    : visible;
  const box = cropImageFrame(placed, size.width, size.height, windowWidth, windowHeight);
  // Échelle commune entre l'espace tourné et la fenêtre.
  const scale = box.width / size.width;
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    width,
    height,
    // La vue non tournée est centrée sur la boîte du cadrage : c'est ce
    // centrage qui place le sujet au bon endroit dans la fenêtre.
    left: box.left + box.width / 2 - width / 2,
    top: box.top + box.height / 2 - height / 2,
    rotation: turn,
  };
}

/**
 * Fait tourner un cadrage d'un quart de tour, dans l'espace tourné : le
 * contenu visible ne change pas, seule son orientation change. C'est la
 * transformation exacte du rectangle, pas un simple recentrage — un cadrage
 * décentré doit rester sur le même sujet.
 */
export function rotateCrop(crop: MediaCrop, quarterTurns = 1): MediaCrop {
  const turns = ((quarterTurns % 4) + 4) % 4;
  let next = clampCrop(crop);
  for (let turn = 0; turn < turns; turn += 1) {
    const { x, y, w, h } = next;
    next = { x: 1 - (y + h), y: x, w: h, h: w };
  }
  return clampCrop(next);
}