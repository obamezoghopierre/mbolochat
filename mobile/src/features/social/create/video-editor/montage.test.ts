import { describe, expect, it } from 'vitest';

import {
  canRedoHistory,
  canUndoHistory,
  clampTrim,
  clipAspect,
  createHistory,
  createMontage,
  dressMontageText,
  emptyMontageText,
  HISTORY_LIMIT,
  MAX_TRIM_WINDOW_MS,
  MIN_TRIM_MS,
  montageDurationMs,
  placedClips,
  playbackWindow,
  pushHistory,
  redoHistory,
  renameMontage,
  replacePresent,
  setClipDuration,
  setMontageText,
  setTrim,
  toMediaTextEdit,
  toMediaTrimEdit,
  trimFromHandle,
  trimOf,
  undoHistory,
  type Montage,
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

  it('plafonne la fenêtre initiale aux trois premières minutes', () => {
    const montage = createMontage([clip('a', 240_000)], 'Essai');
    expect(trimOf(montage, 'a')).toEqual({ startMs: 0, endMs: MAX_TRIM_WINDOW_MS });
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

  it('plafonne l’extension d’une coupe entière aux trois premières minutes', () => {
    const montage = setClipDuration(createMontage([clip('a', 0)], 'Essai'), 'a', 240_000);
    expect(trimOf(montage, 'a')).toEqual({ startMs: 0, endMs: MAX_TRIM_WINDOW_MS });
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



describe('setMontageText', () => {
  it('pose le texte, puis le retire quand la saisie est vidée', () => {
    const base = createMontage([clip('a', 1_000)], 'Essai');
    expect(base.text).toBeNull();
    const withText = setMontageText(base, 'Bonjour');
    expect(withText.text).toEqual({ ...emptyMontageText(), text: 'Bonjour' });
    // Un texte vide vaut « aucun texte » : c'est l'état que le serveur stocke.
    expect(setMontageText(withText, '').text).toBeNull();
  });

  it('garde les habillages déjà réglés', () => {
    const base = setMontageText(createMontage([clip('a', 1_000)], 'Essai'), 'Salut');
    const dressed = {
      ...base,
      text: { ...emptyMontageText(), text: 'Salut', color: '#FFFC00', scale: 0.12 },
    };
    const next = setMontageText(dressed, 'Salut à tous');
    expect(next.text?.color).toBe('#FFFC00');
    expect(next.text?.scale).toBe(0.12);
    expect(next.text?.text).toBe('Salut à tous');
  });

  it('ne rend pas un nouveau montage pour le même texte', () => {
    const base = setMontageText(createMontage([clip('a', 1_000)], 'Essai'), 'Bonjour');
    expect(setMontageText(base, 'Bonjour')).toBe(base);
  });
});

describe('toMediaTextEdit', () => {
  it('n’envoie rien sans texte', () => {
    expect(toMediaTextEdit(null)).toEqual({});
    expect(toMediaTextEdit(emptyMontageText())).toEqual({});
    expect(toMediaTextEdit({ ...emptyMontageText(), text: '   ' })).toEqual({});
  });

  it('envoie le texte seul, nettoyé', () => {
    expect(toMediaTextEdit({ ...emptyMontageText(), text: '  Bonjour  ' })).toEqual({
      text: 'Bonjour',
    });
  });

  it('ajoute les habillages réglés', () => {
    expect(
      toMediaTextEdit({
        ...emptyMontageText(),
        text: 'Salut',
        scale: 0.12,
        color: '#FFFC00',
        x: 0.5,
        y: 0.25,
      }),
    ).toEqual({ text: 'Salut', textScale: 0.12, textColor: '#FFFC00', textX: 0.5, textY: 0.25 });
  });

  it('n’envoie jamais une position incomplète', () => {
    expect(toMediaTextEdit({ ...emptyMontageText(), text: 'Salut', x: 0.5 })).toEqual({
      text: 'Salut',
    });
  });
});



describe('dressMontageText', () => {
  it('règle la police et la couleur sans toucher au texte', () => {
    let montage = setMontageText(createMontage([clip('a', 1_000)], 'Essai'), 'Salut');
    montage = dressMontageText(montage, { font: 'marker', color: '#FFFC00', scale: 0.12 });
    expect(montage.text).toEqual({
      ...emptyMontageText(),
      text: 'Salut',
      font: 'marker',
      color: '#FFFC00',
      scale: 0.12,
    });
  });

  it('habille aussi une composition encore vide', () => {
    const montage = dressMontageText(createMontage([clip('a', 1_000)], 'Essai'), {
      color: '#FF3B5C',
    });
    expect(montage.text).toEqual({ ...emptyMontageText(), color: '#FF3B5C' });
  });

  it('ne rend pas un nouveau montage si rien ne change', () => {
    const base = setMontageText(createMontage([clip('a', 1_000)], 'Essai'), 'Salut');
    expect(dressMontageText(base, {})).toBe(base);
    expect(dressMontageText(base, { font: null, style: null })).toBe(base);
  });
});

describe('historique', () => {
  function trimmed(startMs: number, endMs: number, base?: Montage): Montage {
    return setTrim(base ?? createMontage([clip('a', 28_000)], 'Essai'), 'a', { startMs, endMs });
  }

  it('annule et rétablit la découpe, pas à pas', () => {
    const initial = createMontage([clip('a', 28_000)], 'Essai');
    let history = createHistory(initial);
    expect(canUndoHistory(history)).toBe(false);
    expect(canRedoHistory(history)).toBe(false);

    history = pushHistory(history, trimmed(2_000, 20_000, initial));
    history = pushHistory(history, trimmed(4_000, 12_000, history.present));
    expect(canUndoHistory(history)).toBe(true);

    history = undoHistory(history);
    expect(trimOf(history.present, 'a')).toEqual({ startMs: 2_000, endMs: 20_000 });

    history = undoHistory(history);
    expect(history.present).toBe(initial);
    expect(canUndoHistory(history)).toBe(false);
    expect(undoHistory(history)).toBe(history);

    history = redoHistory(history);
    expect(trimOf(history.present, 'a')).toEqual({ startMs: 2_000, endMs: 20_000 });
    history = redoHistory(history);
    expect(trimOf(history.present, 'a')).toEqual({ startMs: 4_000, endMs: 12_000 });
    expect(canRedoHistory(history)).toBe(false);
    expect(redoHistory(history)).toBe(history);
  });

  it('abandonne le futur dès qu’une nouvelle action est enregistrée', () => {
    const initial = createMontage([clip('a', 28_000)], 'Essai');
    let history = pushHistory(createHistory(initial), trimmed(2_000, 20_000, initial));
    history = undoHistory(history);
    history = pushHistory(history, trimmed(6_000, 9_000, history.present));
    expect(canRedoHistory(history)).toBe(false);
    expect(history.future).toEqual([]);
  });

  it('ne crée pas d’étape pour un montage inchangé', () => {
    const history = createHistory(createMontage([clip('a', 28_000)], 'Essai'));
    expect(pushHistory(history, history.present)).toBe(history);
    expect(replacePresent(history, history.present)).toBe(history);
  });

  it('fusionne la frappe via replacePresent, un seul annuler revient au départ', () => {
    const initial = createMontage([clip('a', 28_000)], 'Essai');
    let history = pushHistory(createHistory(initial), setMontageText(initial, 'S'));
    history = replacePresent(history, setMontageText(history.present, 'Salut'));
    expect(history.present.text?.text).toBe('Salut');
    history = undoHistory(history);
    expect(history.present).toBe(initial);
  });

  it('borne la profondeur de l’historique', () => {
    let history = createHistory(renameMontage(createMontage([clip('a', 28_000)], 'Essai'), 'M0'));
    for (let i = 1; i <= HISTORY_LIMIT + 10; i += 1) {
      history = pushHistory(history, renameMontage(history.present, `M${i}`));
    }
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    expect(history.present.name).toBe(`M${HISTORY_LIMIT + 10}`);
    for (let i = 0; i < HISTORY_LIMIT; i += 1) {
      history = undoHistory(history);
    }
    // Les plus anciennes étapes sont tombées : retour au plus ancien conservé.
    expect(history.present.name).toBe('M10');
    expect(canUndoHistory(history)).toBe(false);
  });
});
