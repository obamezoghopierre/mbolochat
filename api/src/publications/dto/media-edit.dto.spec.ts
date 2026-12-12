import { describe, expect, it } from 'vitest';

import {
  MIN_MEDIA_CROP,
  normalizeAdjustments,
  normalizeMediaEdit,
  pristineMediaEdit,
} from './media-edit.dto.js';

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
    expect(result).toEqual({ ok: true, value: pristineMediaEdit() });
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
        text: null,
        textScale: null,
        textFont: null,
        textColor: null,
        textStyle: null,
        textAnimation: null,
        textEffect: null,
        textAlign: null,
        textX: null,
        textY: null,
        textRotation: null,
        textStartMs: null,
        textEndMs: null,
        textAnimationDurationMs: null,
        textAnimationLoop: false,
        adjustments: null,
        mirrored: false,
        trimStartMs: null,
        trimEndMs: null,
        coverAssetId: null,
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
    expect(result).toEqual({ ok: true, value: pristineMediaEdit() });
  });

  it('nettoie les espaces autour du texte alternatif', () => {
    const result = normalizeMediaEdit({ altText: '  Plage au coucher  ' });
    expect(result.ok && result.value.altText).toBe('Plage au coucher');
  });

  it('garde le texte incrusté tel quel, fins de ligne comprises', () => {
    const result = normalizeMediaEdit({ text: 'Le cinéma gabonais\nest là' });
    expect(result.ok && result.value.text).toBe('Le cinéma gabonais\nest là');
  });

  it('garde une animation et un effet connus avec le texte', () => {
    const result = normalizeMediaEdit({
      text: 'Salut',
      textAnimation: 'pop',
      textEffect: 'neon',
    });
    expect(result.ok && result.value.textAnimation).toBe('pop');
    expect(result.ok && result.value.textEffect).toBe('neon');
  });

  it('garde la fenêtre, la durée et la boucle d’une animation connue', () => {
    const result = normalizeMediaEdit({
      text: 'Salut',
      textAnimation: 'pop',
      textStartMs: 1200.4,
      textEndMs: 4200.6,
      textAnimationDurationMs: 1500,
      textAnimationLoop: true,
    });
    expect(result.ok && result.value.textStartMs).toBe(1200);
    expect(result.ok && result.value.textEndMs).toBe(4201);
    expect(result.ok && result.value.textAnimationDurationMs).toBe(1500);
    expect(result.ok && result.value.textAnimationLoop).toBe(true);
  });

  it('borne la durée et ignore une fenêtre incohérente', () => {
    const result = normalizeMediaEdit({
      text: 'Salut',
      textAnimation: 'fade',
      textStartMs: 3000,
      textEndMs: 1000,
      textAnimationDurationMs: 10,
    });
    expect(result.ok && result.value.textStartMs).toBeNull();
    expect(result.ok && result.value.textEndMs).toBeNull();
    expect(result.ok && result.value.textAnimationDurationMs).toBe(200);
  });

  it('ignore fenêtre, durée et boucle sans texte', () => {
    expect(
      normalizeMediaEdit({
        textStartMs: 0,
        textEndMs: 2000,
        textAnimationDurationMs: 900,
        textAnimationLoop: true,
      }),
    ).toEqual({ ok: true, value: pristineMediaEdit() });
  });

  it('ignore une animation ou un effet inconnu plutôt que de le stocker', () => {
    const result = normalizeMediaEdit({
      text: 'Salut',
      textAnimation: 'explosion',
      textEffect: 'arc-en-ciel',
    });
    expect(result.ok && result.value.textAnimation).toBeNull();
    expect(result.ok && result.value.textEffect).toBeNull();
  });

  it('ignore animation et effet sans texte', () => {
    expect(
      normalizeMediaEdit({ textAnimation: 'fade', textEffect: 'halo' }),
    ).toEqual({
      ok: true,
      value: pristineMediaEdit(),
    });
  });

  it('traite un texte incrusté vide ou fait de blancs comme absent', () => {
    expect(normalizeMediaEdit({ text: '' })).toEqual({
      ok: true,
      value: pristineMediaEdit(),
    });
    expect(normalizeMediaEdit({ text: '   \n  ' })).toEqual({
      ok: true,
      value: pristineMediaEdit(),
    });
  });

  it('unifie les fins de ligne et retire les lignes vides de bord', () => {
    const result = normalizeMediaEdit({ text: '\n\nBonjour\r\nMbolo\n\n' });
    expect(result.ok && result.value.text).toBe('Bonjour\nMbolo');
  });

  it('retire les espaces de fin de ligne mais garde les lignes du milieu', () => {
    const result = normalizeMediaEdit({ text: 'Titre   \n\nSuite  ' });
    expect(result.ok && result.value.text).toBe('Titre\n\nSuite');
  });

  it('garde la taille du texte incrusté, bornée et arrondie', () => {
    const result = normalizeMediaEdit({ text: 'Titre', textScale: 0.1456 });
    expect(result.ok && result.value.textScale).toBe(0.146);
  });

  it('borne une taille hors intervalle au lieu de refuser', () => {
    expect(normalizeMediaEdit({ text: 'Titre', textScale: 9 }).ok).toBe(true);
    const high = normalizeMediaEdit({ text: 'Titre', textScale: 9 });
    expect(high.ok && high.value.textScale).toBe(0.3);
    const low = normalizeMediaEdit({ text: 'Titre', textScale: 0.001 });
    expect(low.ok && low.value.textScale).toBe(0.02);
  });

  it('ignore une taille sans texte', () => {
    const result = normalizeMediaEdit({ textScale: 0.2 });
    expect(result.ok && result.value.textScale).toBeNull();
  });

  it('garde la police du texte, en minuscules', () => {
    const result = normalizeMediaEdit({ text: 'Titre', textFont: 'Signature' });
    expect(result.ok && result.value.textFont).toBe('signature');
  });

  it('traite « default » comme aucune police', () => {
    const result = normalizeMediaEdit({ text: 'Titre', textFont: 'default' });
    expect(result.ok && result.value.textFont).toBeNull();
  });

  it('ignore une police mal formée', () => {
    const result = normalizeMediaEdit({
      text: 'Titre',
      textFont: 'Comic Sans!',
    });
    expect(result.ok && result.value.textFont).toBeNull();
  });

  it('garde la couleur du texte, en minuscules', () => {
    const result = normalizeMediaEdit({ text: 'Titre', textColor: '#FF3B5C' });
    expect(result.ok && result.value.textColor).toBe('#ff3b5c');
  });

  it('traite le blanc comme aucune couleur choisie', () => {
    const result = normalizeMediaEdit({ text: 'Titre', textColor: '#ffffff' });
    expect(result.ok && result.value.textColor).toBeNull();
  });

  it('ignore une couleur sans texte', () => {
    const result = normalizeMediaEdit({ textColor: '#ff3b5c' });
    expect(result.ok && result.value.textColor).toBeNull();
  });

  it('ignore une police sans texte', () => {
    const result = normalizeMediaEdit({ textFont: 'classic' });
    expect(result.ok && result.value.textFont).toBeNull();
  });

  it('ignore une taille non finie', () => {
    const result = normalizeMediaEdit({ text: 'Titre', textScale: Number.NaN });
    expect(result.ok && result.value.textScale).toBeNull();
  });

  it('borne le texte incrusté à six lignes', () => {
    const result = normalizeMediaEdit({ text: 'a\nb\nc\nd\ne\nf\ng' });
    expect(result.ok && result.value.text).toBe('a\nb\nc\nd\ne\nf');
  });

  it('applique la rotation par défaut', () => {
    const result = normalizeMediaEdit({ altText: 'x' });
    expect(result.ok && result.value.rotation).toBe(0);
  });

  it('conserve le miroir et les réglages d’un média', () => {
    const result = normalizeMediaEdit({
      mirrored: true,
      adjustments: { brightness: 20, vignette: 40 },
    });
    expect(result.ok && result.value.mirrored).toBe(true);
    expect(result.ok && result.value.adjustments).toEqual({
      brightness: 20,
      contrast: 0,
      saturation: 0,
      warmth: 0,
      fade: 0,
      vignette: 40,
    });
  });

  it('ne stocke pas de réglages pour six curseurs à zéro', () => {
    const result = normalizeMediaEdit({
      adjustments: { brightness: 0, contrast: 0, saturation: 0 },
    });
    expect(result.ok && result.value.adjustments).toBeNull();
  });
});

