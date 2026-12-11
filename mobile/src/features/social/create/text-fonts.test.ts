import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TEXT_FONT_ID,
  TEXT_FONTS,
  isDefaultTextFont,
  isKnownTextFont,
  textFontById,
} from '@/features/social/create/text-fonts';

/**
 * Catalogue de polices de l'outil Texte.
 *
 * Les identifiants sont stockés en base : un doublon ou un renommage oublié
 * casserait des publications publiées. Ces tests sont la garde.
 */
describe('catalogue des polices', () => {
  it('propose au moins vingt polices', () => {
    expect(TEXT_FONTS.length).toBeGreaterThanOrEqual(20);
  });

  it('n’a aucun identifiant en double', () => {
    const ids = TEXT_FONTS.map((font) => font.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('n’a aucun libellé en double', () => {
    const labels = TEXT_FONTS.map((font) => font.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('n’utilise que des identifiants acceptés par la base', () => {
    // Même forme que la contrainte CHECK de la migration 0074.
    for (const font of TEXT_FONTS) {
      expect(font.id, font.id).toMatch(/^[a-z0-9-]{1,24}$/);
    }
  });

  it('garde un seul identifiant par famille chargée', () => {
    const families = TEXT_FONTS.map((font) => font.family).filter(
      (family): family is string => family !== null,
    );
    expect(new Set(families).size).toBe(families.length);
  });

  it('commence par la police par défaut', () => {
    expect(TEXT_FONTS[0]?.id).toBe(DEFAULT_TEXT_FONT_ID);
    expect(TEXT_FONTS[0]?.family).toBeNull();
  });
});

describe('textFontById', () => {
  it('retrouve une police connue', () => {
    expect(textFontById('signature').family).toBe('GreatVibes');
  });

  it('retombe sur la police par défaut pour un identifiant inconnu', () => {
    const fallback = textFontById('police-disparue');
    expect(fallback.id).toBe(DEFAULT_TEXT_FONT_ID);
    expect(fallback.family).toBeNull();
  });

  it('retombe aussi sur le défaut pour une valeur vide', () => {
    expect(textFontById(null).id).toBe(DEFAULT_TEXT_FONT_ID);
    expect(textFontById('').id).toBe(DEFAULT_TEXT_FONT_ID);
    expect(textFontById(undefined).id).toBe(DEFAULT_TEXT_FONT_ID);
  });
});

describe('isKnownTextFont / isDefaultTextFont', () => {
  it('reconnaît les identifiants du catalogue', () => {
    expect(isKnownTextFont('poster')).toBe(true);
    expect(isKnownTextFont('poster-du-futur')).toBe(false);
    expect(isKnownTextFont(null)).toBe(false);
  });

  it('traite l’absence et « default » comme la police par défaut', () => {
    expect(isDefaultTextFont(null)).toBe(true);
    expect(isDefaultTextFont('')).toBe(true);
    expect(isDefaultTextFont(DEFAULT_TEXT_FONT_ID)).toBe(true);
    expect(isDefaultTextFont('classic')).toBe(false);
  });
});
