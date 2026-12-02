import { describe, expect, it } from 'vitest';

import { needsSeek, SYNC_TOLERANCE_S, trackPositionAt } from './sound-track-position';

describe('position de la piste musicale d’une vidéo', () => {
  it('démarre au début de la piste sans décalage', () => {
    expect(trackPositionAt(0, 0, 180)).toBe(0);
    expect(trackPositionAt(5, 0, 180)).toBe(5);
  });

  it('respecte le décalage de départ choisi par l’auteur', () => {
    expect(trackPositionAt(0, 30_000, 180)).toBe(30);
    expect(trackPositionAt(10, 30_000, 180)).toBe(40);
  });

  it('reprend depuis le début quand la piste est plus courte que la vidéo', () => {
    // Piste de 60 s démarrée à 45 s : au bout de 20 s de vidéo, elle a bouclé.
    expect(trackPositionAt(20, 45_000, 60)).toBe(5);
  });

  it('avance sans boucle quand la durée de la piste est inconnue', () => {
    expect(trackPositionAt(500, 0, 0)).toBe(500);
  });

  it('ignore un décalage ou une position négative', () => {
    expect(trackPositionAt(-1, -5_000, 0)).toBe(0);
  });

  it('ne rattrape pas un écart inférieur à la tolérance', () => {
    expect(needsSeek(10, 10 + SYNC_TOLERANCE_S / 2)).toBe(false);
  });

  it('rattrape un écart supérieur à la tolérance, dans les deux sens', () => {
    expect(needsSeek(10, 10 + SYNC_TOLERANCE_S * 2)).toBe(true);
    expect(needsSeek(10, 10 - SYNC_TOLERANCE_S * 2)).toBe(true);
  });

  it('rattrape le retour au début de la vidéo en boucle', () => {
    // Vidéo en boucle : 59,9 s → 0 s. La piste doit suivre.
    expect(needsSeek(trackPositionAt(59.9, 0, 180), trackPositionAt(0, 0, 180))).toBe(true);
  });
});
