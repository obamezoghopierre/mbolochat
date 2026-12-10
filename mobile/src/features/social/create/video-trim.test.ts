import { describe, expect, it } from 'vitest';

import { MAX_VIDEO_DURATION_MS } from '@/features/media/mediaLimits';

import {
  MIN_TRIM_DURATION_MS,
  clampTrimRange,
  formatTrimTime,
  initialTrimRange,
  isFullTrimRange,
  moveTrimEnd,
  moveTrimStart,
} from './video-trim';

/**
 * Bornage de la découpe vidéo.
 *
 * Ces calculs décident de ce que l'auteur entend et de ce qui part au serveur :
 * une fenêtre hors bornes ou des poignées croisées produiraient un extrait
 * illisible. Les cas chiffrés couvrent aussi la limite de trois minutes.
 */
describe('initialTrimRange', () => {
  it('couvre entièrement une vidéo plus courte que trois minutes', () => {
    expect(initialTrimRange(60_000)).toEqual({
      startMs: 0,
      endMs: 60_000,
    });
  });

  it('couvre entièrement une vidéo de trois minutes', () => {
    expect(initialTrimRange(MAX_VIDEO_DURATION_MS)).toEqual({
      startMs: 0,
      endMs: MAX_VIDEO_DURATION_MS,
    });
  });

  it('propose les trois premières minutes d’une vidéo plus longue', () => {
    expect(initialTrimRange(600_000)).toEqual({
      startMs: 0,
      endMs: MAX_VIDEO_DURATION_MS,
    });
  });
});

describe('clampTrimRange', () => {
  it('laisse une fenêtre déjà valide inchangée', () => {
    expect(clampTrimRange({ startMs: 2000, endMs: 6000 }, 10_000)).toEqual({
      startMs: 2000,
      endMs: 6000,
    });
  });

  it('ramène une fenêtre hors bornes dans [0, durée]', () => {
    expect(clampTrimRange({ startMs: 5000, endMs: 9000 }, 8000)).toEqual({
      startMs: 5000,
      endMs: 8000,
    });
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

  it('réduit à trois minutes une fenêtre plus longue', () => {
    expect(clampTrimRange({ startMs: 60_000, endMs: 500_000 }, 600_000)).toEqual({
      startMs: 60_000,
      endMs: 60_000 + MAX_VIDEO_DURATION_MS,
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

  it('ne crée jamais une fenêtre supérieure à trois minutes', () => {
    expect(
      moveTrimStart(
        { startMs: 200_000, endMs: 300_000 },
        0,
        600_000,
      ),
    ).toEqual({
      startMs: 300_000 - MAX_VIDEO_DURATION_MS,
      endMs: 300_000,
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

  it('ne crée jamais une fenêtre supérieure à trois minutes', () => {
    expect(
      moveTrimEnd(
        { startMs: 100_000, endMs: 200_000 },
        500_000,
        600_000,
      ),
    ).toEqual({
      startMs: 100_000,
      endMs: 100_000 + MAX_VIDEO_DURATION_MS,
    });
  });

  it('déplace progressivement une fenêtre de trois minutes dans une source longue', () => {
    const initial = initialTrimRange(600_000);
    const movedStart = moveTrimStart(initial, 60_000, 600_000);

    expect(movedStart).toEqual({
      startMs: 60_000,
      endMs: MAX_VIDEO_DURATION_MS,
    });
    expect(moveTrimEnd(movedStart, 300_000, 600_000)).toEqual({
      startMs: 60_000,
      endMs: 60_000 + MAX_VIDEO_DURATION_MS,
    });

    const movedEnd = moveTrimEnd(initial, 120_000, 600_000);

    expect(movedEnd).toEqual({
      startMs: 0,
      endMs: 120_000,
    });
    expect(moveTrimStart(movedEnd, 60_000, 600_000)).toEqual({
      startMs: 60_000,
      endMs: 120_000,
    });
  });
});

describe('isFullTrimRange', () => {
  it('reconnaît la vidéo entière', () => {
    expect(isFullTrimRange({ startMs: 0, endMs: 10_000 }, 10_000)).toBe(true);
  });

  it('ne considère pas la fenêtre initiale plafonnée comme une vidéo entière', () => {
    expect(isFullTrimRange(initialTrimRange(600_000), 600_000)).toBe(false);
    expect(isFullTrimRange(initialTrimRange(MAX_VIDEO_DURATION_MS), MAX_VIDEO_DURATION_MS)).toBe(true);
  });

  it('refuse toute fenêtre plus étroite', () => {
    expect(isFullTrimRange({ startMs: 1, endMs: 10_000 }, 10_000)).toBe(false);
    expect(isFullTrimRange({ startMs: 0, endMs: 9999 }, 10_000)).toBe(false);
  });

  it('tolère une fenêtre qui déborde légèrement', () => {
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
