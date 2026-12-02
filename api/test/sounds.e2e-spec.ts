import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { and, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { DRIZZLE, type Database } from '../src/db/db.module.js';
import { mediaAssets, mediaJobs, publications, sounds } from '../src/db/schema.js';

/**
 * Bibliothèque musicale sur vraie base : page d'une piste et grille des
 * vidéos qui l'utilisent (tri, vignette, compteur de J'aime masqué).
 */
describe('Bibliothèque musicale (e2e)', () => {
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
        lastName: 'Son',
        email: `${firstName.toLowerCase()}_sound_${suffix}_${counter}@e2e.dev`,
        password: 'password123',
        birthday: '1995-06-15',
        gender: 'FEMALE',
      })
      .expect(201);
    return {
      ...response.body.user,
      token: response.body.accessToken as string,
    };
  };

  /**
   * Asset vidéo déjà traité, avec un poster : ce que renvoie le worker. Chaque
   * variante porte son `url` publique et sa `key` de stockage.
   */
  const videoAsset = async (ownerId: string, label: string) => {
    const key = `social/video/${ownerId}/${label}-${suffix}-${Math.random().toString(36).slice(2)}.mp4`;
    const posterKey = `${key}.jpg`;
    const base = process.env.SOCIAL_S3_PUBLIC_BASE_URL ?? '';
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: key,
        kind: 'video',
        mime: 'video/mp4',
        sizeBytes: 1024,
        width: 720,
        height: 1280,
        durationMs: 15_000,
        status: 'ready',
        variants: [
          { label: 'mp4', width: 720, height: 1280, url: `${base}/${key}`, key, sizeBytes: 1024 },
          { label: 'poster', width: 720, height: 1280, url: `${base}/${posterKey}`, key: posterKey, sizeBytes: 20 },
        ],
      })
      .returning();
    return row;
  };

  /**
   * Publie une vidéo qui crée son « Son original », puis le relit en base.
   *
   * La publication met un job `video_audio` en file, pour que le worker en
   * extraye la piste. Ce test n'a pas besoin de ce traitement (l'asset est
   * déjà `ready`) : le job est retiré aussitôt, sinon il reste en attente et
   * ralentit le worker pour les autres tests, qui attendent leurs médias.
   */
  const publishVideo = async (actor: { id: string; token: string }, label: string) => {
    const asset = await videoAsset(actor.id, label);
    const created = await request(app.getHttpServer())
      .post('/publications')
      .set('Authorization', `Bearer ${actor.token}`)
      .send({
        caption: `Vidéo ${label}`,
        clientId: `sound-${suffix}-${Math.random().toString(36).slice(2)}`,
        assetIds: [asset.id],
      })
      .expect(201);
    await db
      .delete(mediaJobs)
      .where(and(eq(mediaJobs.assetId, asset.id), eq(mediaJobs.kind, 'video_audio')));
    const [sound] = await db
      .select()
      .from(sounds)
      .where(eq(sounds.assetId, asset.id));
    return { publicationId: created.body.id as string, sound };
  };

  const uses = (actor: { token: string }, soundId: string, query = '') =>
    request(app.getHttpServer())
      .get(`/sounds/${soundId}/publications${query}`)
      .set('Authorization', `Bearer ${actor.token}`);

  it('renvoie chaque vidéo avec sa vignette et la trie par J\'aime visibles', async () => {
    const alice = await register('Alice');
    const bob = await register('Bob');
    // Alice crée le son ; Bob et Alice le reprennent chacun sur une vidéo.
    const first = await publishVideo(alice, 'origin');
    expect(first.sound).toBeDefined();
    const soundId = first.sound.id;

    const second = await publishVideo(alice, 'reuse-a');
    const third = await publishVideo(bob, 'reuse-b');
    for (const id of [second.publicationId, third.publicationId]) {
      await db.update(publications).set({ soundId }).where(eq(publications.id, id));
    }

    const page = await uses(alice, soundId).expect(200);
    expect(page.body.items).toHaveLength(3);
    for (const item of page.body.items) {
      // Vignette = le poster de la vidéo, jamais une clé de stockage brute.
      expect(item.thumbnailUrl).toContain('.mp4.jpg');
      expect(item.thumbnailUrl).not.toMatch(/^social\//);
    }

    // « Tendances » est le tri par défaut : la vidéo la plus aimée vient en tête.
    await request(app.getHttpServer())
      .post(`/publications/${third.publicationId}/like`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ kind: 'like' })
      .expect(201);
    const trending = (await uses(alice, soundId, '?sort=trending').expect(200)).body.items;
    expect(trending[0].id).toBe(third.publicationId);

    const recent = (await uses(alice, soundId, '?sort=recent').expect(200)).body.items;
    expect(recent.map((item: { id: string }) => item.id)).toEqual([
      third.publicationId,
      second.publicationId,
      first.publicationId,
    ]);
  });

  it('classe une vidéo au compteur masqué comme sans aucun J\'aime', async () => {
    const alice = await register('Camille');
    const viewer = await register('Dimitri');
    const hidden = await publishVideo(alice, 'hidden');
    const shown = await publishVideo(alice, 'shown');
    await db
      .update(publications)
      .set({ soundId: hidden.sound.id, hideLikeCount: true })
      .where(eq(publications.id, hidden.publicationId));
    await db.update(publications).set({ soundId: hidden.sound.id }).where(eq(publications.id, shown.publicationId));

    // Un J'aime sur chacune : seul le réglage « masqué » les distingue.
    for (const id of [hidden.publicationId, shown.publicationId]) {
      await request(app.getHttpServer())
        .post(`/publications/${id}/like`)
        .set('Authorization', `Bearer ${viewer.token}`)
        .send({ kind: 'like' })
        .expect(201);
    }

    const items = (await uses(viewer, hidden.sound.id, '?sort=trending').expect(200)).body.items;
    // La vidéo au compteur affiché passe devant : l'ordre ne trahit pas le
    // nombre masqué de l'autre.
    expect(items[0].id).toBe(shown.publicationId);
  });

  it('renvoie le créateur de la piste sur sa page, pour le lien vers son profil', async () => {
    const alice = await register('Fatou');
    const viewer = await register('Gérard');
    const { sound } = await publishVideo(alice, 'creator');

    const page = await request(app.getHttpServer())
      .get(`/sounds/${sound.id}`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .expect(200);
    expect(page.body.creator).toEqual({
      username: alice.username,
      displayName: alice.displayName,
    });
  });

  it('refuse un tri inconnu en retombant sur « Tendances »', async () => {
    const alice = await register('Eve');
    const { sound } = await publishVideo(alice, 'sort-unknown');
    const items = (await uses(alice, sound.id, '?sort=not-a-sort').expect(200)).body.items;
    expect(items).toHaveLength(1);
  });
});
