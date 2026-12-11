import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { DRIZZLE, type Database } from '../src/db/db.module.js';
import { mediaAssets, mediaJobs, publicationMedia } from '../src/db/schema.js';

/**
 * Auteurs créés par cette suite. Sert à retirer leurs jobs média avant de
 * rendre la base partagée aux suites suivantes (voir `purgeQueuedAudioJobs`).
 */
const createdUserIds: string[] = [];

/**
 * Retire les jobs `video_audio` mis en file par les publications de cette suite.
 *
 * Ses vidéos sont insérées directement en base : aucun objet n'existe dans le
 * stockage, donc l'extraction de piste ne peut jamais aboutir. Laissés en
 * attente, ces jobs occupent la tête de `media_jobs` — file partagée par toutes
 * les suites e2e — et `worker.runOnce(10)` les réclame avant les médias des
 * suites suivantes, qui restent alors `uploaded` (voir
 * `publication-media.e2e-spec`). Même précaution que `sounds.e2e-spec`.
 */
const purgeQueuedAudioJobs = async (db: Database): Promise<void> => {
  if (createdUserIds.length === 0) {
    return;
  }
  const assets = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(inArray(mediaAssets.ownerId, createdUserIds));
  if (assets.length === 0) {
    return;
  }
  await db.delete(mediaJobs).where(
    and(
      eq(mediaJobs.kind, 'video_audio'),
      inArray(
        mediaJobs.assetId,
        assets.map((asset) => asset.id),
      ),
    ),
  );
};

/**
 * Fenêtre de lecture et couverture personnalisée d'une vidéo (migration 0081).
 *
 * Vérifié sur vraie base : la fenêtre est bornée par une contrainte `CHECK`
 * (les deux bornes vont ensemble, `fin > début`), et la couverture exige un
 * asset image appartenant à l'auteur et déjà `ready`. Le fichier n'est jamais
 * retraité : seule la lecture est bornée.
 */
describe('Vidéo : fenêtre de lecture et couverture (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  const suffix = Date.now();
  let counter = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get<Database>(DRIZZLE);
    await migrate(db, { migrationsFolder: 'drizzle' });
  });

  afterAll(async () => {
    // Avant `close()` : la purge a besoin de la connexion à la base.
    await purgeQueuedAudioJobs(db);
    await app.close();
  });

  const register = async (firstName: string) => {
    counter += 1;
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        firstName,
        lastName: 'Trim',
        email: `${firstName.toLowerCase()}_trim_${suffix}_${counter}@e2e.dev`,
        password: 'password123',
        birthday: '1995-06-15',
        gender: 'FEMALE',
      })
      .expect(201);
    createdUserIds.push(response.body.user.id as string);
    return {
      id: response.body.user.id as string,
      token: response.body.accessToken as string,
    };
  };

  const asset = async (
    ownerId: string,
    kind: 'image' | 'video' = 'image',
    status: 'ready' | 'uploaded' = 'ready',
  ) => {
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: `social/${kind}/${ownerId}/${suffix}-${Math.random()
          .toString(36)
          .slice(2)}.${kind === 'video' ? 'mp4' : 'webp'}`,
        kind,
        mime: kind === 'video' ? 'video/mp4' : 'image/webp',
        sizeBytes: 1024,
        status,
        width: 1080,
        height: 1920,
        durationMs: kind === 'video' ? 30_000 : null,
      })
      .returning();
    return row;
  };

  const publish = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/publications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: `trim-${suffix}-${Math.random().toString(36).slice(2)}`,
        ...body,
      });

  const mediaRows = (publicationId: string) =>
    db
      .select()
      .from(publicationMedia)
      .where(eq(publicationMedia.publicationId, publicationId))
      .orderBy(asc(publicationMedia.position));

  it('accepte et persiste une fenêtre de lecture valide', async () => {
    const alice = await register('Fenetre');
    const video = await asset(alice.id, 'video');

    const created = await publish(alice.token, {
      caption: 'Vidéo découpée',
      assetIds: [video.id],
      mediaEdits: [{ trimStartMs: 500, trimEndMs: 1500 }],
    }).expect(201);

    const [row] = await mediaRows(created.body.id);
    expect(row.trimStartMs).toBe(500);
    expect(row.trimEndMs).toBe(1500);
    expect(row.coverAssetId).toBeNull();
  });

  it('ignore silencieusement une fenêtre incohérente', async () => {
    const alice = await register('Incoherente');
    const video = await asset(alice.id, 'video');

    const created = await publish(alice.token, {
      caption: 'Fenêtre inversée',
      assetIds: [video.id],
      mediaEdits: [{ trimStartMs: 1500, trimEndMs: 500 }],
    }).expect(201);

    const [row] = await mediaRows(created.body.id);
    expect(row.trimStartMs).toBeNull();
    expect(row.trimEndMs).toBeNull();
  });

  it('refuse la couverture d’un média qui appartient à un autre compte', async () => {
    const alice = await register('Proprietaire');
    const bob = await register('Voisin');
    const video = await asset(alice.id, 'video');
    const foreign = await asset(bob.id, 'image');

    await publish(alice.token, {
      caption: 'Couverture volée',
      assetIds: [video.id],
      mediaEdits: [{ coverAssetId: foreign.id }],
    }).expect(400);
  });

  it('refuse la couverture sur un carrousel', async () => {
    const alice = await register('Carrousel');
    const video = await asset(alice.id, 'video');
    const image = await asset(alice.id, 'image');
    const cover = await asset(alice.id, 'image');

    // Message dédié : un carrousel n'a jamais de couverture, même si son
    // premier média est une vidéo.
    const response = await publish(alice.token, {
      caption: 'Carrousel avec couverture',
      assetIds: [video.id, image.id],
      mediaEdits: [{ coverAssetId: cover.id }, {}],
    }).expect(400);
    expect(response.body.message).toContain('carrousel');
  });

  it('refuse une couverture qui n’est pas encore prête', async () => {
    const alice = await register('PasPrete');
    const video = await asset(alice.id, 'video');
    const cover = await asset(alice.id, 'image', 'uploaded');

    await publish(alice.token, {
      caption: 'Couverture en cours',
      assetIds: [video.id],
      mediaEdits: [{ coverAssetId: cover.id }],
    }).expect(400);
  });
});

