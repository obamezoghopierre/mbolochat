import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import { publications, soundFavorites, sounds, users } from '../db/schema.js';
import { MediaService } from '../media/media.service.js';
import type { CreateSoundDto, UpdateSoundDto } from './dto/sound.dto.js';

/** Taille de page par défaut de la bibliothèque. */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
/** Tris de la bibliothèque : popularité (sélection éditoriale puis usages) ou date. */
export const SOUND_SORTS = ['trending', 'recent'] as const;
export type SoundSort = (typeof SOUND_SORTS)[number];
/** Plafond du sélecteur « sons populaires » renvoyé d'un coup. */
const POPULAR_LIMIT = 30;

/**
 * Piste telle que le mobile la consomme. `audioUrl` et `coverUrl` sont des
 * chemins publics signés (ou des URLs CDN) : jamais de clé de stockage.
 */
export interface SoundDto {
  id: string;
  title: string;
  artist: string | null;
  genre: string | null;
  coverUrl: string | null;
  audioUrl: string | null;
  durationMs: number | null;
  usageCount: number;
  isCatalog: boolean;
  favorite: boolean;
  createdAt: string;
}

export interface SoundPage {
  items: SoundDto[];
  /** Curseur opaque (`createdAt` + id) pour la page suivante. */
  nextCursor: string | null;
}

/** Publication qui utilise une piste, vue depuis sa page « son ». */
export interface SoundUse {
  id: string;
  caption: string | null;
  createdAt: string;
  author: { id: string; username: string; displayName: string; avatarUrl: string | null };
}

export interface SoundUsePage {
  items: SoundUse[];
  nextCursor: string | null;
}

/**
 * Bibliothèque musicale, façon TikTok : un catalogue de pistes consultable,
 * un dépôt par les créateurs, des favoris et le lien vers les publications qui
 * utilisent chaque piste.
 *
 * Le serveur est seul à tenir `usageCount` et `favorite` : le client ne fait
 * qu'exprimer un geste, jamais un compteur.
 */
