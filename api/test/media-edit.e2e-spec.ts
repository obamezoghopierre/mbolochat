import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { asc, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { DRIZZLE, type Database } from '../src/db/db.module.js';
import { mediaAssets, publicationMedia } from '../src/db/schema.js';

/**
 * Composition d'un média à la publication (lot 0 de l'éditeur « Créer ») :
 * cadrage, rotation, texte alternatif, couverture et borne de durée.
 *
 * Ces règles sont vérifiées sur vraie base parce que ce sont les contraintes
 * `CHECK` de la migration 0070 qui ferment le dernier trou : le service doit
 * refuser en 400 ce que la base refuserait en 500.
 */
describe('Composition des médias (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  const suffix = Date.now();
  let counter = 0;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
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
        lastName: 'Edite',
        email: `${firstName.toLowerCase()}_edit_${suffix}_${counter}@e2e.dev`,
        password: 'password123',
        birthday: '1995-06-15',
        gender: 'FEMALE',
      })
      .expect(201);
    return {
      id: response.body.user.id as string,
      token: response.body.accessToken as string,
    };
  };

  /** Média déjà `ready` : la publication n'exige que des assets prêts. */
  const asset = async (
    ownerId: string,
    overrides: Partial<{
      kind: 'image' | 'video';
      durationMs: number | null;
      width: number;
      height: number;
    }> = {},
  ) => {
    const kind = overrides.kind ?? 'image';
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: `social/${kind}/${ownerId}/${suffix}-${Math.random()
          .toString(36)
          .slice(2)}.${kind === 'image' ? 'webp' : 'mp4'}`,
        kind,
        mime: kind === 'image' ? 'image/webp' : 'video/mp4',
        sizeBytes: 1024,
        status: 'ready',
        width: overrides.width ?? 1080,
        height: overrides.height ?? 1350,
        durationMs: overrides.durationMs ?? null,
      })
      .returning();
    return row;
  };

  const publish = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/publications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: `edit-${suffix}-${Math.random().toString(36).slice(2)}`,
        ...body,
      });

  const mediaRows = (publicationId: string) =>
    db
      .select()
      .from(publicationMedia)
      .where(eq(publicationMedia.publicationId, publicationId))
      .orderBy(asc(publicationMedia.position));

  it('persiste le cadrage et le texte alternatif, et les rend au fil', async () => {
    const alice = await register('Cadre');
    const image = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'Cadrage choisi',
      assetIds: [image.id],
      mediaEdits: [
        {
          crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.6 },
          rotation: 90,
          altText: 'Un chat roux sur un canapé bleu',
        },
      ],
    }).expect(201);

    const rows = await mediaRows(created.body.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].crop).toEqual({ x: 0.1, y: 0.2, w: 0.5, h: 0.6 });
    expect(rows[0].rotation).toBe(90);
    expect(rows[0].altText).toBe('Un chat roux sur un canapé bleu');

    // Ce que le client rejoue : le fil reçoit le cadrage et le texte alternatif.
    const media = created.body.media[0];
    expect(media.crop).toEqual({ x: 0.1, y: 0.2, w: 0.5, h: 0.6 });
    expect(media.rotation).toBe(90);
    expect(media.altText).toBe('Un chat roux sur un canapé bleu');
  });

  it('laisse un média sans entrée en rendu brut', async () => {
    const alice = await register('Brut');
    const image = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'Sans composition',
      assetIds: [image.id],
    }).expect(201);

    const [row] = await mediaRows(created.body.id);
    expect(row.crop).toBeNull();
    expect(row.rotation).toBe(0);
    expect(row.altText).toBeNull();
  });

  it('refuse un cadrage qui dépasse le média', async () => {
    const alice = await register('Debord');
    const image = await asset(alice.id);

    await publish(alice.token, {
      caption: 'Débordant',
      assetIds: [image.id],
      mediaEdits: [{ crop: { x: 0.5, y: 0, w: 0.8, h: 1 } }],
    }).expect(400);
  });

  it('refuse une composition plus longue que les médias', async () => {
    const alice = await register('Trop');
    const image = await asset(alice.id);

    await publish(alice.token, {
      caption: 'Décalé',
      assetIds: [image.id],
      mediaEdits: [{}, {}],
    }).expect(400);
  });

  it('refuse une rotation qui n’est pas un quart de tour', async () => {
    const alice = await register('Quart');
    const image = await asset(alice.id);

    await publish(alice.token, {
      caption: 'Rotation',
      assetIds: [image.id],
      mediaEdits: [{ rotation: 45 }],
    }).expect(400);
  });

  it('accepte une couverture de vidéo seule et la refuse sur un carrousel', async () => {
    const alice = await register('Couverture');
    const video = await asset(alice.id, { kind: 'video', durationMs: 20_000 });

    const created = await publish(alice.token, {
      caption: 'Vidéo avec couverture',
      assetIds: [video.id],
      posterKey: 'poster:3',
    }).expect(201);
    const [row] = await mediaRows(created.body.id);
    expect(row.posterKey).toBe('poster:3');

    // Un carrousel n'a pas de couverture : le serveur refuse plutôt que de
    // stocker une valeur qui ne serait jamais affichée.
    const second = await asset(alice.id, { kind: 'video', durationMs: 10_000 });
    await publish(alice.token, {
      caption: 'Carrousel',
      assetIds: [video.id, second.id],
      posterKey: 'poster:1',
    }).expect(400);
  });

  it('refuse un libellé de couverture inconnu', async () => {
    const alice = await register('Inconnu');
    const video = await asset(alice.id, { kind: 'video', durationMs: 10_000 });

    await publish(alice.token, {
      caption: 'Couverture libre',
      assetIds: [video.id],
      posterKey: '../../etc/passwd',
    }).expect(400);
  });

  it('refuse une vidéo plus longue que la borne', async () => {
    const alice = await register('Longue');
    const video = await asset(alice.id, {
      kind: 'video',
      durationMs: 10 * 60 * 1000,
    });

    await publish(alice.token, {
      caption: 'Trop longue',
      assetIds: [video.id],
    }).expect(400);
  });

  it('recompose un média sans changer l’ordre du carrousel', async () => {
    const alice = await register('Retouche');
    const first = await asset(alice.id);
    const second = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'Carrousel',
      assetIds: [first.id, second.id],
    }).expect(201);

    await request(app.getHttpServer())
      .patch(`/publications/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        mediaEdits: [
          { crop: { x: 0, y: 0, w: 0.5, h: 0.5 }, altText: 'Premier' },
        ],
      })
      .expect(200);

    const rows = await mediaRows(created.body.id);
    // L'ordre est intact, seul le premier média a bougé.
    expect(rows.map((row) => row.assetId)).toEqual([first.id, second.id]);
    expect(rows[0].crop).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
    expect(rows[0].altText).toBe('Premier');
    expect(rows[1].crop).toBeNull();
    expect(rows[1].altText).toBeNull();
  });

  it('conserve le cadrage quand l’ordre du carrousel change', async () => {
    const alice = await register('Ordre');
    const first = await asset(alice.id);
    const second = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'À réordonner',
      assetIds: [first.id, second.id],
      mediaEdits: [{ crop: { x: 0, y: 0, w: 0.5, h: 0.5 } }, {}],
    }).expect(201);

    await request(app.getHttpServer())
      .patch(`/publications/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ mediaAssetIds: [second.id, first.id] })
      .expect(200);

    const rows = await mediaRows(created.body.id);
    expect(rows.map((row) => row.assetId)).toEqual([second.id, first.id]);
    // Le cadrage suit son média, il ne saute pas de position.
    expect(rows[1].crop).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
  });

  it('sert les clés de filtres acceptées par le serveur', async () => {
    const alice = await register('Filtres');
    const response = await request(app.getHttpServer())
      .get('/publications/media-filters')
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    expect(response.body.filters).toContain('vivid');
    expect(Array.isArray(response.body.filters)).toBe(true);
  });
});