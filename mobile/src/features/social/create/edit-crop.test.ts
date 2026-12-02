import { describe, expect, it } from 'vitest';

import {
  FULL_CROP,
  clampCrop,
  coverCrop,
  cropAspect,
  cropEquals,
  cropForAspect,
  cropImageFrame,
  cropWindowSize,
  mediaAspect,
  mediaFrame,
  rotateCrop,
  rotatedSize,
  translateCrop,
  zoomCrop,
} from './edit-crop';

/**
 * Mathématique du recadrage de l'éditeur.
 *
 * Ces calculs décident de ce que l'auteur voit et de ce qui finit en base :
 * une erreur d'un facteur ici, et le fil montre un cadrage différent de
 * l'aperçu. D'où la vérification sur des cas chiffrés.
 */
describe('cropForAspect', () => {
  it('rend le média entier pour le ratio Original', () => {
    // Photo paysage 1200×800, ratio demandé null (Original).
    expect(cropForAspect(null, 1200, 800, null)).toEqual(FULL_CROP);
  });

  it('rogne un paysage en carré, centré', () => {
    // 1200×800 → carré 800×800, centré horizontalement : x = 200/1200.
    const crop = cropForAspect(null, 1200, 800, 1);
    expect(crop.w * 1200).toBeCloseTo(800, 5);
    expect(crop.h * 800).toBeCloseTo(800, 5);
    expect(crop.x * 1200).toBeCloseTo(200, 5);
    expect(crop.y).toBeCloseTo(0, 5);
  });

  it('rogne un portrait en carré, centré verticalement', () => {
    // 800×1600 → carré 800×800, centré verticalement : y = 400/1600.
    const crop = cropForAspect(null, 800, 1600, 1);
    expect(crop.w).toBeCloseTo(1, 5);
    expect(crop.h * 1600).toBeCloseTo(800, 5);
    expect(crop.y * 1600).toBeCloseTo(400, 5);
  });

  it('respecte le ratio 4:5', () => {
    const crop = cropForAspect(null, 1200, 1200, 4 / 5);
    // 4:5 est plus haut que large : h = 1, w = 0.8 du côté le plus grand.
    expect(crop.h).toBeCloseTo(1, 5);
    expect((crop.w * 1200) / (crop.h * 1200)).toBeCloseTo(4 / 5, 5);
  });

  it('conserve le cadrage d’origine quand le média a déjà le bon ratio', () => {
    const crop = cropForAspect(null, 1080, 1080, 1);
    expect(crop).toEqual(FULL_CROP);
  });

  it('ne sort jamais du média', () => {
    const crop = cropForAspect({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 }, 1000, 1000, 1);
    expect(crop.x + crop.w).toBeLessThanOrEqual(1.0001);
    expect(crop.y + crop.h).toBeLessThanOrEqual(1.0001);
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
  });

  it('rend un cadrage borné quand les dimensions sont inconnues', () => {
    const crop = cropForAspect({ x: 2, y: 2, w: 0.5, h: 0.5 }, 0, 0, 1);
    expect(crop.x).toBeLessThanOrEqual(1);
    expect(crop.y).toBeLessThanOrEqual(1);
  });
});

describe('clampCrop', () => {
  it('ramène un cadrage débordant dans le média', () => {
    const crop = clampCrop({ x: 0.8, y: 0.8, w: 0.5, h: 0.5 });
    expect(crop).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  });

  it('refuse une taille nulle ou négative', () => {
    const crop = clampCrop({ x: 0, y: 0, w: 0, h: -1 });
    expect(crop.w).toBeGreaterThan(0);
    expect(crop.h).toBeGreaterThan(0);
  });
});

