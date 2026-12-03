import { describe, expect, it } from 'vitest';

import {
  MAX_OVERLAY_TEXT,
  clampTextScale,
  normalizeOverlayText,
  overlayTextSize,
  textScaleFromDrag,
  textScaleToProgress,
  type OverlayTextTheme,
} from '@/features/social/create/edit-text';

/**
 * Règles pures du texte incrusté. Elles doivent rester alignées sur le serveur
 * (`normalizeMediaEdit`) : le client nettoie ce qu'il montre, le serveur ce
 * qu'il stocke, et les deux tombent d'accord.
 *
 * Le thème est écrit ici en clair : ce module ne doit jamais importer
 * `constants/theme` (qui tire React Native), sinon il n'est plus testable.
 */
const THEME: OverlayTextTheme = {
  textOverlaySize: 28,
  textOverlayRatio: 0.07,
  textOverlayMinSize: 11,
  textOverlayMaxLines: 6,
  textScaleMin: 0.02,
  textScaleMax: 0.28,
};

const normalize = (text: string | null | undefined) =>
  normalizeOverlayText(text, THEME.textOverlayMaxLines);

describe('normalizeOverlayText', () => {
  it('garde un texte simple tel quel', () => {
    expect(normalize('Le cinéma gabonais')).toBe('Le cinéma gabonais');
  });

  it('traite un texte vide ou fait de blancs comme absent', () => {
    expect(normalize('')).toBeNull();
    expect(normalize('   \n  ')).toBeNull();
    expect(normalize(null)).toBeNull();
    expect(normalize(undefined)).toBeNull();
  });

  it('unifie les fins de ligne et retire les lignes vides de bord', () => {
    expect(normalize('\n\nBonjour\r\nMbolo\n\n')).toBe('Bonjour\nMbolo');
  });

  it('garde une ligne vide au milieu : c’est un saut de ligne voulu', () => {
    expect(normalize('Titre\n\nSuite')).toBe('Titre\n\nSuite');
  });

  it('retire les espaces de fin de ligne', () => {
    expect(normalize('Titre   \nSuite  ')).toBe('Titre\nSuite');
  });

  it('borne le nombre de lignes', () => {
    const lines = Array.from({ length: THEME.textOverlayMaxLines + 2 }, (_, i) => `L${i}`);
    expect(normalize(lines.join('\n'))?.split('\n')).toHaveLength(THEME.textOverlayMaxLines);
  });

  it('borne la longueur du texte', () => {
    expect(normalize('a'.repeat(MAX_OVERLAY_TEXT + 50))).toHaveLength(MAX_OVERLAY_TEXT);
  });
});

describe('overlayTextSize', () => {
  it('grandit avec la largeur du média', () => {
    expect(overlayTextSize(800, THEME)).toBeGreaterThan(overlayTextSize(400, THEME));
  });

  it('rend la taille de référence dans l’aperçu d’édition (400 points de large)', () => {
    expect(overlayTextSize(400, THEME)).toBe(THEME.textOverlaySize);
  });

  it('ne descend pas sous la borne lisible sur une vignette', () => {
    expect(overlayTextSize(40, THEME)).toBe(THEME.textOverlayMinSize);
  });

  it('suit l’échelle choisie par l’auteur plutôt qu’un plafond arbitraire', () => {
    // 20 % de 400 points : la taille que l'auteur a réglée avec la barre.
    expect(overlayTextSize(400, THEME, 0.2)).toBe(80);
  });

  it('ignore une échelle hors bornes', () => {
    expect(overlayTextSize(400, THEME, 5)).toBe(Math.round(400 * THEME.textScaleMax));
    expect(overlayTextSize(400, THEME, 0.0001)).toBe(THEME.textOverlayMinSize);
  });

  it('retombe sur la taille de référence quand la largeur n’est pas mesurée', () => {
    expect(overlayTextSize(0, THEME)).toBe(THEME.textOverlaySize);
  });
});

describe('clampTextScale', () => {
  it('ramène dans les bornes du thème', () => {
    expect(clampTextScale(1, THEME)).toBe(THEME.textScaleMax);
    expect(clampTextScale(0, THEME)).toBe(THEME.textScaleMin);
  });

  it('arrondit au millième, ce que la base stocke', () => {
    expect(clampTextScale(0.123456, THEME)).toBe(0.123);
  });

  it('revient au défaut devant une valeur non finie', () => {
    expect(clampTextScale(Number.NaN, THEME)).toBe(THEME.textOverlayRatio);
  });
});

describe('textScaleFromDrag', () => {
  const span = THEME.textScaleMax - THEME.textScaleMin;

  it('agrandit le texte en glissant vers le haut', () => {
    const start = 0.1;
    expect(textScaleFromDrag(start, 50, 200, THEME)).toBeGreaterThan(start);
  });

  it('réduit le texte en glissant vers le bas', () => {
    const start = 0.1;
    expect(textScaleFromDrag(start, -50, 200, THEME)).toBeLessThan(start);
  });

  it('couvre toute l’amplitude sur la course complète', () => {
    expect(textScaleFromDrag(THEME.textScaleMin, 200, 200, THEME)).toBe(THEME.textScaleMax);
    expect(textScaleFromDrag(THEME.textScaleMax, -200, 200, THEME)).toBe(THEME.textScaleMin);
  });

  it('suit la même proportion quelle que soit la longueur de la course', () => {
    // À mi-course, on est à mi-amplitude — sur un petit comme sur un grand écran.
    const short = textScaleFromDrag(THEME.textScaleMin, 50, 100, THEME);
    const long = textScaleFromDrag(THEME.textScaleMin, 100, 200, THEME);
    expect(short).toBe(long);
    expect(short).toBeCloseTo(THEME.textScaleMin + span / 2, 3);
  });

  it('ne sort jamais des bornes, même en glissant très loin', () => {
    expect(textScaleFromDrag(0.1, 5000, 200, THEME)).toBe(THEME.textScaleMax);
    expect(textScaleFromDrag(0.1, -5000, 200, THEME)).toBe(THEME.textScaleMin);
  });

  it('ne bouge pas si la course est nulle', () => {
    expect(textScaleFromDrag(0.12, 40, 0, THEME)).toBe(0.12);
  });
});

describe('textScaleToProgress', () => {
  it('place le curseur en bas au minimum et en haut au maximum', () => {
    expect(textScaleToProgress(THEME.textScaleMin, THEME)).toBe(0);
    expect(textScaleToProgress(THEME.textScaleMax, THEME)).toBe(1);
  });

  it('est l’inverse du glissement : la position retrouve l’échelle', () => {
    const moved = textScaleFromDrag(0.1, 60, 200, THEME);
    const progress = textScaleToProgress(moved, THEME);
    // Rejouer la même course depuis le minimum redonne la même échelle.
    expect(textScaleFromDrag(THEME.textScaleMin, progress * 200, 200, THEME)).toBe(moved);
  });
});
