import { describe, expect, it } from 'vitest';

import {
  clampMs,
  formatSecondsShort,
  formatTimecode,
  msToPx,
  pxToMs,
  timelineTicks,
} from './montage-time';

/**
 * Temps de la timeline.
 *
 * Ces conversions sont la seule chose qui relie la tête de lecture aux
 * millisecondes du montage : une erreur ici décale tout, silencieusement.
 */
describe('formatTimecode', () => {
  it('affiche 0:00 au départ', () => {
    expect(formatTimecode(0)).toBe('0:00');
  });

  it('affiche les secondes sur deux chiffres', () => {
    expect(formatTimecode(28_000)).toBe('0:28');
    expect(formatTimecode(65_000)).toBe('1:05');
  });

  it('passe à h:mm:ss au-delà de l’heure', () => {
    expect(formatTimecode(3_600_000)).toBe('1:00:00');
    expect(formatTimecode(3_725_000)).toBe('1:02:05');
  });

  it('ne descend jamais sous zéro', () => {
    expect(formatTimecode(-500)).toBe('0:00');
  });
});

describe('formatSecondsShort', () => {
  it('donne la durée du rush comme la pastille d’Instagram', () => {
    expect(formatSecondsShort(5_000)).toBe('5 s');
    expect(formatSecondsShort(28_000)).toBe('28 s');
  });

  it('garde une décimale sous dix secondes, en virgule française', () => {
    expect(formatSecondsShort(2_400)).toBe('2,4 s');
  });

  it('arrondit au-dessus de dix secondes', () => {
    expect(formatSecondsShort(12_600)).toBe('13 s');
  });
});

describe('msToPx / pxToMs', () => {
  it('convertit dans les deux sens à la même échelle', () => {
    expect(msToPx(5_000, 20)).toBe(100);
    expect(pxToMs(100, 20)).toBe(5_000);
  });

  it('rend 0 plutôt que l’infini sans échelle', () => {
    expect(pxToMs(100, 0)).toBe(0);
  });
});

describe('clampMs', () => {
  it('borne la tête de lecture dans la durée du montage', () => {
    expect(clampMs(-10, 5_000)).toBe(0);
    expect(clampMs(6_000, 5_000)).toBe(5_000);
    expect(clampMs(2_000, 5_000)).toBe(2_000);
  });
});

describe('timelineTicks', () => {
  it('pose une graduation par seconde et un libellé toutes les cinq', () => {
    const ticks = timelineTicks(28_000, 20, 64);
    // 0 → 28 s par pas d'une seconde.
    expect(ticks).toHaveLength(29);
    expect(ticks.filter((tick) => tick.major).map((tick) => tick.ms)).toEqual([
      0, 5_000, 10_000, 15_000, 20_000, 25_000,
    ]);
    expect(ticks[5]).toEqual({ ms: 5_000, x: 100, major: true });
  });

  it('espace les libellés quand l’échelle est serrée', () => {
    // 4 px/s : un libellé toutes les 30 s plutôt que toutes les 5.
    const ticks = timelineTicks(120_000, 4, 64);
    expect(ticks.filter((tick) => tick.major).map((tick) => tick.ms)).toEqual([
      0, 30_000, 60_000, 90_000, 120_000,
    ]);
  });

  it('ne rend rien sans durée ou sans échelle', () => {
    expect(timelineTicks(0, 20)).toEqual([]);
    expect(timelineTicks(10_000, 0)).toEqual([]);
  });
});
