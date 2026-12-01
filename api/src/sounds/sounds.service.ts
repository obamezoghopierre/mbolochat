import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { DRIZZLE, type Database } from '../db/db.module.js';
import { sounds, users } from '../db/schema.js';

/** Representation publique d'un son de la bibliothèque. */
export interface SoundView {
  id: string;
  title: string;
  /** Nombre de publications qui utilisent ce son, tenu par l'API. */
  usageCount: number;
  durationMs: number | null;
  createdAt: string;
  /** Auteur du son, `null` pour un son orphelin (compte supprimé). */
  author: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  } | null;
}

/**
 * Bibliothèque de sons, dans l'esprit de TikTok : le son d'une vidéo publiée
 * devient une entrée réutilisable, et chaque publication qui le reprend
 * incrémente son `usageCount`. Le compteur est tenu côté serveur, jamais par
 * le client.
 */
@Injectable()
export class SoundsService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Un son par son identifiant, avec son auteur. */
  async get(id: string): Promise<SoundView> {
    const [row] = await this.db
      .select({
        id: sounds.id,
        title: sounds.title,
        usageCount: sounds.usageCount,
        durationMs: sounds.durationMs,
        createdAt: sounds.createdAt,
        authorId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(sounds)
      .leftJoin(users, eq(users.id, sounds.createdById))
      .where(eq(sounds.id, id))
      .limit(1);
    if (!row) {
      throw new NotFoundException('Son introuvable.');
    }
    return this.toView(row);
  }

  /** Sons créés par le lecteur, les plus utilisés d'abord. */
  async listMine(userId: string): Promise<SoundView[]> {
    const rows = await this.db
      .select({
        id: sounds.id,
        title: sounds.title,
        usageCount: sounds.usageCount,
        durationMs: sounds.durationMs,
        createdAt: sounds.createdAt,
        authorId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(sounds)
      .leftJoin(users, eq(users.id, sounds.createdById))
      .where(eq(sounds.createdById, userId))
      .orderBy(desc(sounds.usageCount), desc(sounds.createdAt))
      .limit(50);
    return rows.map((row) => this.toView(row));
  }

  /**
   * Sons populaires pour le sélecteur de création : les plus repris d'abord.
   * Seuls les sons rattachés à une vidéo existante sont proposés.
   */
  async popular(limit = 30): Promise<SoundView[]> {
    const rows = await this.db
      .select({
        id: sounds.id,
        title: sounds.title,
        usageCount: sounds.usageCount,
        durationMs: sounds.durationMs,
        createdAt: sounds.createdAt,
        authorId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(sounds)
      .leftJoin(users, eq(users.id, sounds.createdById))
      .where(and(isNull(users.deletedAt), eq(users.privateAccount, false)))
      .orderBy(desc(sounds.usageCount), desc(sounds.createdAt))
      .limit(Math.min(Math.max(limit, 1), 50));
    return rows.map((row) => this.toView(row));
  }

  /**
   * Vérifie qu'un son peut être repris : il existe et son auteur n'est pas
   * privé (reprendre le son d'un compte privé exposerait son contenu).
   */
  async assertReusable(id: string): Promise<string> {
    const [row] = await this.db
      .select({
        id: sounds.id,
        privateAccount: users.privateAccount,
        deletedAt: users.deletedAt,
      })
      .from(sounds)
      .leftJoin(users, eq(users.id, sounds.createdById))
      .where(eq(sounds.id, id))
      .limit(1);
    if (!row || row.privateAccount === true || row.deletedAt !== null) {
      throw new NotFoundException('Son introuvable.');
    }
    return row.id;
  }

  private toView(row: {
    id: string;
    title: string;
    usageCount: number;
    durationMs: number | null;
    createdAt: Date;
    authorId: string | null;
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  }): SoundView {
    return {
      id: row.id,
      title: row.title,
      usageCount: row.usageCount,
      durationMs: row.durationMs,
      createdAt: row.createdAt.toISOString(),
      author:
        row.authorId && row.username && row.displayName
          ? {
              id: row.authorId,
              username: row.username,
              displayName: row.displayName,
              avatarUrl: row.avatarUrl,
            }
          : null,
    };
  }
}
