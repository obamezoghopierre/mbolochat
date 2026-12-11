import { beforeEach, describe, expect, it } from 'vitest';

import {
  consumePendingCreation,
  peekEditorDraft,
  peekPendingCreation,
  setEditorDraft,
  setPendingCreation,
  type EditorDraft,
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

function draft(uri: string): EditorDraft {
  return {
    assets: creation(uri).assets,
    edits: [],
    slideOrder: [{ kind: 'media', uri }],
    index: 0,
    filter: 'f1',
    filterIntensity: 80,
  };
}

describe('pending-creation', () => {
  beforeEach(() => {
    // Le singleton vit au niveau du module : `setPendingCreation(null)` vide le
    // slot **et** le brouillon.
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

  it('garde le brouillon de l’éditeur à travers une consommation', () => {
    setPendingCreation(creation('file:///b.jpg'));
    setEditorDraft(draft('file:///b.jpg'));
    consumePendingCreation();

    // Le remontage retrouve les retouches, pas seulement les médias.
    expect(peekEditorDraft()?.filter).toBe('f1');
    expect(peekEditorDraft()?.filterIntensity).toBe(80);
    expect(peekEditorDraft()?.slideOrder[0]).toEqual({
      kind: 'media',
      uri: 'file:///b.jpg',
    });
  });

  it('efface le brouillon à chaque entrée fraîche', () => {
    setEditorDraft(draft('file:///old.jpg'));
    expect(peekEditorDraft()).not.toBeNull();

    // Nouvelle sélection depuis la galerie / la caméra : le brouillon précédent
    // ne doit pas repeupler l'éditeur par-dessus.
    setPendingCreation(creation('file:///fresh.jpg'));
    expect(peekEditorDraft()).toBeNull();
    expect(peekPendingCreation()?.assets[0]?.uri).toBe('file:///fresh.jpg');
  });

  it('accepte un brouillon explicitement vidé', () => {
    setEditorDraft(draft('file:///a.jpg'));
    setEditorDraft(null);

    expect(peekEditorDraft()).toBeNull();
  });
});