describe('Vidéo : fenêtre et couverture à la mise à jour (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  const suffix = Date.now() + 1;
  let counter = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get<Database>(DRIZZLE);
    await migrate(db, { migrationsFolder: 'drizzle' });
  });

  afterAll(async () => {
    // Avant `close()` : la purge a besoin de la connexion à la base.
    await purgeQueuedAudioJobs(db);
    await app.close();
  });

  const register = async (firstName: string) => {
    counter += 1;
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        firstName,
        lastName: 'Retouche',
        email: `${firstName.toLowerCase()}_retouche_${suffix}_${counter}@e2e.dev`,
        password: 'password123',
        birthday: '1995-06-15',
        gender: 'FEMALE',
      })
      .expect(201);
    createdUserIds.push(response.body.user.id as string);
    return {
      id: response.body.user.id as string,
      token: response.body.accessToken as string,
    };
  };

  const asset = async (
    ownerId: string,
    kind: 'image' | 'video' = 'image',
    status: 'ready' | 'uploaded' = 'ready',
  ) => {
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: `social/${kind}/${ownerId}/${suffix}-${Math.random()
          .toString(36)
          .slice(2)}.${kind === 'video' ? 'mp4' : 'webp'}`,
        kind,
        mime: kind === 'video' ? 'video/mp4' : 'image/webp',
        sizeBytes: 1024,
        status,
        width: 1080,
        height: 1920,
        durationMs: kind === 'video' ? 30_000 : null,
      })
      .returning();
    return row;
  };

  const publish = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/publications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: `retouche-${suffix}-${Math.random().toString(36).slice(2)}`,
        ...body,
      });

  const update = (token: string, id: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .patch(`/publications/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const mediaRows = (publicationId: string) =>
    db
      .select()
      .from(publicationMedia)
      .where(eq(publicationMedia.publicationId, publicationId))
      .orderBy(asc(publicationMedia.position));

  it('garde fenêtre et couverture quand le protocole historique ne renvoie que l’ordre', async () => {
    const alice = await register('Ordre');
    const video = await asset(alice.id, 'video');
    const cover = await asset(alice.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Vidéo découpée',
      assetIds: [video.id],
      mediaEdits: [{ trimStartMs: 500, trimEndMs: 1500, coverAssetId: cover.id }],
    }).expect(201);

    await update(alice.token, created.body.id, {
      mediaAssetIds: [video.id],
    }).expect(200);

    const [row] = await mediaRows(created.body.id);
    expect(row.trimStartMs).toBe(500);
    expect(row.trimEndMs).toBe(1500);
    expect(row.coverAssetId).toBe(cover.id);
  });

  it('garde la couverture quand seul le libellé de poster change', async () => {
    const alice = await register('PosterSeul');
    const video = await asset(alice.id, 'video');
    const cover = await asset(alice.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Couverture posée',
      assetIds: [video.id],
      mediaEdits: [{ coverAssetId: cover.id }],
    }).expect(201);

    // Aucune retouche de ce média : la couverture ne doit pas disparaître
    // parce qu'un autre champ de la publication a été modifié.
    await update(alice.token, created.body.id, { posterKey: null }).expect(200);

    const [row] = await mediaRows(created.body.id);
    expect(row.coverAssetId).toBe(cover.id);
  });

  it('conserve la fenêtre quand un carrousel est réordonné', async () => {
    const alice = await register('Reordonne');
    const video = await asset(alice.id, 'video');
    const image = await asset(alice.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Carrousel ordonné',
      assetIds: [video.id, image.id],
      mediaEdits: [{ trimStartMs: 500, trimEndMs: 1500 }, {}],
    }).expect(201);

    await update(alice.token, created.body.id, {
      mediaAssetIds: [image.id, video.id],
    }).expect(200);

    const rows = await mediaRows(created.body.id);
    const moved = rows.find((row) => row.assetId === video.id);
    expect(moved?.position).toBe(1);
    expect(moved?.trimStartMs).toBe(500);
    expect(moved?.trimEndMs).toBe(1500);
  });

  it('pose une couverture en retouche sur place', async () => {
    const alice = await register('Pose');
    const video = await asset(alice.id, 'video');
    const cover = await asset(alice.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Sans couverture',
      assetIds: [video.id],
    }).expect(201);

    await update(alice.token, created.body.id, {
      mediaEdits: [{ coverAssetId: cover.id }],
    }).expect(200);

    const [row] = await mediaRows(created.body.id);
    expect(row.coverAssetId).toBe(cover.id);
  });

  it('refuse une couverture d’un autre compte en retouche', async () => {
    const alice = await register('RetoucheProprio');
    const bob = await register('RetoucheVoisin');
    const video = await asset(alice.id, 'video');
    const foreign = await asset(bob.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Sans couverture',
      assetIds: [video.id],
    }).expect(201);

    await update(alice.token, created.body.id, {
      mediaEdits: [{ coverAssetId: foreign.id }],
    }).expect(400);
  });

  it('refuse une couverture sur un carrousel en retouche', async () => {
    const alice = await register('RetoucheCarrousel');
    const video = await asset(alice.id, 'video');
    const image = await asset(alice.id, 'image');
    const cover = await asset(alice.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Carrousel',
      assetIds: [video.id, image.id],
    }).expect(201);

    const response = await update(alice.token, created.body.id, {
      mediaEdits: [{ coverAssetId: cover.id }, {}],
    }).expect(400);
    expect(response.body.message).toContain('carrousel');
  });

  it('met à jour la fenêtre par le protocole unifié et garde la couverture', async () => {
    const alice = await register('Unifie');
    const video = await asset(alice.id, 'video');
    const cover = await asset(alice.id, 'image');
    const created = await publish(alice.token, {
      caption: 'Vidéo',
      assetIds: [video.id],
      mediaEdits: [{ trimStartMs: 500, trimEndMs: 1500, coverAssetId: cover.id }],
    }).expect(201);

    await update(alice.token, created.body.id, {
      mediaSlides: [
        { slideKind: 'media', assetId: video.id, trimStartMs: 200, trimEndMs: 900 },
      ],
    }).expect(200);

    const [row] = await mediaRows(created.body.id);
    expect(row.trimStartMs).toBe(200);
    expect(row.trimEndMs).toBe(900);
    expect(row.coverAssetId).toBe(cover.id);
  });
});

describe('Vidéo : lecture de la couverture et de la fenêtre (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  const suffix = Date.now() + 2;
  let counter = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get<Database>(DRIZZLE);
    await migrate(db, { migrationsFolder: 'drizzle' });
  });

  afterAll(async () => {
    // Avant `close()` : la purge a besoin de la connexion à la base.
    await purgeQueuedAudioJobs(db);
    await app.close();
  });

  const register = async (firstName: string) => {
    counter += 1;
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        firstName,
        lastName: 'Lecture',
        email: `${firstName.toLowerCase()}_lecture_${suffix}_${counter}@e2e.dev`,
        password: 'password123',
        birthday: '1995-06-15',
        gender: 'FEMALE',
      })
      .expect(201);
    createdUserIds.push(response.body.user.id as string);
    return {
      id: response.body.user.id as string,
      token: response.body.accessToken as string,
    };
  };

  const variant = (label: string, key: string) => ({
    label,
    width: 720,
    height: 1280,
    url: `https://cdn.e2e.test/${key}`,
    sizeBytes: 2048,
    key,
  });

  /** Vidéo prête avec ses variantes : mp4, mp4-low et poster du worker. */
  const videoAsset = async (ownerId: string, tag: string) => {
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: `social/video/${ownerId}/${tag}.mp4`,
        kind: 'video',
        mime: 'video/mp4',
        sizeBytes: 4096,
        status: 'ready',
        width: 1080,
        height: 1920,
        durationMs: 30_000,
        variants: [
          variant('mp4', `social/video/${ownerId}/${tag}.mp4`),
          variant('mp4-low', `social/video/${ownerId}/${tag}-low.mp4`),
          variant('poster', `social/posters/${tag}.jpg`),
          variant('poster:2', `social/posters/${tag}-alt.jpg`),
        ],
      })
      .returning();
    return row;
  };

  const coverAsset = async (ownerId: string, tag: string) => {
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: `social/cover/${ownerId}/${tag}.webp`,
        kind: 'image',
        mime: 'image/webp',
        sizeBytes: 1024,
        status: 'ready',
        width: 1080,
        height: 1920,
        variants: [variant('medium', `social/cover/${ownerId}/${tag}.webp`)],
      })
      .returning();
    return row;
  };

  const publish = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/publications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: `lecture-${suffix}-${Math.random().toString(36).slice(2)}`,
        ...body,
      });

  const readMedia = async (token: string, id: string) => {
    const response = await request(app.getHttpServer())
      .get(`/publications/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return response.body.media[0];
  };

  it('expose la couverture personnalisée à la place du poster du worker', async () => {
    const alice = await register('CouverturePerso');
    const video = await videoAsset(alice.id, `custom-${suffix}`);
    const cover = await coverAsset(alice.id, `cover-${suffix}`);
    const created = await publish(alice.token, {
      caption: 'Couverture perso',
      assetIds: [video.id],
      mediaEdits: [{ coverAssetId: cover.id }],
    }).expect(201);

    const media = await readMedia(alice.token, created.body.id);
    expect(media.posterUrl).toContain(
      `social/cover/${alice.id}/cover-${suffix}.webp`,
    );
    expect(media.posterUrl).not.toContain('social/posters/');
    expect(media.coverAssetId).toBe(cover.id);
  });

  it('résout le libellé de poster choisi (posterKey) sans couverture perso', async () => {
    const alice = await register('PosterChoisi');
    const video = await videoAsset(alice.id, `poster-${suffix}`);
    const created = await publish(alice.token, {
      caption: 'Poster choisi',
      assetIds: [video.id],
      // Libellé distinct du poster automatique : sans lecture de `posterKey`,
      // la couverture retomberait sur `social/posters/<tag>.jpg`.
      posterKey: 'poster:2',
    }).expect(201);

    const media = await readMedia(alice.token, created.body.id);
    expect(media.posterUrl).toContain(`social/posters/poster-${suffix}-alt.jpg`);
    expect(media.coverAssetId).toBeNull();
  });

  it('retombe sur le poster automatique sans couverture ni libellé', async () => {
    const alice = await register('PosterAuto');
    const video = await videoAsset(alice.id, `auto-${suffix}`);
    const created = await publish(alice.token, {
      caption: 'Poster automatique',
      assetIds: [video.id],
    }).expect(201);

    const media = await readMedia(alice.token, created.body.id);
    expect(media.posterUrl).toContain(`social/posters/auto-${suffix}.jpg`);
  });

  it('expose la fenêtre de lecture et la couverture en lecture', async () => {
    const alice = await register('LectureChamps');
    const video = await videoAsset(alice.id, `champs-${suffix}`);
    const cover = await coverAsset(alice.id, `champs-cover-${suffix}`);
    const created = await publish(alice.token, {
      caption: 'Champs exposés',
      assetIds: [video.id],
      mediaEdits: [
        { trimStartMs: 250, trimEndMs: 1750, coverAssetId: cover.id },
      ],
    }).expect(201);

    const media = await readMedia(alice.token, created.body.id);
    expect(media.trimStartMs).toBe(250);
    expect(media.trimEndMs).toBe(1750);
    expect(media.coverAssetId).toBe(cover.id);
  });
});
