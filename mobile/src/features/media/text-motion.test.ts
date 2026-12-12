import { describe, expect, it } from 'vitest';

import { TEXT_ANIMATION_VALUES } from '@/features/social/create/edit-text-animation';

import {
  countWords,
  isAmbientTextAnimation,
  karaokeHighlight,
  stepWordOpacity,
  textAnimationElapsedAt,
  textMotionPeriodMs,
  textMotionSpanMs,
  textPoseAt,
  typewriterFrame,
} from './text-motion';

describe('textPoseAt', () => {
  it('fondu : invisible au départ', () => {
    expect(textPoseAt('fade', 0, 40).opacity).toBe(0);
  });

  it('pop : part de 0,25 et finit à 1', () => {
    expect(textPoseAt('pop', 0, 40).scale).toBeCloseTo(0.25, 5);
  });

  it.each(TEXT_ANIMATION_VALUES)('%s finit au repos', (id) => {
    const period = textMotionPeriodMs(id, 'Bonjour à tous', false) ?? -1;
    const pose = textPoseAt(id, period, 40);
    expect(pose.opacity).toBeCloseTo(1, 2);
    expect(pose.translateX).toBeCloseTo(0, 2);
    expect(pose.translateY).toBeCloseTo(0, 2);
    expect(pose.scale).toBeCloseTo(1, 2);
    expect(pose.scaleY).toBeCloseTo(1, 2);
  });
});

describe('typewriterFrame', () => {
  it('commence par le curseur seul', () => {
    expect(typewriterFrame('abc', 0, false)).toBe('|');
  });

  it('révèle un caractère toutes les 55 ms', () => {
    expect(typewriterFrame('abc', 55, false)).toBe('a|');
  });

  it('affiche le texte complet, sans curseur, une fois fini', () => {
    expect(typewriterFrame('abc', 10000, false)).toBe('abc');
  });

  it('en boucle, recommence après la pause', () => {
    expect(typewriterFrame('abc', 865, true)).toBe('|');
    expect(typewriterFrame('abc', 200, true)).toBe('abc');
  });
});

describe('textMotionPeriodMs', () => {
  it('les ambiances tournent toujours', () => {
    expect(textMotionPeriodMs('float', 'a', false)).toBe(2600);
    expect(textMotionPeriodMs('flicker', 'a', false)).toBe(800);
    expect(textMotionPeriodMs('karaoke-screen', 'un deux', false)).toBe(760);
  });

  it('sans preset, pas d horloge', () => {
    expect(textMotionPeriodMs(null, 'a', true)).toBeNull();
  });

  it('pas à pas : une pause après le dernier mot en boucle', () => {
    expect(textMotionPeriodMs('step-by-step', 'un deux trois', false)).toBe(2 * 160 + 60);
    expect(textMotionPeriodMs('step-by-step', 'un deux trois', true)).toBe(2 * 160 + 60 + 550);
  });

  it('typewriter : un caractère toutes les 55 ms, pause en boucle', () => {
    expect(textMotionPeriodMs('typewriter', 'abc', false)).toBe(165);
    expect(textMotionPeriodMs('typewriter', 'abc', true)).toBe(865);
  });
});

describe('horloge pilotée par la vidéo', () => {
  it('expose la durée naturelle d une passe', () => {
    expect(textMotionSpanMs('fade', 'a')).toBe(500);
    expect(textMotionSpanMs(null, 'a')).toBeNull();
  });

  it('étire le preset sur la durée choisie', () => {
    expect(textAnimationElapsedAt(250, 1000, 500, false, 0)).toBe(500);
  });

  it('termine au repos après la durée', () => {
    expect(textAnimationElapsedAt(900, 1000, 500, false, 0)).toBe(1000);
  });

  it('respecte la pause entre deux passes en boucle', () => {
    expect(textAnimationElapsedAt(200, 1000, 400, true, 100)).toBe(500);
    expect(textAnimationElapsedAt(450, 1000, 400, true, 100)).toBe(1000);
    expect(textAnimationElapsedAt(500, 1000, 400, true, 100)).toBe(0);
  });

  it('ne remonte jamais avant le début de la fenêtre', () => {
    expect(textAnimationElapsedAt(-500, 1000, 500, false, 0)).toBe(0);
  });
});

describe('mots et karaoke', () => {
  it('pas à pas net : le mot s affiche d un coup à son instant', () => {
    expect(stepWordOpacity('step-by-step', 1, 159)).toBe(0);
    expect(stepWordOpacity('step-by-step', 1, 160)).toBe(1);
  });

  it('pas à pas doux : fondu complet après 280 ms', () => {
    expect(stepWordOpacity('step-fade', 0, 0)).toBe(0);
    expect(stepWordOpacity('step-fade', 0, 280)).toBe(1);
  });

  it('karaoke : le mot mis en avant tourne en boucle', () => {
    expect(karaokeHighlight(0, 0, 3)).toBe(true);
    expect(karaokeHighlight(380, 1, 3)).toBe(true);
    expect(karaokeHighlight(1140, 0, 3)).toBe(true);
    expect(karaokeHighlight(0, 0, 0)).toBe(false);
  });

  it('compte les mots sans les espaces parasites', () => {
    expect(countWords(' un  deux ')).toBe(2);
    expect(countWords('')).toBe(0);
  });

  it('reconnaît les ambiances', () => {
    expect(isAmbientTextAnimation('float')).toBe(true);
    expect(isAmbientTextAnimation('fade')).toBe(false);
    expect(isAmbientTextAnimation(null)).toBe(false);
  });
});
