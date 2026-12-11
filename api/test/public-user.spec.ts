import { describe, expect, it } from 'vitest';

import type { User } from '../src/db/schema.js';
import { toPublicUser, toPublicUserView } from '../src/users/users.service.js';

function user(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    email: 'mbolo@example.com',
    username: 'mbolo',
    displayName: 'Mbolo',
    bio: null,
    notificationsEnabled: true,
    notificationSound: true,
    notificationPreview: true,
    passwordHash: 'hash',
    avatarUrl: null,
    coverUrl: null,
    birthday: null,
    gender: 'FEMALE',
    genderCustom: null,
    pronouns: null,
    work: null,
    education: null,
    relationship: null,
    website: null,
    lastSeenAt: null,
    lastSeenVisibility: 'contacts',
    onlineVisibility: 'same_as_last_seen',
    city: null,
    country: null,
    cityUpdatedAt: null,
    cityVisible: true,
    profileVisibility: 'everyone',
    writePermission: 'everyone',
    groupAddPermission: 'contacts',
    callPermission: 'everyone',
    discoverability: 'everyone',
    readReceipts: true,
    typingIndicator: true,
    notifyMessages: true,
    notifyGroups: true,
    notifyMentions: true,
    notifyCalls: true,
    notifyReactions: true,
    quietHoursEnabled: false,
    quietStartMinute: 1320,
    quietEndMinute: 420,
    quietUtcOffsetMinutes: 0,
    deletedAt: null,
    anonymizedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    role: 'user',
    verified: false,
    privateAccount: false,
    followerCount: 0,
    followingCount: 0,
    publicationCount: 0,
    reelCount: 0,
    likeReceivedCount: 0,
    usernameUpdatedAt: null,
    ...overrides,
  };
}

describe('toPublicUser', () => {
  it('expose le genre déclaré pour choisir l’avatar par défaut', () => {
    expect(toPublicUser(user()).gender).toBe('FEMALE');
    expect(toPublicUser(user({ gender: 'MALE' })).gender).toBe('MALE');
    expect(toPublicUser(user({ gender: 'CUSTOM' })).gender).toBe('CUSTOM');
  });

  it('préserve un genre absent sans en inventer un', () => {
    expect(toPublicUser(user({ gender: null })).gender).toBeNull();
  });

  it('expose le libellé libre du genre personnalisé', () => {
    const custom = toPublicUser(user({ gender: 'CUSTOM', genderCustom: 'Non-binaire' }));
    expect(custom.gender).toBe('CUSTOM');
    expect(custom.genderCustom).toBe('Non-binaire');
  });

  it('ne renvoie pas de libellé libre pour les autres genres', () => {
    expect(toPublicUser(user({ gender: 'FEMALE', genderCustom: null })).genderCustom).toBeNull();
    expect(toPublicUser(user({ gender: 'MALE' })).genderCustom).toBeNull();
  });

  it('applique la visibilité du profil à la couverture et à la fiche « À propos »', () => {
    const privateProfile = user({
      profileVisibility: 'contacts',
      coverUrl: '/uploads/user-1-cover.png',
      pronouns: 'iel',
      work: 'MboloChat',
      education: 'Université',
      relationship: 'En couple',
      website: 'mbolochat.cd',
    });
    const hidden = toPublicUserView(privateProfile, { isContact: false, blocked: false });
    expect(hidden.coverUrl).toBeNull();
    expect(hidden.pronouns).toBeNull();
    expect(hidden.work).toBeNull();
    expect(hidden.education).toBeNull();
    expect(hidden.relationship).toBeNull();
    expect(hidden.website).toBeNull();

    const visible = toPublicUserView(privateProfile, { isContact: true, blocked: false });
    expect(visible.coverUrl).toBe('/uploads/user-1-cover.png');
    expect(visible.pronouns).toBe('iel');
    expect(visible.work).toBe('MboloChat');
    expect(visible.education).toBe('Université');
    expect(visible.relationship).toBe('En couple');
    expect(visible.website).toBe('mbolochat.cd');
  });
});
