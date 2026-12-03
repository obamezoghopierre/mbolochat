import { describe, expect, it } from 'vitest';

import {
  TEXT_CENTER_DEFAULT,
  clampTextAxis,
  clampTextRotation,
  isOverTrash,
  isTextBlockOverTrash,
  normalizeTextCenter,
  normalizeTextRotation,
  rotationFromGesture,
  textCenter,
  textCenterFromDrag,
  textCenterPoint,
  textTrashDragScale,
  textTrashDropScale,
  textOffset,
  textRotation,
  textScaleFromPinch,
  trashBox,
  trashRect,
  rectsIntersect,
  textBlockRect,
} from '@/features/social/create/edit-text-transform';
/** Bornes du thème, écrites ici en clair : ce module ne doit jamais importer
 * `constants/theme` (qui tire React Native), sinon il n'est plus testable. */
const EditorMetrics = {
  textOverlaySize: 28,
  textOverlayRatio: 0.07,
  textOverlayMinSize: 11,
  textOverlayMaxLines: 6,
  textScaleMin: 0.02,
  textScaleMax: 0.28,
  textTrashSize: 64,
  textTrashBottomInset: 28,
  textTrashSnapRatio: 1.6,
  textTrashDragScale: 0.42,
  textTrashDropScale: 0.06,
  textTrashDragOpacity: 0.72,
};

/**
 * La couche tactile du texte est faite de règles pures : position, échelle au
 * pincement, rotation, corbeille. On les teste ici, pas à l'œil sur un émulateur
 * — ce qui permet de vérifier les bornes exactes que le serveur acceptera.
 */
describe('clampTextAxis', () => {
  it('borne la position dans le média', () => {
    expect(clampTextAxis(-2)).toBe(0);
    expect(clampTextAxis(4)).toBe(1);
  });

  it('arrondit au millième, ce que la base stocke', () => {
    expect(clampTextAxis(0.3333333)).toBe(0.333);
    expect(clampTextAxis(0.6666666)).toBe(0.667);
  });

  it('retombe au centre quand la valeur n’est pas un nombre', () => {
    expect(clampTextAxis(Number.NaN)).toBe(TEXT_CENTER_DEFAULT);
    expect(clampTextAxis(Number.POSITIVE_INFINITY)).toBe(TEXT_CENTER_DEFAULT);
  });
});

