import { describe, expect, it } from 'vitest';

import {
  TEXT_EFFECT_PRESETS,
  TEXT_EFFECT_VALUES,
  isKnownTextEffect,
  textEffectLabel,
  textEffectRecipe,
} from '@/features/social/create/edit-text-effect';
import { fr } from '@/i18n/fr';

/**
 * Catalogue des effets du texte. L'ordre est celui du panneau de la capture
 * Instagram, et le serveur borne exactement ces identifiants (migration
 * `0082`) : les deux listes doivent rester synchrones.
 */
describe('catalogue des effets', () => {
  it('suit l’ordre de la capture, de Hard Shadow à Stop Motion', () => {
    expect(TEXT_EFFECT_VALUES[0]).toBe('hard-shadow');
    expect(TEXT_EFFECT_VALUES[TEXT_EFFECT_VALUES.length - 1]).toBe('stop-motion');
    expect(TEXT_EFFECT_VALUES).toHaveLength(14);
  });

  it('reconnaît les presets connus et rejette le reste', () => {
    expect(isKnownTextEffect('neon')).toBe(true);
    expect(isKnownTextEffect('knockout')).toBe(true);
    expect(isKnownTextEffect('glow')).toBe(false);
    expect(isKnownTextEffect(null)).toBe(false);
    expect(isKnownTextEffect(undefined)).toBe(false);
  });

  it('donne une recette complète pour chaque preset', () => {
    for (const preset of TEXT_EFFECT_PRESETS) {
      const recipe = textEffectRecipe(preset.id);
      expect(recipe, preset.id).not.toBeNull();
      expect(recipe?.copies.length, preset.id).toBeGreaterThan(0);
      expect(preset.previewHex).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('marque le néon en cœur blanc et knockout en texte creux', () => {
    expect(textEffectRecipe('neon')?.coreWhite).toBe(true);
    expect(textEffectRecipe('knockout')?.mainTransparent).toBe(true);
    expect(textEffectRecipe('hard-shadow')?.mainTransparent).toBeUndefined();
  });

  it('rend null pour un effet inconnu ou absent', () => {
    expect(textEffectRecipe('arc-en-ciel')).toBeNull();
    expect(textEffectRecipe(null)).toBeNull();
    expect(textEffectRecipe(undefined)).toBeNull();
  });

  it('nomme chaque effet, et « aucun » pour l’absence', () => {
    expect(textEffectLabel('hard-shadow')).toBe('Hard Shadow');
    expect(textEffectLabel('3d-offset')).toBe('3D Offset');
    expect(textEffectLabel(null)).toBe(fr.social.editStyleNone);
    expect(textEffectLabel('inconnu')).toBe(fr.social.editStyleNone);
  });
});
