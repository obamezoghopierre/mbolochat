import { describe, expect, it } from 'vitest';

import {
  TEXT_CENTER_DEFAULT,
  clampTextAxis,
  clampTextRotation,
  normalizeTextCenter,
  normalizeTextRotation,
  rotationFromGesture,
  textCenter,
  textCenterFromDrag,
  textCenterPoint,
  textOffset,
  textRotation,
  textScaleFromPinch,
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
};

/**
 * La couche tactile du texte est faite de règles pures : position, échelle au
 * pincement, rotation. On les teste ici, pas à l'œil sur un émulateur — ce qui
 * permet de vérifier les bornes exactes que le serveur acceptera.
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