/**
 * Réglages photo : entiers bornés, vignette jamais négative, et « tous à zéro »
 * vaut absence — sinon chaque passage dans l'éditeur marquerait le média comme
 * retouché et la publication enverrait une composition vide.
 */
describe('normalizeAdjustments', () => {
  it('rend null sans réglages', () => {
    expect(normalizeAdjustments(undefined)).toBeNull();
    expect(normalizeAdjustments(null)).toBeNull();
    expect(normalizeAdjustments({})).toBeNull();
  });

  it('borne les curseurs à −100 et +100', () => {
    const result = normalizeAdjustments({ brightness: 400, contrast: -400 });
    expect(result).toEqual({
      brightness: 100,
      contrast: -100,
      saturation: 0,
      warmth: 0,
      fade: 0,
      vignette: 0,
    });
  });

  it('arrondit les valeurs décimales', () => {
    const result = normalizeAdjustments({ saturation: 12.6 });
    expect(result?.saturation).toBe(13);
  });

  it('ramène une vignette négative à zéro', () => {
    // Une vignette négative éclaircirait les bords : ce n'est pas un réglage
    // proposé par l'éditeur, donc on ne la stocke pas telle quelle.
    const result = normalizeAdjustments({ vignette: -30, fade: 10 });
    expect(result?.vignette).toBe(0);
    expect(result?.fade).toBe(10);
  });
});