@Injectable()
export class SoundsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly media: MediaService,
  ) {}

  /** Recherche et navigation du catalogue (pistes publiées uniquement). */
  async list(
    viewerId: string,
    options: { q?: string; sort?: string; cursor?: string; limit?: number } = {},
  ): Promise<SoundPage> {
    const limit = Math.min(Math.max(1, options.limit ?? DEFAULT_LIMIT), MAX_LIMIT);
    const sort: SoundSort = options.sort === 'recent' ? 'recent' : 'trending';
    const search = options.q?.trim() ?? '';

    const conditions = [eq(sounds.status, 'published')];
    if (search.length > 0) {
      // Un seul motif : titre, artiste ou genre, insensible à la casse.
      const pattern = `%${search.replace(/[%_]/g, '')}%`;
      conditions.push(
        or(
          ilike(sounds.title, pattern),
          ilike(sounds.artist, pattern),
          ilike(sounds.genre, pattern),
        )!,
      );
    }
    if (options.cursor) {
      const decoded = decodeCursor(options.cursor);
      const condition = decoded ? cursorCondition(decoded, sort) : undefined;
      if (condition) {
        conditions.push(condition);
      }
    }

    const rows = await this.db
      .select()
      .from(sounds)
      .where(and(...conditions))
      .orderBy(...orderFor(sort))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const favorites = await this.favoriteSet(viewerId, page.map((row) => row.id));

    return {
      items: page.map((row) => this.toDto(row, favorites.has(row.id))),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor(
              sort === 'recent'
                ? { createdAt: last.createdAt.toISOString(), id: last.id }
                : { usageCount: last.usageCount, id: last.id },
            )
          : null,
    };
  }

  /** Les pistes les plus reprises : l'équivalent du « Pour toi » musical. */
  async trending(viewerId: string, limit = 20): Promise<SoundDto[]> {
    const rows = await this.db
      .select()
      .from(sounds)
      .where(eq(sounds.status, 'published'))
      .orderBy(
        // La sélection éditoriale passe devant la popularité brute.
        sql`${sounds.featuredRank} nulls last`,
        desc(sounds.usageCount),
        desc(sounds.createdAt),
      )
      .limit(Math.min(Math.max(1, limit), MAX_LIMIT));
    const favorites = await this.favoriteSet(viewerId, rows.map((row) => row.id));
    return rows.map((row) => this.toDto(row, favorites.has(row.id)));
  }

  /**
   * Pistes proposées au sélecteur de création : les plus reprises d'abord,
   * sélection éditoriale en tête. Une piste retirée du catalogue reste lisible
   * par ses publications, mais n'est plus proposée.
   */
  async popular(viewerId: string, limit = POPULAR_LIMIT): Promise<SoundDto[]> {
    const rows = await this.db
      .select()
      .from(sounds)
      .where(eq(sounds.status, 'published'))
      .orderBy(
        sql`${sounds.featuredRank} nulls last`,
        desc(sounds.usageCount),
        desc(sounds.createdAt),
      )
      .limit(Math.min(Math.max(1, limit), MAX_LIMIT));
    const favorites = await this.favoriteSet(viewerId, rows.map((row) => row.id));
    return rows.map((row) => this.toDto(row, favorites.has(row.id)));
  }

  /** Pistes déposées par le compte, de la plus récente à la plus ancienne. */
  async mine(userId: string): Promise<SoundDto[]> {
    const rows = await this.db
      .select()
      .from(sounds)
      .where(eq(sounds.createdById, userId))
      .orderBy(desc(sounds.createdAt))
      .limit(MAX_LIMIT);
    const favorites = await this.favoriteSet(userId, rows.map((row) => row.id));
    return rows.map((row) => this.toDto(row, favorites.has(row.id)));
  }

  /** Pistes mises de côté par le compte, de la plus récente à la plus ancienne. */
  async favorites(viewerId: string): Promise<SoundDto[]> {
    const rows = await this.db
      .select({ sound: sounds })
      .from(soundFavorites)
      .innerJoin(sounds, eq(sounds.id, soundFavorites.soundId))
      .where(eq(soundFavorites.userId, viewerId))
      .orderBy(desc(soundFavorites.createdAt))
      .limit(MAX_LIMIT);
    // Ici le favori est acquis par construction : inutile de relire la table.
    return rows.map((row) => this.toDto(row.sound, true));
  }

  async get(viewerId: string, soundId: string): Promise<SoundDto> {
    const row = await this.requireSound(soundId);
    const [favorite] = await this.db
      .select({ soundId: soundFavorites.soundId })
      .from(soundFavorites)
      .where(
        and(eq(soundFavorites.userId, viewerId), eq(soundFavorites.soundId, soundId)),
      );
    return this.toDto(row, Boolean(favorite));
  }

  /**
   * Publications publiques qui utilisent la piste. Les comptes privés restent
   * dehors : une piste ne doit pas révéler un contenu que l'auteur réserve à
   * ses abonnés.
   */
  async publicationsUsing(
    soundId: string,
    options: { cursor?: string; limit?: number } = {},
  ): Promise<SoundUsePage> {
    await this.requireSound(soundId);
    const limit = Math.min(Math.max(1, options.limit ?? DEFAULT_LIMIT), MAX_LIMIT);

    const conditions = [
      eq(publications.soundId, soundId),
      eq(publications.visibility, 'public'),
      eq(publications.moderationStatus, 'approved'),
      eq(users.privateAccount, false),
    ];
    if (options.cursor) {
      const decoded = decodeCursor(options.cursor);
      if (decoded) {
        conditions.push(
          sql`(${publications.createdAt}, ${publications.id}) < (${decoded.createdAt}::timestamptz, ${decoded.id})`,
        );
      }
    }

    const rows = await this.db
      .select({
        id: publications.id,
        caption: publications.caption,
        createdAt: publications.createdAt,
        authorId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(publications)
      .innerJoin(users, eq(users.id, publications.authorId))
      .where(and(...conditions))
      .orderBy(desc(publications.createdAt), desc(publications.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        caption: row.caption,
        createdAt: row.createdAt.toISOString(),
        author: {
          id: row.authorId,
          username: row.username,
          displayName: row.displayName,
          avatarUrl: this.media.signOrNull(row.avatarUrl),
        },
      })),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
          : null,
    };
  }

  /**
   * Dépose une piste dans la bibliothèque. Tout compte peut le faire : c'est
   * ainsi qu'un créateur met son propre son à disposition des autres.
   */
  async create(userId: string, dto: CreateSoundDto): Promise<SoundDto> {
    const [row] = await this.db
      .insert(sounds)
      .values({
        title: dto.title.trim(),
        artist: dto.artist?.trim() || null,
        genre: dto.genre?.trim() || null,
        durationMs: dto.durationMs ?? null,
        createdById: userId,
        isCatalog: false,
        status: 'published',
      })
      .returning();
    if (!row) {
      throw new NotFoundException('Piste introuvable après création.');
    }
    return this.toDto(row, false);
  }

  /** Auteur de la piste ou modérateur : renommer, changer de genre, masquer. */
  async update(userId: string, soundId: string, dto: UpdateSoundDto): Promise<SoundDto> {
    const row = await this.requireSound(soundId);
    const curator = await this.isCurator(userId);
    if (!curator && row.createdById !== userId) {
      throw new ForbiddenException('Cette piste ne vous appartient pas.');
    }
    const [updated] = await this.db
      .update(sounds)
      .set({
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.artist !== undefined ? { artist: dto.artist.trim() || null } : {}),
        ...(dto.genre !== undefined ? { genre: dto.genre.trim() || null } : {}),
        ...(dto.hidden !== undefined
          ? { status: dto.hidden ? 'hidden' : 'published' }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(sounds.id, soundId))
      .returning();
    if (!updated) {
      throw new NotFoundException('Piste introuvable.');
    }
    return this.toDto(updated, false);
  }

  /** Retire définitivement une piste du catalogue (modération uniquement). */
  async remove(userId: string, soundId: string): Promise<{ removed: true }> {
    if (!(await this.isCurator(userId))) {
      throw new ForbiddenException('Retrait réservé à la modération.');
    }
    await this.db.delete(sounds).where(eq(sounds.id, soundId));
    return { removed: true };
  }

  /** Ajoute ou retire la piste des favoris du compte. Idempotent. */
  async setFavorite(
    userId: string,
    soundId: string,
    favorite: boolean,
  ): Promise<{ favorite: boolean; usageCount: number }> {
    const row = await this.requireSound(soundId);
    if (favorite) {
      await this.db
        .insert(soundFavorites)
        .values({ userId, soundId })
        .onConflictDoNothing();
    } else {
      await this.db
        .delete(soundFavorites)
        .where(
          and(eq(soundFavorites.userId, userId), eq(soundFavorites.soundId, soundId)),
        );
    }
    return { favorite, usageCount: row.usageCount };
  }

  /**
   * Lecture groupée pour hydrater une page du fil : une seule requête pour
   * toutes les publications, jamais de jointure ajoutée aux requêtes de
   * classement existantes.
   */
  async hydrateForPublications(
    publicationIds: string[],
  ): Promise<Map<string, { sound: SoundDto; startMs: number }>> {
    const result = new Map<string, { sound: SoundDto; startMs: number }>();
    if (publicationIds.length === 0) {
      return result;
    }
    const rows = await this.db
      .select({
        publicationId: publications.id,
        startMs: publications.soundStartMs,
        sound: sounds,
      })
      .from(publications)
      .innerJoin(sounds, eq(sounds.id, publications.soundId))
      .where(inArray(publications.id, publicationIds));
    for (const row of rows) {
      result.set(row.publicationId, {
        sound: this.toDto(row.sound, false),
        startMs: row.startMs,
      });
    }
    return result;
  }

  /**
   * Valide la piste choisie par une publication et renvoie son identifiant.
   * `null` accepté : publication sans piste.
   *
   * Une piste retirée du catalogue est refusée, et une piste dont l'auteur est
   * un compte privé ou supprimé aussi : reprendre son son exposerait un contenu
   * que la bibliothèque protège.
   */
  async resolveForPublication(
    soundId: string | undefined | null,
  ): Promise<string | null> {
    if (!soundId) {
      return null;
    }
    const [row] = await this.db
      .select({
        id: sounds.id,
        status: sounds.status,
        privateAccount: users.privateAccount,
        deletedAt: users.deletedAt,
      })
      .from(sounds)
      .leftJoin(users, eq(users.id, sounds.createdById))
      .where(eq(sounds.id, soundId))
      .limit(1);
    if (!row || row.status !== 'published') {
      throw new ForbiddenException('Cette piste n’est plus disponible.');
    }
    if (row.privateAccount === true || row.deletedAt !== null) {
      throw new ForbiddenException('Cette piste n’est pas reprenable.');
    }
    return row.id;
  }

  /** Incrémente (ou décrémente) l'usage d'une piste, en une seule requête. */
  async countUsage(soundId: string | null, delta: 1 | -1): Promise<void> {
    if (!soundId) {
      return;
    }
    await this.db
      .update(sounds)
      .set({
        usageCount: sql`greatest(${sounds.usageCount} + ${delta}, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(sounds.id, soundId));
  }

  private async requireSound(soundId: string) {
    const [row] = await this.db.select().from(sounds).where(eq(sounds.id, soundId));
    if (!row) {
      throw new NotFoundException('Piste introuvable.');
    }
    return row;
  }

  private async isCurator(userId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, userId));
    return row?.role === 'moderator' || row?.role === 'admin';
  }

  private async favoriteSet(viewerId: string, soundIds: string[]): Promise<Set<string>> {
    if (soundIds.length === 0) {
      return new Set();
    }
    const rows = await this.db
      .select({ soundId: soundFavorites.soundId })
      .from(soundFavorites)
      .where(
        and(
          eq(soundFavorites.userId, viewerId),
          inArray(soundFavorites.soundId, soundIds),
        ),
      );
    return new Set(rows.map((row) => row.soundId));
  }

  private toDto(row: typeof sounds.$inferSelect, favorite: boolean): SoundDto {
    return {
      id: row.id,
      title: row.title,
      artist: row.artist,
      genre: row.genre,
      coverUrl: this.media.signOrNull(row.coverUrl),
      audioUrl: this.media.signOrNull(row.audioUrl),
      durationMs: row.durationMs,
      usageCount: row.usageCount,
      isCatalog: row.isCatalog,
      favorite,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

/**
 * Tri partagé entre la page et le curseur : les deux doivent concorder.
 *
 * « Tendances » ne classe que sur `usageCount` puis l'identifiant : la date n'y
 * entre pas, sinon un curseur devrait porter trois valeurs et une comparaison de
 * lignes à trois colonnes, que PostgreSQL refuse face à une sous-requête.
 */
function orderFor(sort: SoundSort) {
  return sort === 'recent'
    ? [desc(sounds.createdAt), desc(sounds.id)]
    : [desc(sounds.usageCount), desc(sounds.id)];
}

interface Cursor {
  /** `createdAt` d'une piste, pour le tri « plus récent ». */
  createdAt?: string;
  id: string;
  /** Usages de la piste, pour le tri « tendances ». */
  usageCount?: number;
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function decodeCursor(raw: string): Cursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Cursor;
    if (typeof parsed.id !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    // Curseur forgé : on reprend simplement depuis le début.
    return null;
  }
}

/** Condition de clé du curseur, ou `undefined` pour reprendre au début. */
function cursorCondition(cursor: Cursor, sort: SoundSort) {
  if (sort === 'recent') {
    if (typeof cursor.createdAt !== 'string') {
      return undefined;
    }
    return sql`(${sounds.createdAt}, ${sounds.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id})`;
  }
  if (typeof cursor.usageCount !== 'number') {
    return undefined;
  }
  return sql`(${sounds.usageCount}, ${sounds.id}) < (${cursor.usageCount}, ${cursor.id})`;
}