describe('textCenter', () => {
  it('centre un texte jamais déplacé', () => {
    expect(textCenter(null, null)).toEqual({ x: 0.5, y: 0.5 });
    expect(textCenter(undefined, undefined)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('garde une position posée', () => {
    expect(textCenter(0.2, 0.8)).toEqual({ x: 0.2, y: 0.8 });
  });
});

describe('textCenterFromDrag', () => {
  it('déplace le texte proportionnellement au doigt', () => {
    const next = textCenterFromDrag({ x: 0.5, y: 0.5 }, 100, -50, 400, 200);
    expect(next).toEqual({ x: 0.75, y: 0.25 });
  });

  it('colle aux bords sans sortir du média', () => {
    expect(textCenterFromDrag({ x: 0.5, y: 0.5 }, 999, 999, 400, 200)).toEqual({ x: 1, y: 1 });
    expect(textCenterFromDrag({ x: 0.5, y: 0.5 }, -999, -999, 400, 200)).toEqual({ x: 0, y: 0 });
  });

  it('ne bouge pas tant que la zone n’est pas mesurée', () => {
    expect(textCenterFromDrag({ x: 0.4, y: 0.6 }, 80, 80, 0, 0)).toEqual({ x: 0.4, y: 0.6 });
  });
});

describe('textScaleFromPinch', () => {
  it('agrandit quand les doigts s’écartent', () => {
    const next = textScaleFromPinch(0.1, 2, EditorMetrics);
    expect(next).toBeCloseTo(0.2, 3);
  });

  it('rétrécit quand les doigts se rapprochent', () => {
    const next = textScaleFromPinch(0.2, 0.5, EditorMetrics);
    expect(next).toBeCloseTo(0.1, 3);
  });

  it('respecte les bornes de la barre de taille', () => {
    expect(textScaleFromPinch(0.26, 10, EditorMetrics)).toBe(EditorMetrics.textScaleMax);
    expect(textScaleFromPinch(0.03, 0.01, EditorMetrics)).toBe(EditorMetrics.textScaleMin);
  });

  it('ignore un facteur absurde', () => {
    expect(textScaleFromPinch(0.1, 0, EditorMetrics)).toBe(0.1);
    expect(textScaleFromPinch(0.1, Number.NaN, EditorMetrics)).toBe(0.1);
  });
});

describe('clampTextRotation', () => {
  it('ramène un tour complet sur lui-même', () => {
    expect(clampTextRotation(370)).toBe(10);
    expect(clampTextRotation(-370)).toBe(-10);
    expect(clampTextRotation(180)).toBe(180);
  });

  it('arrondit au dixième de degré', () => {
    expect(clampTextRotation(12.345)).toBe(12.3);
  });

  it('vaut 0 quand la valeur n’est pas un nombre', () => {
    expect(clampTextRotation(Number.NaN)).toBe(0);
  });
});

describe('rotationFromGesture', () => {
  it('ajoute le geste à la rotation de départ', () => {
    expect(rotationFromGesture(10, 5)).toBe(15);
    expect(rotationFromGesture(10, -30)).toBe(-20);
  });

  it('reste dans les bornes annoncées', () => {
    expect(rotationFromGesture(170, 90)).toBe(-100);
  });
});

describe('textRotation', () => {
  it('vaut 0 pour un texte jamais tourné', () => {
    expect(textRotation(null)).toBe(0);
    expect(textRotation(undefined)).toBe(0);
  });
});

describe('normalizeTextCenter', () => {
  it('n’envoie rien pour un texte resté au centre', () => {
    expect(normalizeTextCenter({ x: 0.5, y: 0.5 })).toBeNull();
  });

  it('envoie la position arrondie quand le texte a bougé', () => {
    expect(normalizeTextCenter({ x: 0.25, y: 0.6 })).toEqual({ x: 0.25, y: 0.6 });
  });

  it('borne avant d’envoyer', () => {
    expect(normalizeTextCenter({ x: 1.4, y: -3 })).toEqual({ x: 1, y: 0 });
  });
});

describe('normalizeTextRotation', () => {
  it('n’envoie rien pour un texte droit', () => {
    expect(normalizeTextRotation(0)).toBeNull();
    expect(normalizeTextRotation(360)).toBeNull();
  });

  it('envoie l’angle arrondi', () => {
    expect(normalizeTextRotation(-12.34)).toBe(-12.3);
  });
});

describe('trashBox', () => {
  it('pose la corbeille au bas de la zone, centrée', () => {
    const box = trashBox(400, 600, {
      textTrashSize: 60,
      textTrashBottomInset: 30,
    });
    expect(box).toEqual({ x: 200, y: 540, size: 60 });
  });

  it('reste dans la zone média', () => {
    const { textTrashSize, textTrashBottomInset } = EditorMetrics;
    const box = trashBox(400, 500, EditorMetrics);
    expect(box.y + box.size / 2).toBeLessThanOrEqual(500);
    expect(box.y + box.size / 2).toBe(500 - textTrashBottomInset + (textTrashSize - textTrashSize) / 2);
  });
});

describe('isOverTrash', () => {
  const box = { x: 200, y: 540, size: 60 };

  it('reconnaît le centre de la corbeille', () => {
    expect(isOverTrash({ x: 200, y: 540 }, box)).toBe(true);
  });

  it('ignore un doigt à côté', () => {
    expect(isOverTrash({ x: 100, y: 540 }, box)).toBe(false);
    expect(isOverTrash({ x: 200, y: 400 }, box)).toBe(false);
  });

  it('accepte d’aimanter autour du cadre', () => {
    expect(isOverTrash({ x: 240, y: 540 }, box, 1)).toBe(false);
    expect(isOverTrash({ x: 240, y: 540 }, box, 2)).toBe(true);
  });
});

describe('textCenterPoint et textOffset', () => {
  it('donne le centre en points', () => {
    expect(textCenterPoint({ x: 0.5, y: 0.5 }, 400, 200)).toEqual({ x: 200, y: 100 });
    expect(textCenterPoint({ x: 0.25, y: 0.75 }, 400, 200)).toEqual({ x: 100, y: 150 });
  });

  it('donne un décalage nul au centre du média', () => {
    expect(textOffset({ x: 0.5, y: 0.5 }, 400, 200)).toEqual({ x: 0, y: 0 });
    expect(textOffset({ x: 0.75, y: 0.25 }, 400, 200)).toEqual({ x: 100, y: -50 });
  });
});

/**
 * Collision en temps réel entre la **vue** du texte déplacé et la corbeille.
 * C'est la boîte mesurée du bloc qui décide, pas le doigt : un texte large
 * touche la corbeille par son bord bien avant que son centre n'y entre.
 */
describe('rectsIntersect', () => {
  const trash = { x: 168, y: 508, width: 64, height: 64 };

  it('reconnaît un chevauchement franc', () => {
    expect(rectsIntersect({ x: 150, y: 500, width: 120, height: 40 }, trash)).toBe(true);
  });

  it('accepte le contact au pixel près', () => {
    // Le bloc s'arrête exactement sur le bord haut de la corbeille.
    expect(rectsIntersect({ x: 150, y: 468, width: 120, height: 40 }, trash)).toBe(true);
  });

  it("refuse un bloc qui s'arrête un point avant", () => {
    expect(rectsIntersect({ x: 150, y: 467, width: 120, height: 40 }, trash)).toBe(false);
  });

  it('refuse un bloc à côté, même à la même hauteur', () => {
    expect(rectsIntersect({ x: 0, y: 500, width: 60, height: 40 }, trash)).toBe(false);
  });
});

describe('textBlockRect', () => {
  it('centre la boîte mesurée sur le point posé', () => {
    expect(textBlockRect({ width: 120, height: 40 }, { x: 0.5, y: 0.5 }, 400, 200)).toEqual({
      x: 140,
      y: 80,
      width: 120,
      height: 40,
    });
  });

  it('suit le déplacement du centre', () => {
    expect(textBlockRect({ width: 120, height: 40 }, { x: 0.75, y: 0.25 }, 400, 200)).toEqual({
      x: 240,
      y: 30,
      width: 120,
      height: 40,
    });
  });
});

describe('trashRect', () => {
  it("élargit la cible du facteur d'aimantation", () => {
    expect(trashRect({ x: 200, y: 540, size: 60 }, 2)).toEqual({
      x: 140,
      y: 480,
      width: 120,
      height: 120,
    });
  });

  it("sans aimantation, c'est le cadre lui-même", () => {
    expect(trashRect({ x: 200, y: 540, size: 60 })).toEqual({
      x: 170,
      y: 510,
      width: 60,
      height: 60,
    });
  });
});

describe('isTextBlockOverTrash', () => {
  const area = { width: 400, height: 600 };
  const box = trashBox(area.width, area.height, EditorMetrics);
  const block = { width: 120, height: 40 };

  it('allume la corbeille quand le bloc entre dedans', () => {
    expect(
      isTextBlockOverTrash(
        block,
        { x: box.x / area.width, y: box.y / area.height },
        area.width,
        area.height,
        box,
      ),
    ).toBe(true);
  });

  it('allume la corbeille par le bord du bloc, sans que le centre y soit', () => {
    // Le centre du texte reste juste au-dessus du cadre, mais le bas du bloc le
    // mord : la vue touche, donc la cible s'allume.
    const center = {
      x: box.x / area.width,
      y: (box.y - box.size / 2 - 2) / area.height,
    };
    expect(isTextBlockOverTrash(block, center, area.width, area.height, box)).toBe(true);
  });

  it('reste éteinte tant que le bloc est au-dessus', () => {
    expect(
      isTextBlockOverTrash(block, { x: 0.5, y: 0.3 }, area.width, area.height, box),
    ).toBe(false);
  });

  it("ne jette rien quand la vue n'est pas encore mesurée", () => {
    expect(
      isTextBlockOverTrash(
        { width: 0, height: 0 },
        { x: 0.5, y: 0.95 },
        area.width,
        area.height,
        box,
      ),
    ).toBe(false);
  });
});

describe('textTrashDragScale', () => {
  it('rétrécit nettement le texte posé sur la corbeille', () => {
    expect(textTrashDragScale(EditorMetrics)).toBe(0.42);
  });

  it('retombe sur 1 quand la valeur du thème est absurde', () => {
    expect(textTrashDragScale({ textTrashDragScale: 0 })).toBe(1);
    expect(textTrashDragScale({ textTrashDragScale: Number.NaN })).toBe(1);
    expect(textTrashDragScale({ textTrashDragScale: 1 })).toBe(1);
  });
});

describe('textTrashDropScale', () => {
  it('finit d’avaler le bloc relâché sur la corbeille', () => {
    expect(textTrashDropScale(EditorMetrics)).toBe(0.06);
  });

  it('garde un bloc visible quand la valeur du thème est absurde', () => {
    expect(textTrashDropScale({ textTrashDropScale: 0 })).toBe(0.06);
    expect(textTrashDropScale({ textTrashDropScale: 2 })).toBe(0.06);
    expect(textTrashDropScale({ textTrashDropScale: Number.NaN })).toBe(0.06);
  });
});
