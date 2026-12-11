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
 * Protocole `mediaSlides` : carrousels mixtes, médias et cartes texte dans
 * l'ordre choisi par l'auteur (migration 0079).
 *
 * Vérifié sur vraie base parce que ce sont les contraintes `CHECK` de la
 * migration qui ferment le dernier trou (`slide_kind` cohérent avec
 * `asset_id`/`text_slide`) : le service doit refuser en 400 ce que la base
 * refuserait en 500. Le plafond de diapositives, lui, est tenu par le DTO et
 * répété par le service, d'où des cas de dépassement sur les deux routes.
 */
describe('Carrousels mixtes : diapositives média et texte (e2e)', () => {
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
        lastName: 'Slides',
        email: `${firstName.toLowerCase()}_slides_${suffix}_${counter}@e2e.dev`,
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
  const asset = async (ownerId: string, width = 1080, height = 1350) => {
    const [row] = await db
      .insert(mediaAssets)
      .values({
        ownerId,
        bucket: 'social',
        storageKey: `social/image/${ownerId}/${suffix}-${Math.random()
          .toString(36)
          .slice(2)}.webp`,
        kind: 'image',
        mime: 'image/webp',
        sizeBytes: 1024,
        status: 'ready',
        width,
        height,
      })
      .returning();
    return row;
  };

  const publish = (token: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/publications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        clientId: `slides-${suffix}-${Math.random().toString(36).slice(2)}`,
        ...body,
      });

  const mediaRows = (publicationId: string) =>
    db
      .select()
      .from(publicationMedia)
      .where(eq(publicationMedia.publicationId, publicationId))
      .orderBy(asc(publicationMedia.position));

  /** Carte texte minimale, telle que le compositeur mobile l'envoie. */
  const textSlide = (
    content: string,
    extra: Record<string, unknown> = {},
  ) => ({
    slideKind: 'text' as const,
    textSlide: { content, ...extra },
  });

  it('crée un carrousel mixte média + texte dans l’ordre donné', async () => {
    const alice = await register('Mixte');
    const first = await asset(alice.id);
    const second = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'Carrousel mixte',
      mediaSlides: [
        {
          slideKind: 'media',
          assetId: first.id,
          crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
          text: 'Sur la photo',
          textAlign: 'left',
        },
        textSlide('Une carte entre deux photos', {
          align: 'left',
          size: 32,
          background: '#112233',
          color: '#ffffff',
        }),
        { slideKind: 'media', assetId: second.id, rotation: 90 },
      ],
    }).expect(201);

    const rows = await mediaRows(created.body.id);
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2]);
    expect(rows.map((row) => row.slideKind)).toEqual([
      'media',
      'text',
      'media',
    ]);
    // Média : composition et texte incrusté persistés.
    expect(rows[0].assetId).toBe(first.id);
    expect(rows[0].crop).toEqual({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
    expect(rows[0].text).toBe('Sur la photo');
    expect(rows[0].textAlign).toBe('left');
    // Carte texte : aucun asset, contenu et style dans `text_slide`.
    expect(rows[1].assetId).toBeNull();
    expect(rows[1].textSlide).toEqual({
      content: 'Une carte entre deux photos',
      align: 'left',
      size: 32,
      background: '#112233',
      color: '#ffffff',
    });
    // La composition du dernier média suit son ordre, pas son index d'origine.
    expect(rows[2].assetId).toBe(second.id);
    expect(rows[2].rotation).toBe(90);

    // Et le fil les rend dans cet ordre.
    const seen = await request(app.getHttpServer())
      .get(`/publications/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .expect(200);
    expect(seen.body.format).toBe('carousel');
    expect(seen.body.media.map((entry: { slideKind: string }) => entry.slideKind)).toEqual([
      'media',
      'text',
      'media',
    ]);
    expect(seen.body.media[1].textSlide.content).toBe(
      'Une carte entre deux photos',
    );
  });

  it('refuse une carte texte sans contenu', async () => {
    const alice = await register('Vide');
    const image = await asset(alice.id);

    // Contenu vide.
    await publish(alice.token, {
      caption: 'Carte vide',
      mediaSlides: [
        { slideKind: 'media', assetId: image.id },
        { slideKind: 'text', textSlide: { content: '' } },
      ],
    }).expect(400);

    // Contenu absent (le champ `textSlide` entier manque).
    await publish(alice.token, {
      caption: 'Carte absente',
      mediaSlides: [{ slideKind: 'media', assetId: image.id }, { slideKind: 'text' }],
    }).expect(400);

    // Taille hors bornes : le rendu du fil rejoue cette valeur dans un
    // auto-fit linéaire, donc l'API la borne (16–64, celles du compositeur).
    await publish(alice.token, {
      caption: 'Taille démesurée',
      mediaSlides: [
        { slideKind: 'media', assetId: image.id },
        textSlide('Trop grand', { size: 1_000_000 }),
      ],
    }).expect(400);
  });

  it('refuse un carrousel sans aucun média', async () => {
    const alice = await register('TexteSeul');

    const refused = await publish(alice.token, {
      caption: 'Que du texte',
      mediaSlides: [textSlide('Première'), textSlide('Deuxième')],
    }).expect(400);
    expect(refused.body.message).toContain('au moins un média');
  });

  it('réordonne par id sans perdre la composition des diapositives', async () => {
    const alice = await register('Reordonne');
    const first = await asset(alice.id);
    const second = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'À réordonner',
      mediaSlides: [
        {
          slideKind: 'media',
          assetId: first.id,
          crop: { x: 0, y: 0, w: 0.5, h: 0.5 },
          text: 'Texte du premier',
          textAlign: 'right',
        },
        textSlide('Carte à garder'),
        {
          slideKind: 'media',
          assetId: second.id,
          crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
          rotation: 180,
        },
      ],
    }).expect(201);

    const before = await mediaRows(created.body.id);
    const textRow = before.find((row) => row.slideKind === 'text');
    expect(textRow).toBeDefined();

    // L'auteur inverse les deux médias ; la carte texte garde son `id`. Les
    // compositions ne sont pas renvoyées : le service les reprend de la ligne
    // existante, ce qui est le cas réel d'un simple glisser-déposer.
    await request(app.getHttpServer())
      .patch(`/publications/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        mediaSlides: [
          { slideKind: 'media', assetId: second.id },
          { slideKind: 'text', id: textRow!.id, textSlide: { content: 'Carte à garder' } },
          { slideKind: 'media', assetId: first.id },
        ],
      })
      .expect(200);

    const after = await mediaRows(created.body.id);
    expect(after.map((row) => row.assetId)).toEqual([second.id, null, first.id]);
    // Le second média, désormais en tête, a gardé son cadrage et sa rotation.
    expect(after[0].crop).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
    expect(after[0].rotation).toBe(180);
    // Le premier média, désormais en queue, a gardé son texte et son alignement.
    expect(after[2].crop).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
    expect(after[2].text).toBe('Texte du premier');
    expect(after[2].textAlign).toBe('right');
    // La carte texte n'a pas été perdue ni dupliquée.
    expect(after[1].textSlide).toEqual({ content: 'Carte à garder' });
  });

  it('refuse plus de 10 diapositives à la création comme à la mise à jour', async () => {
    const alice = await register('Troplong');
    const image = await asset(alice.id);

    // 1 média + 10 cartes texte = 11 diapositives.
    const tooMany = [
      { slideKind: 'media' as const, assetId: image.id },
      ...Array.from({ length: 10 }, (_, index) => textSlide(`Carte ${index}`)),
    ];
    await publish(alice.token, {
      caption: 'Trop de diapositives',
      mediaSlides: tooMany,
    }).expect(400);

    const created = await publish(alice.token, {
      caption: 'Une seule diapositive',
      mediaSlides: [{ slideKind: 'media', assetId: image.id }],
    }).expect(201);

    // La mise à jour borne désormais à 10 elle aussi : c'était le trou de la
    // revue (20 acceptées côté `PATCH` contre 10 côté `POST`).
    await request(app.getHttpServer())
      .patch(`/publications/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ mediaSlides: tooMany })
      .expect(400);

    // Et la publication n'a pas bougé.
    const rows = await mediaRows(created.body.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].assetId).toBe(image.id);
  });

  it('refuse une carte texte répétée deux fois dans la mise à jour', async () => {
    const alice = await register('DoubleCarte');
    const photo = await asset(alice.id);

    const created = await publish(alice.token, {
      caption: 'Une carte',
      mediaSlides: [
        { slideKind: 'media', assetId: photo.id },
        textSlide('Carte unique'),
      ],
    }).expect(201);

    const before = await mediaRows(created.body.id);
    const textRow = before.find((row) => row.slideKind === 'text');
    expect(textRow).toBeDefined();

    // La réécriture est un `delete` + `insert` : le même `id` deux fois
    // dupliquerait la carte au lieu de la déplacer.
    const refused = await request(app.getHttpServer())
      .patch(`/publications/${created.body.id}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        mediaSlides: [
          { slideKind: 'media', assetId: photo.id },
          {
            slideKind: 'text',
            id: textRow!.id,
            textSlide: { content: 'Carte unique' },
          },
          {
            slideKind: 'text',
            id: textRow!.id,
            textSlide: { content: 'Carte unique' },
          },
        ],
      })
      .expect(400);
    expect(refused.body.message).toContain('deux fois');

    // Rien n'a bougé : toujours deux diapositives, une seule carte.
    const after = await mediaRows(created.body.id);
    expect(after).toHaveLength(2);
    expect(after.filter((row) => row.slideKind === 'text')).toHaveLength(1);
    expect(after.map((row) => row.id)).toEqual(before.map((row) => row.id));
  });

  it('recopie les cartes texte d’un carrousel mixte cité', async () => {
    const alice = await register('Origine');
    const bob = await register('Citation');
    const photo = await asset(alice.id);

    const original = await publish(alice.token, {
      caption: 'Original mixte',
      mediaSlides: [
        {
          slideKind: 'media',
          assetId: photo.id,
          crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
          text: 'Texte de l’original',
        },
        textSlide('Carte de l’original', { align: 'right', size: 40 }),
      ],
    }).expect(201);

    // Une citation est une copie : les diapositives de l'originale suivent,
    // cartes texte comprises.
    const quote = await publish(bob.token, {
      caption: 'Citation du carrousel',
      quotedPublicationId: original.body.id,
    }).expect(201);

    const rows = await mediaRows(quote.body.id);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.slideKind)).toEqual(['media', 'text']);
    expect(rows[0].assetId).toBe(photo.id);
    expect(rows[0].crop).toEqual({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
    expect(rows[0].text).toBe('Texte de l’original');
    expect(rows[1].assetId).toBeNull();
    expect(rows[1].textSlide).toEqual({
      content: 'Carte de l’original',
      align: 'right',
      size: 40,
    });
  });
});
