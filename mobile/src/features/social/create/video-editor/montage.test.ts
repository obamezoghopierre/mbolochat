import { describe, expect, it } from 'vitest';

import {
  clampTrim,
  clipAspect,
  createMontage,
  MAX_TRIM_WINDOW_MS,
  MIN_TRIM_MS,
  montageDurationMs,
  placedClips,
  playbackWindow,
  renameMontage,
  setClipDuration,
  setTrim,
  toMediaTrimEdit,
  trimFromHandle,
  trimOf,
  type VideoClip,
} from './montage';

/**
 * Montage : les extraits se placent bout à bout, et une coupe reste toujours
 * valide. Le bug coûteux serait une durée négative ou un extrait de zéro
 * seconde, qui figerait la timeline et l'export.
 */
function clip(id: string, durationMs: number): VideoClip {
  return { id, uri: `file://${id}.mp4`, durationMs, width: 1080, height: 1920 };
}

describe('createMontage', () => {
  it('part d’un montage entier, sans coupe', () => {
    const montage = createMontage([clip('a', 28_000)], 'Essai');
    expect(trimOf(montage, 'a')).toEqual({ startMs: 0, endMs: 28_000 });
    expect(montageDurationMs(montage)).toBe(28_000);
  });

  it('laisse une durée minimale à un rush sans durée connue', () => {
    const montage = createMontage([clip('a', 0)], 'Essai');
    expect(trimOf(montage, 'a').endMs).toBe(MIN_TRIM_MS);
  });
});

describe('placedClips', () => {
  it('place les extraits bout à bout', () => {
    const montage = createMontage([clip('a', 3_000), clip('b', 2_000)], 'Essai');
    const placed = placedClips(montage);
    expect(placed.map((entry) => [entry.startMs, entry.endMs])).toEqual([
      [0, 3_000],
      [3_000, 5_000],
    ]);
    expect(montageDurationMs(montage)).toBe(5_000);
  });

  it('tient compte des coupes', () => {
    let montage = createMontage([clip('a', 10_000), clip('b', 10_000)], 'Essai');
    montage = setTrim(montage, 'a', { startMs: 2_000, endMs: 6_000 });
    const placed = placedClips(montage);
    expect(placed[0].endMs).toBe(4_000);
    expect(placed[1].startMs).toBe(4_000);
    expect(montageDurationMs(montage)).toBe(14_000);
  });
});

describe('setTrim', () => {
  it('borne la coupe dans le rush', () => {
    const montage = setTrim(createMontage([clip('a', 10_000)], 'Essai'), 'a', {
      startMs: -2_000,
      endMs: 20_000,
    });
    expect(trimOf(montage, 'a')).toEqual({ startMs: 0, endMs: 10_000 });
  });

  it('refuse une coupe plus courte que le minimum', () => {
    const montage = setTrim(createMontage([clip('a', 10_000)], 'Essai'), 'a', {
      startMs: 4_000,
      endMs: 4_100,
    });
    expect(trimOf(montage, 'a').endMs - trimOf(montage, 'a').startMs).toBe(MIN_TRIM_MS);
  });

  it('ne touche pas à un rush inconnu', () => {
    const before = createMontage([clip('a', 10_000)], 'Essai');
    expect(setTrim(before, 'inconnu', { startMs: 0, endMs: 1_000 })).toBe(before);
  });
});

describe('clampTrim', () => {
  it('garde toujours une durée positive', () => {
    const clamped = clampTrim({ startMs: 9_900, endMs: 9_900 }, 10_000);
    expect(clamped.endMs - clamped.startMs).toBe(MIN_TRIM_MS);
  });
});

