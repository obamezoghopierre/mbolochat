import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TEXT_COLOR,
  TEXT_COLOR_PRESETS,
  hexToHsl,
  hslToHex,
  isDefaultTextColor,
  normalizeTextColor,
  textColorHex,
} from '@/features/social/create/edit-text-color';

/**
 * Conversions de couleur du texte. Les curseurs de l'éditeur reposent dessus :
 * une erreur d'arrondi ici ferait sauter le texte d'une couleur à l'autre
 * pendant le glissement.
 */
describe('normalizeTextColor', () => {
  it('accepte un hexadécimal à six chiffres, en minuscules', () => {
    expect(normalizeTextColor('#FF3B5C')).toBe('#ff3b5c');
    expect(normalizeTextColor('  #a855f7 ')).toBe('#a855f7');
  });

  it('refuse tout le reste', () => {
    expect(normalizeTextColor('#fff')).toBeNull();
    expect(normalizeTextColor('rouge')).toBeNull();
    expect(normalizeTextColor('')).toBeNull();
    expect(normalizeTextColor(null)).toBeNull();
    expect(normalizeTextColor(undefined)).toBeNull();
  });
});

describe('hslToHex', () => {
  it('rend les couleurs de référence', () => {
    expect(hslToHex({ h: 0, s: 100, l: 50 })).toBe('#ff0000');
    expect(hslToHex({ h: 120, s: 100, l: 50 })).toBe('#00ff00');
    expect(hslToHex({ h: 240, s: 100, l: 50 })).toBe('#0000ff');
  });

  it('rend le blanc et le noir aux extrêmes de luminosité', () => {
    expect(hslToHex({ h: 210, s: 0, l: 100 })).toBe('#ffffff');
    expect(hslToHex({ h: 210, s: 0, l: 0 })).toBe('#000000');
  });

  it('borne les entrées hors intervalle', () => {
    expect(hslToHex({ h: 720, s: 200, l: 50 })).toBe(hslToHex({ h: 0, s: 100, l: 50 }));
    expect(hslToHex({ h: -60, s: 100, l: 50 })).toBe(hslToHex({ h: 300, s: 100, l: 50 }));
  });
});

describe('hexToHsl', () => {
  it('retrouve les composantes des couleurs de référence', () => {
    expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexToHsl('#00ff00')).toEqual({ h: 120, s: 100, l: 50 });
    expect(hexToHsl('#0000ff')).toEqual({ h: 240, s: 100, l: 50 });
  });

  it('rend une teinte neutre pour un gris', () => {
    expect(hexToHsl('#808080')).toEqual({ h: 0, s: 0, l: 50 });
  });

  it('rend null pour une valeur qui n’est pas une couleur', () => {
    expect(hexToHsl('bleu')).toBeNull();
    expect(hexToHsl(null)).toBeNull();
  });

  it('fait l’aller-retour sans dérive visible', () => {
    // La teinte, la saturation et la luminosité sont arrondies à l'entier (ce
    // que montrent les curseurs) : l'aller-retour peut bouger d'un cran sur un
    // canal, jamais plus — et c'est invisible à l'œil.
    for (const preset of TEXT_COLOR_PRESETS) {
      const hsl = hexToHsl(preset.hex);
      expect(hsl).not.toBeNull();
      if (!hsl) {
        continue;
      }
      const back = hslToHex(hsl);
      for (let channel = 1; channel < 7; channel += 2) {
        const expected = parseInt(preset.hex.slice(channel, channel + 2), 16);
        const actual = parseInt(back.slice(channel, channel + 2), 16);
        expect(Math.abs(actual - expected), `${preset.hex} → ${back}`).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe('couleurs prêtes à l’emploi', () => {
  it('en propose neuf, toutes valides et distinctes', () => {
    expect(TEXT_COLOR_PRESETS).toHaveLength(9);
    const hexes = TEXT_COLOR_PRESETS.map((preset) => preset.hex);
    expect(new Set(hexes).size).toBe(hexes.length);
    for (const hex of hexes) {
      expect(normalizeTextColor(hex)).toBe(hex);
    }
  });

  it('commence par le blanc', () => {
    expect(TEXT_COLOR_PRESETS[0]?.hex).toBe(DEFAULT_TEXT_COLOR);
  });
});

describe('isDefaultTextColor / textColorHex', () => {
  it('considère l’absence et le blanc comme la couleur par défaut', () => {
    expect(isDefaultTextColor(null)).toBe(true);
    expect(isDefaultTextColor('#ffffff')).toBe(true);
    expect(isDefaultTextColor('#ff3b5c')).toBe(false);
  });

  it('retombe sur le blanc pour une valeur invalide', () => {
    expect(textColorHex(null)).toBe(DEFAULT_TEXT_COLOR);
    expect(textColorHex('pas-une-couleur')).toBe(DEFAULT_TEXT_COLOR);
    expect(textColorHex('#ff3b5c')).toBe('#ff3b5c');
  });
});
