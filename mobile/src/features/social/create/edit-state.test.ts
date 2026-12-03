import { describe, expect, it } from 'vitest';

import {
  hasEdits,
  isMediaEdited,
  patchMedia,
  pristineMedia,
  resetMedia,
  rotateMedia,
  toMediaEdits,
} from './edit-state';

/**
 * Composition envoyée au serveur.
 *
 * Le bug cherché est celui qui coûte cher : un média jamais touché qui part
 * avec un cadrage « média entier » en base, ou un média décalé parce qu'une
 * entrée a été sautée du tableau.
 */
describe('isMediaEdited', () => {
  it('considère un média vierge comme non modifié', () => {
    expect(isMediaEdited(pristineMedia('a1'))).toBe(false);
  });

  it('détecte un cadrage', () => {
    expect(
      isMediaEdited({
        ...pristineMedia('a1'),
        crop: { x: 0, y: 0, w: 0.5, h: 0.5 },
      }),
    ).toBe(true);
  });

  it('détecte une rotation', () => {
    expect(isMediaEdited({ ...pristineMedia('a1'), rotation: 90 })).toBe(true);
  });

  it('détecte un texte alternatif non vide', () => {
    expect(isMediaEdited({ ...pristineMedia('a1'), altText: 'Un chat' })).toBe(
      true,
    );
  });

  it('ignore un texte alternatif fait d’espaces', () => {
    expect(isMediaEdited({ ...pristineMedia('a1'), altText: '   ' })).toBe(false);
  });

  it('détecte un texte incrusté non vide', () => {
    expect(isMediaEdited({ ...pristineMedia('a1'), text: 'Bonjour' })).toBe(true);
  });

  it('ignore un texte incrusté fait d’espaces', () => {
    expect(isMediaEdited({ ...pristineMedia('a1'), text: '  \n ' })).toBe(false);
  });
});

describe('toMediaEdits', () => {
  it('rend une entrée vide pour un média vierge, sans décaler les suivants', () => {
    const edits = toMediaEdits([pristineMedia('a1'), pristineMedia('a2')]);
    expect(edits).toEqual([{}, {}]);
  });

  it('n’envoie que les champs réellement modifiés', () => {
    const edits = toMediaEdits([
      { ...pristineMedia('a1'), crop: { x: 0, y: 0, w: 0.5, h: 0.5 } },
    ]);
    expect(edits).toEqual([{ crop: { x: 0, y: 0, w: 0.5, h: 0.5 } }]);
    // La rotation par défaut n'est pas envoyée : c'est le défaut du serveur.
    expect(edits[0].rotation).toBeUndefined();
  });

  it('nettoie les espaces du texte alternatif', () => {
    const edits = toMediaEdits([
      { ...pristineMedia('a1'), altText: '  Plage  ' },
    ]);
    expect(edits[0].altText).toBe('Plage');
  });

  it('envoie le texte incrusté avec son média, jamais sur celui d’à côté', () => {
    const edits = toMediaEdits([
      pristineMedia('a1'),
      { ...pristineMedia('a2'), text: '  Le cinéma gabonais  ' },
    ]);
    expect(edits[0].text).toBeUndefined();
    expect(edits[1]).toEqual({ text: 'Le cinéma gabonais' });
  });

  it('envoie la taille du texte avec lui', () => {
    const edits = toMediaEdits([
      { ...pristineMedia('a1'), text: 'Titre', textScale: 0.14 },
    ]);
    expect(edits[0]).toEqual({ text: 'Titre', textScale: 0.14 });
  });

  it('n’envoie pas d’échelle sans texte : elle ne veut rien dire seule', () => {
    const edits = toMediaEdits([{ ...pristineMedia('a1'), textScale: 0.14 }]);
    expect(edits[0]).toEqual({});
  });

  it('envoie la police du texte avec lui', () => {
    const edits = toMediaEdits([
      { ...pristineMedia('a1'), text: 'Titre', textFont: 'signature' },
    ]);
    expect(edits[0]).toEqual({ text: 'Titre', textFont: 'signature' });
  });

  it('n’envoie pas de police sans texte', () => {
    const edits = toMediaEdits([
      { ...pristineMedia('a1'), textFont: 'signature' },
    ]);
    expect(edits[0]).toEqual({});
  });

  it('garde chaque modification sur son média', () => {
    const edits = toMediaEdits([
      pristineMedia('a1'),
      { ...pristineMedia('a2'), rotation: 180 },
    ]);
    expect(edits[0]).toEqual({});
    expect(edits[1]).toEqual({ rotation: 180 });
  });
});