describe('setClipDuration', () => {
  it('remplace la durée estimée et étend la coupe entière', () => {
    const montage = setClipDuration(createMontage([clip('a', 0)], 'Essai'), 'a', 8_000);
    expect(montage.clips[0].durationMs).toBe(8_000);
    expect(trimOf(montage, 'a')).toEqual({ startMs: 0, endMs: 8_000 });
  });

  it('ramène une coupe déjà choisie dans les nouvelles bornes', () => {
    let montage = createMontage([clip('a', 20_000)], 'Essai');
    montage = setTrim(montage, 'a', { startMs: 5_000, endMs: 15_000 });
    montage = setClipDuration(montage, 'a', 12_000);
    expect(trimOf(montage, 'a')).toEqual({ startMs: 5_000, endMs: 12_000 });
  });

  it('ignore une durée inconnue', () => {
    const before = createMontage([clip('a', 10_000)], 'Essai');
    expect(setClipDuration(before, 'a', 0)).toBe(before);
  });
});

describe('renameMontage', () => {
  it('nettoie le nom, refuse le vide', () => {
    const montage = createMontage([clip('a', 1_000)], 'Essai');
    expect(renameMontage(montage, '  Balade  ').name).toBe('Balade');
    expect(renameMontage(montage, '   ')).toBe(montage);
  });
});

describe('clipAspect', () => {
  it('borne le ratio affichable', () => {
    expect(clipAspect(1080, 1920)).toBeCloseTo(9 / 16, 5);
    // Un 16:9 tient tel quel ; un format plus large est ramené à la borne.
    expect(clipAspect(1920, 1080)).toBeCloseTo(16 / 9, 5);
    expect(clipAspect(3000, 1000)).toBe(1.91);
    expect(clipAspect(0, 0)).toBeCloseTo(9 / 16, 5);
  });
});


describe('playbackWindow', () => {
  it('rend la fenêtre découpée du rush', () => {
    let montage = createMontage([clip('a', 10_000)], 'Essai');
    montage = setTrim(montage, 'a', { startMs: 2_000, endMs: 7_000 });
    const window = playbackWindow(placedClips(montage)[0]);
    expect(window).toEqual({ startMs: 2_000, endMs: 7_000, durationMs: 5_000 });
  });
});

describe('toMediaTrimEdit', () => {
  it('n’envoie rien pour une vidéo entière', () => {
    expect(toMediaTrimEdit({ startMs: 0, endMs: 10_000 }, 10_000)).toEqual({});
  });

  it('envoie la fenêtre choisie, en millisecondes entières', () => {
    expect(toMediaTrimEdit({ startMs: 2_400, endMs: 7_600 }, 10_000)).toEqual({
      trimStartMs: 2_400,
      trimEndMs: 7_600,
    });
  });

  it('n’envoie rien pour une fenêtre vide', () => {
    expect(toMediaTrimEdit({ startMs: 5_000, endMs: 5_000 }, 10_000)).toEqual({});
  });
});


describe('trimFromHandle', () => {
  it('déplace le début avec aimantation à 100 ms', () => {
    expect(trimFromHandle({ startMs: 0, endMs: 10_000 }, 'start', 2_449, 10_000)).toEqual({
      startMs: 2_400,
      endMs: 10_000,
    });
  });

  it('ne laisse pas le début franchir la fin', () => {
    const trim = trimFromHandle({ startMs: 0, endMs: 10_000 }, 'start', 9_900, 10_000);
    expect(trim.endMs - trim.startMs).toBe(MIN_TRIM_MS);
  });

  it('borne la fin de la fenêtre à la durée de publication', () => {
    const trim = trimFromHandle({ startMs: 0, endMs: 10_000 }, 'end', 240_000, 600_000);
    expect(trim.endMs).toBe(MAX_TRIM_WINDOW_MS);
  });

  it('ne laisse pas la fin passer sous le début', () => {
    const trim = trimFromHandle({ startMs: 4_000, endMs: 10_000 }, 'end', 4_100, 10_000);
    expect(trim.endMs).toBe(4_000 + MIN_TRIM_MS);
  });

  it('ne dépasse jamais le rush', () => {
    const trim = trimFromHandle({ startMs: 0, endMs: 8_000 }, 'end', 20_000, 8_000);
    expect(trim.endMs).toBe(8_000);
  });
});