describe('cropEquals', () => {
  it('traite null et le média entier comme équivalents', () => {
    expect(cropEquals(null, FULL_CROP)).toBe(true);
    expect(cropEquals(FULL_CROP, null)).toBe(true);
  });

  it('ignore les écarts dus aux flottants', () => {
    expect(
      cropEquals(
        { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
        { x: 0.10000001, y: 0.1, w: 0.8, h: 0.8 },
      ),
    ).toBe(true);
  });

  it('distingue deux cadrages réellement différents', () => {
    expect(
      cropEquals(
        { x: 0, y: 0, w: 0.8, h: 0.8 },
        { x: 0, y: 0, w: 0.9, h: 0.9 },
      ),
    ).toBe(false);
  });
});

describe('cropWindowSize', () => {
  it('remplit la largeur disponible en paysage', () => {
    const size = cropWindowSize(2, 400, 600);
    expect(size).toEqual({ width: 400, height: 200 });
  });

  it('est borné par la hauteur disponible en portrait', () => {
    const size = cropWindowSize(0.5, 400, 300);
    expect(size.height).toBe(300);
    expect(size.width).toBe(150);
  });

  it('rend une taille nulle sans place', () => {
    expect(cropWindowSize(1, 0, 100)).toEqual({ width: 0, height: 0 });
  });
});

describe('translateCrop', () => {
  const base = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 };

  it('recule le cadrage quand le doigt pousse le média vers la droite', () => {
    // Le média entier est affiché à 1000 / 0.5 = 2000 px de large : 100 px
    // font 0.05 du média, pas 0.1.
    const crop = translateCrop(base, 100, 0, 1000, 1000, 1000, 1000);
    expect(crop.x).toBeCloseTo(0.05, 5);
    expect(crop.y).toBeCloseTo(0.1, 5);
  });

  it('garde la même vitesse quand le cadrage n’a pas le ratio du média', () => {
    // Carré de 500 px de côté sur une photo 1000×2000, fenêtre 400×400 : le
    // média entier est affiché à 800 px de large, donc 80 px font 0.1.
    const crop = translateCrop(
      { x: 0.1, y: 0.25, w: 0.5, h: 0.25 },
      80,
      0,
      1000,
      2000,
      400,
      400,
    );
    expect(crop.x).toBeCloseTo(0, 5);
    expect(crop.y).toBeCloseTo(0.25, 5);
  });

  it('ne laisse pas sortir le cadrage du média', () => {
    const crop = translateCrop(base, 100_000, 100_000, 1000, 1000, 1000, 1000);
    expect(crop.x).toBeCloseTo(0, 5);
    expect(crop.y).toBeCloseTo(0, 5);
  });
});

describe('zoomCrop', () => {
  it('rétrécit le cadrage en zoomant', () => {
    const crop = zoomCrop({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, 2, 0.5, 0.5);
    expect(crop.w).toBeCloseTo(0.25, 5);
    expect(crop.h).toBeCloseTo(0.25, 5);
  });

  it('garde le point pincé sous les doigts', () => {
    const before = { x: 0, y: 0, w: 1, h: 1 };
    // Pincement au centre : le centre du cadrage ne bouge pas.
    const crop = zoomCrop(before, 2, 0.5, 0.5);
    expect(crop.x).toBeCloseTo(0.25, 5);
    expect(crop.y).toBeCloseTo(0.25, 5);
  });

  it('dézoomer ne dépasse pas le média entier', () => {
    const crop = zoomCrop(FULL_CROP, 0.25, 0.5, 0.5);
    expect(crop).toEqual(FULL_CROP);
  });

  it('ignore un facteur invalide', () => {
    const before = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 };
    expect(zoomCrop(before, 0, 0.5, 0.5)).toEqual(before);
    expect(zoomCrop(before, Number.NaN, 0.5, 0.5)).toEqual(before);
  });
});

describe('cropAspect', () => {
  it('rend le ratio natif pour le média entier', () => {
    expect(cropAspect(null, 1080, 1350)).toBeCloseTo(0.8, 5);
  });

  it('rend null sans dimensions connues', () => {
    expect(cropAspect(null, 0, 0)).toBeNull();
  });
});

