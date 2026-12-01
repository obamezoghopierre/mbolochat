import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { ConversationsService } from '../src/conversations/conversations.service.js';
import { DRIZZLE, type Database } from '../src/db/db.module.js';
import { users } from '../src/db/schema.js';

/**
 * « Qui peut me trouver par mon pseudo » — les deux moteurs de recherche
 * doivent répondre la même chose.
 *
 * `/users/search` (liste de contacts, composer) filtrait déjà par
 * `discoverability` ; `/search` (barre de recherche de Découvrir, moteur
 * trigramme) ne le faisait pas. Une même requête donnait donc un résultat
 * différent selon l'écran.
 */
describe('Visibilité dans la recherche (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  const suffix = Date.now();
  let counter = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get<Database>(DRIZZLE);
    await migrate(db, { migrationsFolder: 'drizzle' });
  });

  afterAll(async () => {
    await app.close();
  });

  const register = async (firstName: string) => {
    counter += 1;
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        firstName,
        lastName: `Recherche${suffix}`,
        email: `${firstName.toLowerCase()}_discover_${suffix}_${counter}@e2e.dev`,
        password: 'password123',
        birthday: '1995-06-15',
        gender: 'FEMALE',
      })
      .expect(201);
    return { ...response.body.user, token: response.body.accessToken as string };
  };

  const setDiscoverability = (token: string, value: 'everyone' | 'contacts' | 'nobody') =>
    request(app.getHttpServer())
      .patch('/users/me/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ privacy: { discoverability: value } })
      .expect(200);

  /** Identifiants trouvés par chacune des deux recherches. */
  const found = async (viewerToken: string, query: string) => {
    const legacy = await request(app.getHttpServer())
      .get(`/users/search?q=${encodeURIComponent(query)}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);
    const engine = await request(app.getHttpServer())
      .get(`/search?q=${encodeURIComponent(query)}&type=users`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);
    return {
      legacy: (legacy.body as { id: string }[]).map((user) => user.id),
      engine: (engine.body.users.items as { id: string }[]).map((user) => user.id),
    };
  };

  it('trouve un compte ouvert dans les deux moteurs', async () => {
    const viewer = await register('Vue');
    const target = await register('Ouverte');
    const hits = await found(viewer.token, target.username);
    expect(hits.legacy).toContain(target.id);
    expect(hits.engine).toContain(target.id);
  });

  it('cache un compte réglé sur « personne » des deux moteurs', async () => {
    const viewer = await register('Vue');
    const target = await register('Cachee');
    await setDiscoverability(target.token, 'nobody');

    const hits = await found(viewer.token, target.username);
    expect(hits.legacy).not.toContain(target.id);
    expect(hits.engine).not.toContain(target.id);

    // Le profil reste accessible par son lien direct : on le cache de la
    // recherche, on ne le supprime pas.
    await request(app.getHttpServer())
      .get(`/users/${target.id}`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .expect(200);
  });

  it('réserve « mes contacts » aux comptes qui ont une conversation commune', async () => {
    const viewer = await register('Vue');
    const target = await register('Contact');
    await setDiscoverability(target.token, 'contacts');

    const before = await found(viewer.token, target.username);
    expect(before.legacy).not.toContain(target.id);
    expect(before.engine).not.toContain(target.id);

    // Une conversation partagée fait d'eux des contacts, comme le définit
    // `relationsFor` côté profil.
    const conversations = app.get(ConversationsService);
    const [viewerRow] = await db.select().from(users).where(eq(users.id, viewer.id)).limit(1);
    await conversations.create(viewer.id, [target.id], 'DIRECT', viewerRow?.username ?? 'Vue');

    const after = await found(viewer.token, target.username);
    expect(after.legacy).toContain(target.id);
    expect(after.engine).toContain(target.id);
  });
});
