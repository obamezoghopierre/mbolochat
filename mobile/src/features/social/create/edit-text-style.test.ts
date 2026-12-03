import { describe, expect, it } from 'vitest';

import {
  TEXT_STYLE_CYCLE,
  contrastingTextColor,
  hasTextBackground,
  isKnownTextStyle,
  nextTextStyle,
  softBackgroundColor,
} from '@/features/social/create/edit-text-style';

/**
 * Cycle des styles du texte. Le bouton « A » n'ouvre aucun menu : il avance
 * d'un cran. L'ordre et le retour au début sont donc testés ici, pas à l'œil.
 */
describe('nextTextStyle', () => {
  it('part du texte nu vers un fond opaque', () => {
    expect(nextTextStyle(null)).toBe('background');
  });

  it('suit l’ordre annoncé', () => {
    expect(nextTextStyle('background')).toBe('background-soft');
    expect(nextTextStyle('background-soft')).toBe('outline');
    expect(nextTextStyle('outline')).toBe('shadow');
  });

  it('revient au texte nu après le dernier style', () => {
    expect(nextTextStyle('shadow')).toBeNull();
  });

  it('fait le tour complet en cinq appuis', () => {
    let style: string | null = null;
    const seen: (string | null)[] = [];
    for (let press = 0; press < 5; press += 1) {
      style = nextTextStyle(style);
      seen.push(style);
    }
    expect(seen).toEqual(['background', 'background-soft', 'outline', 'shadow', null]);
  });

  it('repart du début pour une valeur inconnue', () => {
    expect(nextTextStyle('gras-italique')).toBe(TEXT_STYLE_CYCLE[0]);
  });
});

describe('isKnownTextStyle / hasTextBackground', () => {
  it('reconnaît les styles du cycle', () => {
    expect(isKnownTextStyle('outline')).toBe(true);
    expect(isKnownTextStyle('shadow')).toBe(true);
    expect(isKnownTextStyle('neon')).toBe(false);
    expect(isKnownTextStyle(null)).toBe(false);
  });

  it('distingue les styles qui portent un fond', () => {
    expect(hasTextBackground('background')).toBe(true);
    expect(hasTextBackground('background-soft')).toBe(true);
    expect(hasTextBackground('outline')).toBe(false);
    expect(hasTextBackground(null)).toBe(false);
  });
});

describe('contrastingTextColor', () => {
  it('écrit en sombre sur un fond clair', () => {
    expect(contrastingTextColor('#ffffff')).toBe('#101010');
    expect(contrastingTextColor('#ffd54f')).toBe('#101010');
  });

  it('écrit en blanc sur un fond sombre', () => {
    expect(contrastingTextColor('#000000')).toBe('#ffffff');
    expect(contrastingTextColor('#ff3b5c')).toBe('#ffffff');
    expect(contrastingTextColor('#a855f7')).toBe('#ffffff');
  });

  it('ne casse pas sur une valeur invalide', () => {
    expect(contrastingTextColor('rouge')).toBe('#ffffff');
  });
});

describe('softBackgroundColor', () => {
  it('rend la couleur avec l’opacité demandée', () => {
    expect(softBackgroundColor('#ff0000', 0.7)).toBe('rgba(255, 0, 0, 0.7)');
  });

  it('borne l’opacité dans [0, 1]', () => {
    expect(softBackgroundColor('#00ff00', 2)).toBe('rgba(0, 255, 0, 1)');
    expect(softBackgroundColor('#00ff00', -1)).toBe('rgba(0, 255, 0, 0)');
  });
});
