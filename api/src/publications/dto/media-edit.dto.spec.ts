import { describe, expect, it } from 'vitest';

import {
  MIN_MEDIA_CROP,
  normalizeAdjustments,
  normalizeMediaEdit,
  pristineMediaEdit,
} from './media-edit.dto.js';

/**
 * Normalisation de la composition d'un média.
 *
 * C'est le point où le serveur refuse ce que la base refuserait de toute
 * façon : sans elle, un cadrage débordant arriverait jusqu'à la contrainte
 * `CHECK` et remonterait en erreur 500 au lieu d'un 400 explicite.
 */
describe('normalizeMediaEdit', () => {
  it('rend un rendu brut quand rien n’est fourni', () => {
    const result = normalizeMediaEdit(undefined);
    expect(result).toEqual({ ok: true, value: pristineMediaEdit() });
  });

  it('accepte un cadrage qui tient dans le média', () => {
    const result = normalizeMediaEdit({
      crop: { x: 0.1, y: 0.2, w: 0.8, h: 0.7 },
      rotation: 90,
      altText: 'Un chat sur un canapé',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        crop: { x: 0.1, y: 0.2, w: 0.8, h: 0.7 },
        rotation: 90,
        altText: 'Un chat sur un canapé',
        adjustments: null,
        mirrored: false,
      },
    });
  });

  it('refuse un cadrage qui dépasse le média horizontalement', () => {
    const result = normalizeMediaEdit({ crop: { x: 0.5, y: 0, w: 0.8, h: 1 } });
    expect(result.ok).toBe(false);
  });

  it('refuse un cadrage qui dépasse le média verticalement', () => {
    const result = normalizeMediaEdit({ crop: { x: 0, y: 0.6, w: 1, h: 0.6 } });
    expect(result.ok).toBe(false);
  });

  it('tolère l’arrondi flottant de x + w = 1', () => {
    // 0.1 + 0.9 vaut 1.0000000000000002 en binaire : un client honnête ne
    // doit pas être refusé pour un arrondi à la marge près.
    const result = normalizeMediaEdit({ crop: { x: 0.1, y: 0, w: 0.9, h: 1 } });
    expect(result.ok).toBe(true);
    expect(MIN_MEDIA_CROP).toBeLessThan(1);
  });

  it('refuse une valeur non finie', () => {
    const result = normalizeMediaEdit({
      crop: { x: Number.NaN, y: 0, w: 1, h: 1 },
    });
    expect(result.ok).toBe(false);
  });

  it('traite un texte alternatif vide comme absent', () => {
    const result = normalizeMediaEdit({ altText: '   ' });
    expect(result).toEqual({ ok: true, value: pristineMediaEdit() });
  });

  it('nettoie les espaces autour du texte alternatif', () => {
    const result = normalizeMediaEdit({ altText: '  Plage au coucher  ' });
    expect(result.ok && result.value.altText).toBe('Plage au coucher');
  });

  it('applique la rotation par défaut', () => {
    const result = normalizeMediaEdit({ altText: 'x' });
    expect(result.ok && result.value.rotation).toBe(0);
  });

  it('conserve le miroir et les réglages d’un média', () => {
    const result = normalizeMediaEdit({
      mirrored: true,
      adjustments: { brightness: 20, vignette: 40 },
    });
    expect(result.ok && result.value.mirrored).toBe(true);
    expect(result.ok && result.value.adjustments).toEqual({
      brightness: 20,
      contrast: 0,
      saturation: 0,
      warmth: 0,
      fade: 0,
      vignette: 40,
    });
  });

  it('ne stocke pas de réglages pour six curseurs à zéro', () => {
    const result = normalizeMediaEdit({
      adjustments: { brightness: 0, contrast: 0, saturation: 0 },
    });
    expect(result.ok && result.value.adjustments).toBeNull();
  });
});

/**
 * Réglages photo : entiers bornés, vignette jamais négative, et « tous à zéro »
 * vaut absence — sinon chaque passage dans l'éditeur marquerait le média comme
 * retouché et la publication enverrait une composition vide.
 */
describe('normalizeAdjustments', () => {
  it('rend null sans réglages', () => {
    expect(normalizeAdjustments(undefined)).toBeNull();
    expect(normalizeAdjustments(null)).toBeNull();
    expect(normalizeAdjustments({})).toBeNull();
  });

  it('borne les curseurs à −100 et +100', () => {
    const result = normalizeAdjustments({ brightness: 400, contrast: -400 });
    expect(result).toEqual({
      brightness: 100,
      contrast: -100,
      saturation: 0,
      warmth: 0,
      fade: 0,
      vignette: 0,
    });
  });

  it('arrondit les valeurs décimales', () => {
    const result = normalizeAdjustments({ saturation: 12.6 });
    expect(result?.saturation).toBe(13);
  });

  it('ramène une vignette négative à zéro', () => {
    // Une vignette négative éclaircirait les bords : ce n'est pas un réglage
    // proposé par l'éditeur, donc on ne la stocke pas telle quelle.
    const result = normalizeAdjustments({ vignette: -30, fade: 10 });
    expect(result?.vignette).toBe(0);
    expect(result?.fade).toBe(10);
  });
});
