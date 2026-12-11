import { describe, expect, it } from 'vitest';

import { assertE2eDatabaseUrl, E2E_DATABASE_SUFFIX } from './e2e-database.js';

/**
 * Garde-fou de `resetE2eDatabase` : la fonction pure qui décide si une URL
 * peut être réinitialisée. Aucun test ne doit atteindre PostgreSQL — le refus
 * doit arriver avant toute connexion.
 */
describe('assertE2eDatabaseUrl', () => {
  it('accepte une base de test dédiée', () => {
    expect(
      assertE2eDatabaseUrl(
        'postgresql://mbolochat:mbolochat@localhost:5432/mbolochat_test',
      ),
    ).toBe('mbolochat_test');
    expect(
      assertE2eDatabaseUrl(
        'postgresql://user:pass@db.internal:5432/projet_feature_test',
      ),
    ).toBe('projet_feature_test');
  });

  it('refuse la base de développement', () => {
    expect(() =>
      assertE2eDatabaseUrl(
        'postgresql://mbolochat:mbolochat@localhost:5432/mbolochat',
      ),
    ).toThrow(/_test/);
  });

  it('refuse la base postgres et tout nom sans le suffixe', () => {
    for (const name of ['postgres', 'template1', 'mbolochat_prod', 'test']) {
      expect(() =>
        assertE2eDatabaseUrl(`postgresql://u:p@localhost:5432/${name}`),
      ).toThrow();
    }
  });

  it('refuse une URL sans nom de base', () => {
    expect(() =>
      assertE2eDatabaseUrl('postgresql://mbolochat:mbolochat@localhost:5432'),
    ).toThrow(/sans nom de base/);
    expect(() =>
      assertE2eDatabaseUrl('postgresql://mbolochat:mbolochat@localhost:5432/'),
    ).toThrow(/sans nom de base/);
  });

  it('refuse une URL invalide', () => {
    for (const raw of ['', 'pas-une-url', 'mbolochat_test', '://']) {
      expect(() => assertE2eDatabaseUrl(raw)).toThrow(/invalide/);
    }
  });

  it('ne révèle pas les identifiants contenus dans une URL invalide', () => {
    const secret = 'mot-de-passe-super-secret';
    let thrown: unknown;

    try {
      assertE2eDatabaseUrl(`postgresql://mbolochat:${secret}@[`);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe(
      'URL de base invalide pour les tests e2e.',
    );
    expect((thrown as Error).message).not.toContain(secret);
  });

  it('refuse un suffixe trompeur', () => {
    expect(() =>
      assertE2eDatabaseUrl(
        'postgresql://u:p@localhost:5432/mbolochat_test_backup',
      ),
    ).toThrow();
    expect(() =>
      assertE2eDatabaseUrl('postgresql://u:p@localhost:5432/latest'),
    ).toThrow();
    expect(E2E_DATABASE_SUFFIX).toBe('_test');
  });
});
