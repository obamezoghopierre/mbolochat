import { describe, expect, it } from 'vitest';

import {
  TEXT_ANIMATION_PRESETS,
  TEXT_ANIMATION_VALUES,
  isKnownTextAnimation,
  textAnimationLabel,
} from '@/features/social/create/edit-text-animation';
import { fr } from '@/i18n/fr';

/**
 * Catalogue des animations du texte. L'ordre est celui du panneau de la
 * capture Instagram, et le serveur borne exactement ces identifiants
 * (migration `0082`) : les deux listes doivent rester synchrone.
 */
describe('catalogue des animations', () => {
  it('suit l’ordre de la capture, de Typewriter à Slide Up', () => {
    expect(TEXT_ANIMATION_VALUES[0]).toBe('typewriter');
    expect(TEXT_ANIMATION_VALUES[TEXT_ANIMATION_VALUES.length - 1]).toBe('slide-up');
    expect(TEXT_ANIMATION_VALUES).toHaveLength(20);
  });

  it('reconnaît les presets connus et rejette le reste', () => {
    expect(isKnownTextAnimation('pop')).toBe(true);
    expect(isKnownTextAnimation('karaoke-screen')).toBe(true);
    expect(isKnownTextAnimation('explosion')).toBe(false);
    expect(isKnownTextAnimation(null)).toBe(false);
    expect(isKnownTextAnimation(undefined)).toBe(false);
  });

  it('nomme chaque preset, et « aucun » pour l’absence', () => {
    expect(textAnimationLabel('typewriter')).toBe('Typewriter');
    expect(textAnimationLabel('step-by-step')).toBe('Step by Step');
    expect(textAnimationLabel(null)).toBe(fr.social.editStyleNone);
    expect(textAnimationLabel('inconnu')).toBe(fr.social.editStyleNone);
  });

  it('garde des identifiants uniques', () => {
    const ids = TEXT_ANIMATION_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
