import { describe, expect, it } from 'vitest';

import {
  compactCount,
  extraMediaCount,
  hasPlayableVideo,
  isPlayableVideo,
  isVideoPost,
  primaryMedia,
} from './feed-media';
import type { FeedPost, PublicationMedia } from '@/lib/types';

function media(overrides: Partial<PublicationMedia> = {}): PublicationMedia {
  return {
    id: 'm1',
    assetId: 'a1',
    kind: 'image',
    mime: 'image/png',
    slideKind: 'media',
    textSlide: null,
    position: 0,
    width: 100,
    height: 100,
    durationMs: null,
    url: 'https://cdn/a.webp',
    posterUrl: null,
    altText: null,
    // Composition par défaut d'un média jamais modifié : ce que l'API renvoie.
    crop: null,
    rotation: 0,
    ...overrides,
  };
}

function post(overrides: Partial<FeedPost> = {}): FeedPost {
  return {
    id: 'p1',
    kind: 'post',
    format: 'text',
    caption: 'Salut',
    visibility: 'public',
    createdAt: '2026-11-16T10:00:00.000Z',
    author: {
      id: 'u1',
      username: 'auteur',
      displayName: 'Auteur',
      avatarUrl: null,
      verified: false,
    },
    media: [],
    counters: { likes: 0, comments: 0, reposts: 0, saves: 0, views: 0 },
    viewer: { reaction: null, followingAuthor: false },
    ...overrides,
  };
}

describe('primaryMedia', () => {
  it('renvoie le premier média avec URL', () => {
    const value = post({
      media: [media({ assetId: 'x', url: null }), media({ assetId: 'y' })],
    });
    expect(primaryMedia(value)?.assetId).toBe('y');
  });

  it('renvoie null pour un post texte', () => {
    expect(primaryMedia(post())).toBeNull();
  });
});

describe('isVideoPost', () => {
  it('détecte une vidéo principale', () => {
    expect(
      isVideoPost(post({ media: [media({ kind: 'video', width: 1080, height: 1920 })] })),
    ).toBe(true);
    expect(isVideoPost(post({ media: [media({ kind: 'image' })] }))).toBe(false);
    expect(isVideoPost(post())).toBe(false);
  });

  it('affiche en carte une vidéo seule carrée ou paysage, en Reel une verticale', () => {
    expect(isVideoPost(post({ media: [media({ kind: 'video', width: 1080, height: 1920 })] }))).toBe(
      true,
    );
    expect(isVideoPost(post({ media: [media({ kind: 'video', width: 1080, height: 1350 })] }))).toBe(
      true,
    );
    expect(isVideoPost(post({ media: [media({ kind: 'video', width: 1920, height: 1080 })] }))).toBe(
      false,
    );
    expect(isVideoPost(post({ media: [media({ kind: 'video', width: 1080, height: 1080 })] }))).toBe(
      false,
    );
    // Sans dimensions : plein écran, comme avant.
    expect(
      isVideoPost(post({ media: [media({ kind: 'video', width: null, height: null })] })),
    ).toBe(true);
  });

  it('affiche un carrousel mixte en carte, même s’il commence par une vidéo', () => {
    expect(
      isVideoPost(
        post({ media: [media({ kind: 'video' }), media({ assetId: 'b', kind: 'image' })] }),
      ),
    ).toBe(false);
    expect(
      isVideoPost(
        post({ media: [media({ kind: 'video' }), media({ assetId: 'b', kind: 'video' })] }),
      ),
    ).toBe(false);
  });
});

describe('isPlayableVideo', () => {
  it('accepte une vidéo unique, quelle que soit son orientation', () => {
    expect(
      isPlayableVideo(post({ media: [media({ kind: 'video', width: 1080, height: 1920 })] })),
    ).toBe(true);
    // Lettrage en plein écran : une vidéo paysage reste une vidéo de Reels.
    expect(
      isPlayableVideo(post({ media: [media({ kind: 'video', width: 1920, height: 1080 })] })),
    ).toBe(true);
    expect(
      isPlayableVideo(post({ media: [media({ kind: 'video', width: null, height: null })] })),
    ).toBe(true);
  });

  it('refuse un carrousel, une photo, un post texte, ou un média sans URL', () => {
    expect(
      isPlayableVideo(
        post({ media: [media({ kind: 'video' }), media({ assetId: 'b', kind: 'video' })] }),
      ),
    ).toBe(false);
    expect(isPlayableVideo(post({ media: [media({ kind: 'image' })] }))).toBe(false);
    expect(isPlayableVideo(post())).toBe(false);
    expect(
      isPlayableVideo(post({ media: [media({ kind: 'video', url: null })] })),
    ).toBe(false);
  });
});

describe('hasPlayableVideo', () => {
  it('détecte une vidéo seule ou une diapositive vidéo de carrousel', () => {
    expect(
      hasPlayableVideo(post({ media: [media({ kind: 'video', width: 1920, height: 1080 })] })),
    ).toBe(true);
    expect(
      hasPlayableVideo(
        post({ media: [media({ kind: 'image' }), media({ assetId: 'b', kind: 'video' })] }),
      ),
    ).toBe(true);
  });

  it('refuse une publication sans vidéo ou sans URL de vidéo', () => {
    expect(hasPlayableVideo(post({ media: [media({ kind: 'image' })] }))).toBe(false);
    expect(hasPlayableVideo(post())).toBe(false);
    expect(
      hasPlayableVideo(post({ media: [media({ kind: 'video', url: null })] })),
    ).toBe(false);
  });
});

describe('extraMediaCount', () => {
  it('compte les médias au-delà du premier', () => {
    expect(extraMediaCount(post())).toBe(0);
    expect(extraMediaCount(post({ media: [media(), media({ assetId: 'b' })] }))).toBe(1);
  });
});

describe('compactCount', () => {
  it('formate les compteurs', () => {
    expect(compactCount(0)).toBe('0');
    expect(compactCount(42)).toBe('42');
    expect(compactCount(1500)).toBe('1.5k');
    expect(compactCount(2000)).toBe('2k');
  });
});