describe('cropImageFrame', () => {
  it('place le média pour que le cadrage tombe dans la fenêtre', () => {
    // Média 1000×1000 affiché à 500 px dans une fenêtre 250×250, cadrage
    // centré (0.25, 0.25, 0.5, 0.5) : le décalage vaut -0.25 × 500 = -125.
    const frame = cropImageFrame(
      { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
      1000,
      1000,
      250,
      250,
    );
    expect(frame.width).toBeCloseTo(500, 5);
    expect(frame.height).toBeCloseTo(500, 5);
    expect(frame.left).toBeCloseTo(-125, 5);
    expect(frame.top).toBeCloseTo(-125, 5);
  });

  it('ne décale pas un média entier', () => {
    const frame = cropImageFrame(FULL_CROP, 1000, 1000, 250, 250);
    expect(frame.left).toBeCloseTo(0, 5);
    expect(frame.top).toBeCloseTo(0, 5);
  });
});

describe('rotatedSize', () => {
  it('échange largeur et hauteur pour un quart de tour', () => {
    expect(rotatedSize(1000, 500, 90)).toEqual({ width: 500, height: 1000 });
    expect(rotatedSize(1000, 500, 270)).toEqual({ width: 500, height: 1000 });
  });

  it('garde les dimensions pour 0 et 180', () => {
    expect(rotatedSize(1000, 500, 0)).toEqual({ width: 1000, height: 500 });
    expect(rotatedSize(1000, 500, 180)).toEqual({ width: 1000, height: 500 });
  });
});

describe('mediaAspect', () => {
  it('suit le ratio du média sans cadrage', () => {
    expect(mediaAspect(null, 0, 1000, 500)).toBeCloseTo(2, 5);
  });

  it('tient compte de la rotation', () => {
    expect(mediaAspect(null, 90, 1000, 500)).toBeCloseTo(0.5, 5);
  });

  it('suit le ratio du cadrage dans l’espace tourné', () => {
    expect(
      mediaAspect({ x: 0.25, y: 0, w: 0.5, h: 1 }, 0, 1000, 500),
    ).toBeCloseTo(1, 5);
  });

  it('rend null sans dimensions connues', () => {
    expect(mediaAspect(null, 0, 0, 0)).toBeNull();
  });
});

describe('coverCrop', () => {
  it('rend le cadrage tel quel quand son ratio est celui de la fenêtre', () => {
    const crop = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    expect(coverCrop(crop, 0, 1000, 1000, 250, 250)).toEqual(crop);
  });

  it('rogne l’excédent pour couvrir un cadre plus large', () => {
    // Photo portrait 1000×2000 (ratio 0.5) dans un cadre 4:5 (0.8) : on garde
    // toute la largeur et on rogne la hauteur, centré sur le cadrage.
    const crop = coverCrop(FULL_CROP, 0, 1000, 2000, 400, 500);
    expect(crop.x).toBeCloseTo(0, 6);
    expect(crop.w).toBeCloseTo(1, 6);
    expect(crop.h).toBeCloseTo(0.625, 6);
    expect(crop.y).toBeCloseTo(0.1875, 6);
  });

  it('tient compte de la rotation avant de rogner', () => {
    // Le même média tourné d’un quart de tour devient paysage (ratio 2) :
    // c’est la largeur qui est rognée pour tenir dans un cadre 4:5.
    const crop = coverCrop(FULL_CROP, 90, 1000, 2000, 400, 500);
    expect(crop.y).toBeCloseTo(0, 6);
    expect(crop.h).toBeCloseTo(1, 6);
    expect(crop.w).toBeCloseTo(0.4, 6);
    expect(crop.x).toBeCloseTo(0.3, 6);
  });
});

describe('mediaFrame', () => {
  it('retombe sur cropImageFrame sans rotation', () => {
    const crop = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
    expect(mediaFrame(crop, 0, 1000, 1000, 250, 250)).toEqual({
      ...cropImageFrame(crop, 1000, 1000, 250, 250),
      rotation: 0,
    });
  });

  it('centre le cadrage dans une fenêtre d’un autre ratio', () => {
    // Photo portrait 1000×2000 dans un cadre 400×500 : la vue non tournée
    // (400×800) est décalée de -150 px pour montrer le centre du cadrage.
    const frame = mediaFrame(FULL_CROP, 0, 1000, 2000, 400, 500);
    expect(frame.width).toBeCloseTo(400, 5);
    expect(frame.height).toBeCloseTo(800, 5);
    expect(frame.left).toBeCloseTo(0, 5);
    expect(frame.top).toBeCloseTo(-150, 5);
  });

  it('centre la vue tournée sur la boîte du cadrage', () => {
    // Média 1000×500 tourné de 90° (boîte 500×1000) dans une fenêtre 250×500.
    // La vue non tournée (500×250) doit être centrée sur la fenêtre.
    const frame = mediaFrame(FULL_CROP, 90, 1000, 500, 250, 500);
    expect(frame.width).toBeCloseTo(500, 5);
    expect(frame.height).toBeCloseTo(250, 5);
    expect(frame.left).toBeCloseTo(-125, 5);
    expect(frame.top).toBeCloseTo(125, 5);
    expect(frame.rotation).toBe(90);
  });
});

describe('rotateCrop', () => {
  it('tourne le rectangle exactement, sans recentrer', () => {
    // Coin haut-gauche 0.5×0.25 : après un quart de tour il touche le bord
    // droit, pas le centre du média.
    expect(rotateCrop({ x: 0, y: 0, w: 0.5, h: 0.25 })).toEqual({
      x: 0.75,
      y: 0,
      w: 0.25,
      h: 0.5,
    });
  });

  it('revient au cadrage initial après quatre quarts de tour', () => {
    const crop = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const back = rotateCrop(crop, 4);
    expect(back.x).toBeCloseTo(crop.x, 6);
    expect(back.y).toBeCloseTo(crop.y, 6);
    expect(back.w).toBeCloseTo(crop.w, 6);
    expect(back.h).toBeCloseTo(crop.h, 6);
  });

  it('garde le cadrage dans le média', () => {
    const crop = rotateCrop({ x: 0.9, y: 0.9, w: 0.1, h: 0.1 });
    expect(crop.x + crop.w).toBeLessThanOrEqual(1.0001);
    expect(crop.y + crop.h).toBeLessThanOrEqual(1.0001);
  });
});