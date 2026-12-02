import { describe, expect, it } from 'vitest';

import {
  ADJUSTMENT_SPECS,
  adjustmentCount,
  adjustmentsEqual,
  adjustmentLayers,
  clampAdjustment,
  hasAdjustments,
  NEUTRAL_ADJUSTMENTS,
  normalizeAdjustments,
  vignetteStrength,
} from './media-adjustments';

/**
 * Réglages photo : c'est ce module qui décide de ce qui sera publié.
 *
 * Le bug cherché est celui qui se voit sur l'appareil et pas dans les types :
 * des réglages neutres envoyés comme un choix, un curseur qui sort de ses
 * bornes, ou une pile de calques vide alors qu'un réglage est demandé.
 */
describe('normalizeAdjustments', () => {
  it('complète des réglages absents en réglages neutres', () => {
    expect(normalizeAdjustments(null)).toEqual(NEUTRAL_ADJUSTMENTS);
    expect(normalizeAdjustments(undefined)).toEqual(NEUTRAL_ADJUSTMENTS);
  });

  it('complète un objet partiel sans perdre les valeurs données', () => {
    const value = normalizeAdjustments({ brightness: 30, vignette: 60 });
    expect(value.brightness).toBe(30);
    expect(value.vignette).toBe(60);
    expect(value.contrast).toBe(0);
  });

  it('borne et arrondit chaque curseur', () => {
    expect(normalizeAdjustments({ contrast: 400 }).contrast).toBe(100);
    expect(normalizeAdjustments({ contrast: -400 }).contrast).toBe(-100);
    expect(normalizeAdjustments({ saturation: 12.6 }).saturation).toBe(13);
  });

  it('ramène une vignette négative à zéro', () => {
    expect(normalizeAdjustments({ vignette: -20 }).vignette).toBe(0);
  });
});

describe('clampAdjustment', () => {
  it('respecte la borne propre à chaque curseur', () => {
    expect(clampAdjustment('vignette', -50)).toBe(0);
    expect(clampAdjustment('fade', -50)).toBe(-50);
  });

  it('ignore une valeur non finie', () => {
    expect(clampAdjustment('brightness', Number.NaN)).toBe(0);
  });
});

describe('hasAdjustments', () => {
  it('est faux pour six curseurs à zéro', () => {
    expect(hasAdjustments(NEUTRAL_ADJUSTMENTS)).toBe(false);
    expect(hasAdjustments(null)).toBe(false);
  });

  it('est vrai dès qu’un curseur bouge, vignette comprise', () => {
    expect(hasAdjustments({ brightness: 1 })).toBe(true);
    expect(hasAdjustments({ vignette: 5 })).toBe(true);
  });
});

describe('adjustmentsEqual', () => {
  it('compare des objets partiels comme des réglages complets', () => {
    expect(adjustmentsEqual({ brightness: 10 }, { brightness: 10, fade: 0 })).toBe(true);
    expect(adjustmentsEqual({ brightness: 10 }, { brightness: 11 })).toBe(false);
  });
});

describe('adjustmentCount', () => {
  it('compte les curseurs réellement modifiés', () => {
    expect(adjustmentCount(NEUTRAL_ADJUSTMENTS)).toBe(0);
    expect(adjustmentCount({ brightness: 5, warmth: -10 })).toBe(2);
  });
});

describe('adjustmentLayers', () => {
  it('ne pose aucun calque sans réglage', () => {
    expect(adjustmentLayers(NEUTRAL_ADJUSTMENTS)).toEqual([]);
  });

  it('éclaircit avec un voile clair et assombrit avec un voile sombre', () => {
    const lighter = adjustmentLayers({ brightness: 50 });
    const darker = adjustmentLayers({ brightness: -50 });
    expect(lighter[0].blend).toBe('screen');
    expect(darker[0].blend).toBe('multiply');
  });

  it('creuse le contraste avec deux calques opposés', () => {
    const layers = adjustmentLayers({ contrast: 40 });
    expect(layers).toHaveLength(2);
    expect(layers.every((layer) => layer.blend === 'overlay')).toBe(true);
  });

  it('garde l’intensité des calques dans 0–1 même au maximum', () => {
    const layers = adjustmentLayers({
      brightness: 100,
      contrast: 100,
      saturation: 100,
      warmth: 100,
      fade: 100,
      vignette: 100,
    });
    for (const layer of layers) {
      expect(layer.opacity).toBeGreaterThanOrEqual(0);
      expect(layer.opacity).toBeLessThanOrEqual(1);
    }
  });

  it('ne dessine pas la vignette en calques (elle est un dégradé)', () => {
    expect(adjustmentLayers({ vignette: 80 })).toEqual([]);
  });
});

describe('vignetteStrength', () => {
  it('rend 0 sans vignette et 1 au maximum', () => {
    expect(vignetteStrength(NEUTRAL_ADJUSTMENTS)).toBe(0);
    expect(vignetteStrength({ vignette: 100 })).toBe(1);
  });
});

describe('ADJUSTMENT_SPECS', () => {
  it('décrit six curseurs, vignette positive seulement', () => {
    expect(ADJUSTMENT_SPECS).toHaveLength(6);
    const vignette = ADJUSTMENT_SPECS.find((spec) => spec.key === 'vignette');
    expect(vignette?.min).toBe(0);
  });
});