describe('hasEdits', () => {
  it('est faux sans aucune modification', () => {
    expect(hasEdits([pristineMedia('a1')])).toBe(false);
  });

  it('est vrai dès qu’un média change', () => {
    expect(
      hasEdits([pristineMedia('a1'), { ...pristineMedia('a2'), rotation: 90 }]),
    ).toBe(true);
  });
});

describe('patchMedia', () => {
  it('ne modifie que le média visé', () => {
    const before = [pristineMedia('a1'), pristineMedia('a2')];
    const after = patchMedia(before, 'a2', { altText: 'Second' });
    expect(after[0]).toEqual(pristineMedia('a1'));
    expect(after[1].altText).toBe('Second');
  });
});

describe('rotateMedia', () => {
  it('avance d’un quart de tour', () => {
    expect(rotateMedia(pristineMedia('a1')).rotation).toBe(90);
  });

  it('revient à 0 après quatre quarts de tour', () => {
    let media = pristineMedia('a1');
    for (let i = 0; i < 4; i += 1) {
      media = rotateMedia(media);
    }
    expect(media.rotation).toBe(0);
  });

  it('échange le ratio du cadrage', () => {
    // Un cadrage 16:9 (w=0.9, h ≈ 0.50625 sur un média carré) devient 9:16.
    const rotated = rotateMedia({
      ...pristineMedia('a1'),
      crop: { x: 0.05, y: 0.25, w: 0.9, h: 0.5 },
    });
    expect(rotated.crop?.w).toBeCloseTo(0.5, 5);
    expect(rotated.crop?.h).toBeCloseTo(0.9, 5);
  });

  it('garde le cadrage dans le média', () => {
    const rotated = rotateMedia({
      ...pristineMedia('a1'),
      crop: { x: 0.9, y: 0.9, w: 0.1, h: 0.1 },
    });
    expect(rotated.crop!.x + rotated.crop!.w).toBeLessThanOrEqual(1.0001);
    expect(rotated.crop!.y + rotated.crop!.h).toBeLessThanOrEqual(1.0001);
  });

  it('tourne le rectangle sans le recentrer', () => {
    // Cadrage en haut à gauche : après un quart de tour, il doit toucher le
    // bord droit, pas rester au centre (l'ancien calcul recentrait).
    const rotated = rotateMedia({
      ...pristineMedia('a1'),
      crop: { x: 0, y: 0, w: 0.5, h: 0.5 },
    });
    expect(rotated.crop!.x).toBeCloseTo(0.5, 6);
    expect(rotated.crop!.y).toBeCloseTo(0, 6);
    expect(rotated.crop!.w).toBeCloseTo(0.5, 6);
    expect(rotated.crop!.h).toBeCloseTo(0.5, 6);
  });
});

describe('resetMedia', () => {
  it('retire cadrage et rotation mais garde le texte alternatif', () => {
    const reset = resetMedia({
      ...pristineMedia('a1'),
      crop: { x: 0, y: 0, w: 0.5, h: 0.5 },
      rotation: 90,
      altText: 'Un chat',
    });
    expect(reset.crop).toBeNull();
    expect(reset.rotation).toBe(0);
    expect(reset.altText).toBe('Un chat');
  });
});