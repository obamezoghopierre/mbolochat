import { describe, expect, it } from 'vitest';

import { MIN_MEDIA_CROP, normalizeMediaEdit } from './media-edit.dto.js';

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
    expect(result).toEqual({
      ok: true,
      value: { crop: null, rotation: 0, altText: null },
    });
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
    expect(result).toEqual({
      ok: true,
      value: { crop: null, rotation: 0, altText: null },
    });
  });

  it('nettoie les espaces autour du texte alternatif', () => {
    const result = normalizeMediaEdit({ altText: '  Plage au coucher  ' });
    expect(result.ok && result.value.altText).toBe('Plage au coucher');
  });

  it('applique la rotation par défaut', () => {
    const result = normalizeMediaEdit({ altText: 'x' });
    expect(result.ok && result.value.rotation).toBe(0);
  });
});