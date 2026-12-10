import { describe, expect, it } from 'vitest';

import {
  MIN_TRIM_DURATION_MS,
  clampTrimRange,
  formatTrimTime,
  isFullTrimRange,
  moveTrimEnd,
  moveTrimStart,
} from './video-trim';

/**
 * Bornage de la découpe vidéo.
 *
 * Ces calculs décident de ce que l'auteur entend et de ce qui part au serveur :
 * une fenêtre hors bornes ou des poignées croisées produiraient un extrait
 * illisible (voire refusé par la contrainte `CHECK` côté base). D'où des cas
 * chiffrés, aux valeurs extrêmes comprises.
 */
describe('clampTrimRange', () => {
  it('laisse une fenêtre déjà valide inchangée', () => {
    expect(clampTrimRange({ startMs: 2000, endMs: 6000 }, 10_000)).toEqual({
      startMs: 2000,
      endMs: 6000,
    });
  });

  it('ramène une fenêtre hors bornes dans [0, durée]', () => {
    // Fin au-delà de la vidéo : elle est ramenée à sa durée réelle.
    expect(clampTrimRange({ startMs: 5000, endMs: 9000 }, 8000)).toEqual({
      startMs: 5000,
      endMs: 8000,
    });
    // Début négatif : il retombe sur 0.
    expect(clampTrimRange({ startMs: -500, endMs: 3000 }, 10_000)).toEqual({
      startMs: 0,
      endMs: 3000,
    });
  });

  it('impose l’écart minimal quand les poignées se touchent', () => {
    expect(clampTrimRange({ startMs: 1000, endMs: 1200 }, 10_000)).toEqual({
      startMs: 1000,
      endMs: 1000 + MIN_TRIM_DURATION_MS,
    });
  });

  it('ne dépasse jamais la durée, même pour une vidéo plus courte que l’écart minimal', () => {
    // 500 ms de vidéo : l'écart minimal effectif est la vidéo entière.
    expect(clampTrimRange({ startMs: 0, endMs: 500 }, 500)).toEqual({
      startMs: 0,
      endMs: 500,
    });
  });

  it('retourne une fenêtre vide pour une durée nulle', () => {
    expect(clampTrimRange({ startMs: 1000, endMs: 5000 }, 0)).toEqual({
      startMs: 0,
      endMs: 0,
    });
  });

  it('arrondit les bornes à la milliseconde entière', () => {
    expect(clampTrimRange({ startMs: 1000.4, endMs: 5000.6 }, 10_000)).toEqual({
      startMs: 1000,
      endMs: 5001,
    });
  });
});

describe('moveTrimStart', () => {
  it('déplace le début sans toucher à la fin', () => {
    expect(moveTrimStart({ startMs: 2000, endMs: 5000 }, 3000, 10_000)).toEqual({
      startMs: 3000,
      endMs: 5000,
    });
  });

  it('ne laisse jamais le début croiser la fin', () => {
    // Valeur très au-delà de la fin : bornée à fin − écart minimal.
    expect(moveTrimStart({ startMs: 2000, endMs: 5000 }, 999_999, 10_000)).toEqual({
      startMs: 4000,
      endMs: 5000,
    });
  });

  it('ne descend jamais sous 0, même sur une valeur négative', () => {
    expect(moveTrimStart({ startMs: 2000, endMs: 5000 }, -100, 10_000)).toEqual({
      startMs: 0,
      endMs: 5000,
    });
  });
});

describe('moveTrimEnd', () => {
  it('déplace la fin sans toucher au début', () => {
    expect(moveTrimEnd({ startMs: 2000, endMs: 5000 }, 7000, 10_000)).toEqual({
      startMs: 2000,
      endMs: 7000,
    });
  });

  it('ne laisse jamais la fin croiser le début', () => {
    // Valeur sous le début : bornée à début + écart minimal.
    expect(moveTrimEnd({ startMs: 2000, endMs: 5000 }, -100, 10_000)).toEqual({
      startMs: 2000,
      endMs: 2000 + MIN_TRIM_DURATION_MS,
    });
  });

  it('ne dépasse jamais la durée de la vidéo', () => {
    expect(moveTrimEnd({ startMs: 2000, endMs: 5000 }, 999_999, 10_000)).toEqual({
      startMs: 2000,
      endMs: 10_000,
    });
  });
});

describe('isFullTrimRange', () => {
  it('reconnaît la vidéo entière', () => {
    expect(isFullTrimRange({ startMs: 0, endMs: 10_000 }, 10_000)).toBe(true);
  });

  it('refuse toute fenêtre plus étroite', () => {
    expect(isFullTrimRange({ startMs: 1, endMs: 10_000 }, 10_000)).toBe(false);
    expect(isFullTrimRange({ startMs: 0, endMs: 9999 }, 10_000)).toBe(false);
  });

  it('tolère une fenêtre qui déborde légèrement', () => {
    // Bornée à l'ouverture : -1 et 10 001 ne sont pas un vrai choix de découpe.
    expect(isFullTrimRange({ startMs: -1, endMs: 10_001 }, 10_000)).toBe(true);
  });
});

describe('formatTrimTime', () => {
  it('formate en m:ss', () => {
    expect(formatTrimTime(0)).toBe('0:00');
    expect(formatTrimTime(65_000)).toBe('1:05');
    expect(formatTrimTime(600_000)).toBe('10:00');
  });

  it('ne rend jamais de temps négatif', () => {
    expect(formatTrimTime(-500)).toBe('0:00');
  });
});
