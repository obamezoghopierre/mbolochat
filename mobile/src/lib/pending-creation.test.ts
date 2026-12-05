import { beforeEach, describe, expect, it } from 'vitest';

import {
  consumePendingCreation,
  peekPendingCreation,
  setPendingCreation,
  type PendingCreation,
} from '@/lib/pending-creation';

/**
 * Le transfert de création est un slot unique en mémoire de module : ces tests
 * figent les deux contrats dont dépendent les écrans.
 * - `consume` livre une seule fois, puis rend le slot à l'écran suivant ;
 * - `peek` relit sans consommer, pour qu'un remontage de l'éditeur (Fast
 *   Refresh, restauration de route) retrouve la création au lieu de `null`.
 */
function creation(uri: string): PendingCreation {
  return {
    assets: [
      {
        uri,
        kind: 'image',
        mime: 'image/jpeg',
        name: 'photo.jpg',
        size: null,
        width: 1080,
        height: 1920,
      },
    ],
    filter: null,
  };
}

describe('pending-creation', () => {
  beforeEach(() => {
    // Le singleton vit au niveau du module : on le vide avant chaque cas.
    setPendingCreation(null);
    consumePendingCreation();
  });

  it('livre la création une seule fois', () => {
    setPendingCreation(creation('file:///a.jpg'));

    expect(consumePendingCreation()?.assets[0]?.uri).toBe('file:///a.jpg');
    expect(consumePendingCreation()).toBeNull();
  });

  it('relit la dernière création consommée sans la reprendre', () => {
    setPendingCreation(creation('file:///b.jpg'));
    consumePendingCreation();

    // Le remontage de l'éditeur retombe sur la même création, deux fois de suite.
    expect(peekPendingCreation()?.assets[0]?.uri).toBe('file:///b.jpg');
    expect(peekPendingCreation()?.assets[0]?.uri).toBe('file:///b.jpg');
    // Et la lecture n'a rien repris : le slot reste vide pour l'écran suivant.
    expect(consumePendingCreation()).toBeNull();
  });

  it('préfère la création encore en attente à la précédente', () => {
    setPendingCreation(creation('file:///old.jpg'));
    consumePendingCreation();
    setPendingCreation(creation('file:///new.jpg'));

    expect(peekPendingCreation()?.assets[0]?.uri).toBe('file:///new.jpg');
    expect(consumePendingCreation()?.assets[0]?.uri).toBe('file:///new.jpg');
    expect(peekPendingCreation()?.assets[0]?.uri).toBe('file:///new.jpg');
  });
});
