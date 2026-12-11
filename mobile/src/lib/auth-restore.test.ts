import { describe, expect, it } from 'vitest';

import { isTransientSessionError } from './auth-restore';

describe('isTransientSessionError', () => {
  it('préserve la session quand le réseau ou le serveur est indisponible', () => {
    expect(isTransientSessionError({ status: 0 })).toBe(true);
    expect(isTransientSessionError({ status: 408 })).toBe(true);
    expect(isTransientSessionError({ status: 429 })).toBe(true);
    expect(isTransientSessionError({ status: 500 })).toBe(true);
    expect(isTransientSessionError({ status: 503 })).toBe(true);
  });

  it('préserve la session pour une route absente ou un déploiement incompatible', () => {
    expect(isTransientSessionError({ status: 404 })).toBe(true);
    expect(isTransientSessionError({ status: 405 })).toBe(true);
    expect(isTransientSessionError({ status: 422 })).toBe(true);
  });

  it('préserve la session pour une exception locale sans statut HTTP', () => {
    expect(isTransientSessionError(new Error('network'))).toBe(true);
    expect(isTransientSessionError(new SyntaxError('invalid json'))).toBe(true);
    expect(isTransientSessionError(null)).toBe(true);
    expect(isTransientSessionError({ status: '401' })).toBe(true);
  });

  it('autorise la suppression seulement sur un refus explicite', () => {
    expect(isTransientSessionError({ status: 400 })).toBe(false);
    expect(isTransientSessionError({ status: 401 })).toBe(false);
    expect(isTransientSessionError({ status: 403 })).toBe(false);
  });
});
