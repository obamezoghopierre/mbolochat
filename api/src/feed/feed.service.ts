import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { DRIZZLE, type Database } from '../db/db.module.js';
import { SoundsService, type SoundDto } from '../sounds/sounds.service.js';
import {
  blocks,
  feedSessions,
  follows,
  mediaAssets,
  publicationMedia,
  publicationReactions,
  publicationReposts,
  publicationSaves,
  publications,
  saveCollections,
  suggestionDismissals,
  users,
  type TextPageStyle,
} from '../db/schema.js';
import {
  loadPublicationMedia,
  type MediaAccess,
} from '../publications/publication-media.js';
import { ObjectStorageService } from '../social-media/object-storage.service.js';
import { loadLikedByFollowed } from '../social/liked-by.js';
import { visiblePublicationConditions } from '../social/publication-visibility.js';
import { isPubliclyCacheable } from '../users/visibility.js';
import type {
  AuthorCard,
  PublicationView,
} from '../publications/publications.service.js';
import {
  buildSessionOrder,
  decodeAuthoredCursor,
  decodeFeedTimeCursor,
  decodeSessionCursor,
  encodeAuthoredCursor,
  encodeFeedTimeCursor,
  encodeSessionCursor,
  type RankedCandidate,
} from './feed-ranking.js';

export type FeedTab = 'for-you' | 'following' | 'local';

export const FEED_TABS: readonly FeedTab[] = ['for-you', 'following', 'local'];
/** Formats acceptés par le filtre `?format=` (mêmes valeurs que `publications.format`). */
export const FEED_FORMATS = ['text', 'image', 'carousel', 'video'] as const;
export type FeedFormat = (typeof FEED_FORMATS)[number];
export const FEED_DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/** Taille d'une session : de quoi couvrir plusieurs pages sans requête lourde. */
export const FEED_SESSION_SIZE = 200;
/** Réserve d'exploration (auteurs non suivis) d'une session. */
export const FEED_EXPLORATION_SIZE = 30;
/** Durée de vie d'une session : au-delà, le fil est reconstruit. */
export const FEED_SESSION_TTL_MS = 30 * 60 * 1000;
/**
 * Génération de candidats, façon Instagram : avant le classement, le pool est
 * borné aux publications récentes ou déjà performantes. `hot_score` décroît
 * avec l'âge — une publication ancienne à faible score ne peut de toute
 * façon pas entrer dans une session de `FEED_SESSION_SIZE` lignes ;
 * l'exclure évite de trier tout le catalogue à chaque construction.
 */
export const FEED_CANDIDATE_WINDOW_DAYS = 60;
/** Plancher de `hot_score` pour qu'une publication hors fenêtre reste candidate. */
export const FEED_CANDIDATE_HOT_FLOOR = 50_000;
/** Nombre de publications récentes renvoyées par `GET /feed/fresh`. */
const FEED_FRESH_LIMIT = 50;
/**
 * Plancher de `hot_score` derrière la raison « populaire » de
 * « Pourquoi je vois cette publication ? ». À ~1 M, une publication doit
 * déjà porter un engagement réel (des dizaines de réactions sur la journée)
 * pour être présentée comme populaire, pas juste récente.
 */
export const FEED_WHY_POPULAR_SCORE = 1_000_000;
/**
 * Raisons de classement exposées au client, façon « Why you're seeing this
 * post » d'Instagram : la feuille traduit chaque code en phrase.
 */
export type FeedWhyReason = 'following' | 'reacted' | 'commented' | 'popular';
/** Fenêtre pendant laquelle une publication déjà vue ne revient pas. */
const SEEN_WINDOW_HOURS = 24;
/**
 * Même fenêtre pour le fil vidéo (Reels), plus courte : une session qui ne
 * dure que quelques swipes ne doit pas se vider, mais une vidéo ne doit pas
 * revenir dans la foulée. Sans exclusion du tout, le pager répétait les mêmes
 * premières vidéos à chaque ouverture.
 */
const REELS_SEEN_WINDOW_MINUTES = 30;

/** Élément de feed : la vue de publication, plus l'état de la relation. */
export interface FeedItem extends PublicationView {
  /**
   * Piste musicale de la publication, hydrateé à part : le classement ne
   * joint jamais `sounds`, une page coûte donc une requête de plus seulement.
   */
  sound?: SoundDto | null;
  /** Décalage de départ de la piste (ms), 0 sans piste. */
  soundStartMs?: number;
  viewer: PublicationView['viewer'] & {
    /** Le visiteur suit l'auteur (abonnement accepté). */
    followingAuthor: boolean;
  };
  /**
   * Compte suivi qui a republication cette publication dans le fil
   * « Abonnements » (façon Instagram). `null`/absent sinon.
   */
  repostedBy?: AuthorCard | null;
  /**
   * « Aimé par X et N autres » : le compte suivi par le visiteur qui a réagi
   * le plus récemment à la publication. `null` si aucun compte suivi n'a
   * réagi (le client affiche alors seulement le nombre de J'aime).
   */
  likedBy?: AuthorCard | null;
  /**
   * Signaux qui ont placé la publication dans le fil classé, pour
   * « Pourquoi je vois cette publication ? ». Présent sur les onglets à
   * session (Pour toi, Local, Reels), absent du fil chronologique.
   */
  why?: FeedWhyReason[];
}

export interface FeedPage {
  items: FeedItem[];
  nextCursor: string | null;
}

export function encodeFeedCursor(hotScore: number, id: string): string {
  return Buffer.from(`${hotScore}|${id}`, 'utf8').toString('base64url');
}

export function decodeFeedCursor(cursor: string): {
  hotScore: number;
  id: string;
} {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const separator = raw.lastIndexOf('|');
  const hotScore = Number(raw.slice(0, separator));
  const id = raw.slice(separator + 1);
  if (separator <= 0 || !id || !Number.isSafeInteger(hotScore)) {
    throw new BadRequestException('Curseur invalide.');
  }
  return { hotScore, id };
}

/** Publication citée et son auteur, jointes pour l'attribution « a republié ». */
const quotedPublications = alias(publications, 'quoted_publications');
const quotedAuthors = alias(users, 'quoted_authors');

/** Jointure d'identifiant ; l'autorisation est réévaluée dans quotedVisibleId. */
const quotedPublicationIdJoin = () =>
  eq(quotedPublications.id, publications.quotedPublicationId);

function quotedPublicationVisibility(viewerId: string) {
  return and(
    ...visiblePublicationConditions(
      viewerId,
      quotedPublications,
      quotedAuthors,
    ),
  );
}

/** Republication portée par le profil listé (`/feed/reposts/:userId`). */
const profileReposts = alias(publicationReposts, 'profile_reposts');

/** Réaction « j'aime » du spectateur (`/feed/liked`), distincte de la jointure d'état. */
const likedReactions = alias(publicationReactions, 'liked_reactions');

type PublicationRow = {
  id: string;
  kind: 'post' | 'reel';
  format: 'text' | 'image' | 'carousel' | 'video';
  caption: string | null;
  textBackground: string | null;
  textPages: string[] | null;
  textPageStyles: Array<TextPageStyle | null> | null;
  textFont: string | null;
  textAlign: string | null;
  textColor: string | null;
  textTitle: string | null;
  textSize: number | null;
  location: string | null;
  linkPreview: {
    url: string;
    host: string;
    title: string;
    description: string;
    imageUrl: string | null;
  } | null;
  mediaFilter: string | null;
  /** Intensité du filtre en pourcentage (0–100), 100 = rendu du catalogue. */
  mediaFilterIntensity: number;
  visibility: 'public' | 'followers' | 'private';
  commentsDisabled: boolean;
  hideLikeCount: boolean;
  authorId: string;
  createdAt: Date;
  editedAt: Date | null;
  author: AuthorCard;
  authorPrivateAccount: boolean;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  saveCount: number;
  shareCount: number;
  viewCount: number;
  reaction: 'like' | 'love' | 'fire' | 'clap' | null;
  followingAuthor: unknown;
  reactedToAuthor: unknown;
  commentedOnAuthor: unknown;
  hotScore: number;
  saved: string | null;
  reposted: string | null;
  repostedAt?: Date | null;
  /** Référence persistée, même si l'originale n'est plus visible. */
  quotedId: string | null;
  /** Id de la jointure autorisée ; `null` quand la citation doit être masquée. */
  quotedVisibleId: string | null;
  quotedCaption: string | null;
  quotedAuthorUsername: string | null;
  quotedAuthorDisplayName: string | null;
};

/**
 * Fil social (plan §8).
 *
 * Trois comportements distincts :
 * - **Abonnements** : chronologique, paginé par curseur `(created_at, id)`. Un
 *   classement n'a pas de sens sur un graphe explicite, et l'insertion de
 *   nouvelles publications ne décale pas les pages suivantes.
 * - **Pour toi / Local** : classés, puis **figés dans une session**. Le score,
 *   l'affinité et le « déjà vu » bougent à chaque interaction ; paginer dessus
 *   ferait sauter ou répéter des lignes. La session fige l'ordre, le curseur ne
 *   porte qu'un décalage.
 *
 * Autorisation, blocages, modération, comptes privés, contenus écartés
 * (« Pas intéressé », auteur masqué) et suppressions sont appliqués en SQL.
 */
@Injectable()
export class FeedService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly storage: ObjectStorageService,
    private readonly sounds: SoundsService,
  ) {}

  async list(
    viewerId: string,
    tab: FeedTab,
    limit: number,
    cursor?: string,
    format?: FeedFormat,
  ): Promise<FeedPage> {
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);

    const [viewer] = await this.db
      .select({ city: users.city })
      .from(users)
      .where(eq(users.id, viewerId));
    if (!viewer) {
      throw new NotFoundException('Compte introuvable.');
    }
    // Onglet Local sans ville connue : aucune publication à proposer.
    if (tab === 'local' && !viewer.city) {
      return { items: [], nextCursor: null };
    }

    if (tab === 'following') {
      return this.listChronological(viewerId, bounded, cursor, format);
    }
    return this.listRanked(viewerId, tab, bounded, cursor, format, viewer.city);
  }

  /**
   * Abonnements : ordre chronologique strict, curseur stable.
   *
   * Comme Instagram, le fil mélange deux sources : les publications des
   * auteurs suivis et les republications faites par des comptes suivis
   * (d'auteurs que le visiteur ne suit pas déjà — sinon la publication
   * arrive par son auteur). La clé de tri est `max(created_at, repost_at)` :
   * une republication récente fait remonter une publication plus ancienne.
   */
  private async listChronological(
    viewerId: string,
    limit: number,
    cursor?: string,
    format?: FeedFormat,
  ): Promise<FeedPage> {
    const visibility = sql.join(
      [
        ...visiblePublicationConditions(viewerId),
        this.feedbackCondition(viewerId),
        ...(format ? this.formatConditions(format) : []),
      ],
      sql` and `,
    );
    const decoded = cursor ? decodeFeedTimeCursor(cursor) : null;
    const cursorClause = decoded
      ? sql`where (sort_at, publication_id) < (${decoded.createdAt.toISOString()}::timestamptz, ${decoded.id})`
      : sql``;

    const { rows } = await this.db.execute<{
      publication_id: string;
      sort_at: Date | string;
      reposter_id: string | null;
    }>(sql`
      select publication_id, sort_at, reposter_id
      from (
        select distinct on (publication_id) publication_id, sort_at, reposter_id
        from (
          select publications.id as publication_id,
                 publications.created_at as sort_at,
                 null::text as reposter_id
          from publications
          inner join users on users.id = publications.author_id
          where ${visibility}
            and ${this.followsAuthor(viewerId)}
          union all
          select publications.id,
                 pr.created_at,
                 pr.user_id
          from publication_reposts pr
          inner join publications on publications.id = pr.publication_id
          inner join users on users.id = publications.author_id
          inner join users reposters on reposters.id = pr.user_id
          where ${visibility}
            and pr.user_id <> ${viewerId}
            and pr.user_id <> publications.author_id
            and reposters.deleted_at is null
            and not exists (
              select 1 from blocks rb
              where (rb.blocker_id = ${viewerId} and rb.blocked_id = reposters.id)
                 or (rb.blocker_id = reposters.id and rb.blocked_id = ${viewerId})
            )
            and exists (
              select 1 from follows rf
              where rf.follower_id = ${viewerId}
                and rf.following_id = reposters.id
                and rf.status = 'accepted'
            )
            and not exists (
              select 1 from follows fa
              where fa.follower_id = ${viewerId}
                and fa.following_id = publications.author_id
                and fa.status = 'accepted'
            )
        ) candidates
        order by publication_id, sort_at desc
      ) ranked
      ${cursorClause}
      order by sort_at desc, publication_id desc
      limit ${limit + 1}
    `);

    const pageRows = rows.slice(0, limit);
    const reposterByPublication = new Map(
      pageRows
        .filter((row) => row.reposter_id)
        .map((row) => [row.publication_id, row.reposter_id!]),
    );
    const items = await this.hydrate(
      pageRows.map((row) => row.publication_id),
      viewerId,
    );
    const reposters = await this.authorCards([
      ...reposterByPublication.values(),
    ]);
    for (const item of items) {
      const reposterId = reposterByPublication.get(item.id);
      item.repostedBy = reposterId ? (reposters.get(reposterId) ?? null) : null;
    }

    const last = pageRows.at(-1);
    return {
      items,
      nextCursor:
        rows.length > limit && last
          ? encodeFeedTimeCursor(new Date(last.sort_at), last.publication_id)
          : null,
    };
  }

  /**
   * Republications faites par un compte (`/feed/reposts/:userId`), pour la
   * grille de profil. La visibilité du profil est vérifiée avant la liste :
   * compte privé → abonnés acceptés, blocage → refus.
   */
  /**
   * « Suggestions pour toi », comme Instagram : d'abord les comptes suivis
   * par les comptes que le visiteur suit (amis d'amis), puis les comptes les
   * plus suivis. Exclut soi-même, les comptes déjà suivis ou demandés, les
   * blocages dans les deux sens et les comptes supprimés.
   */
  async suggestedAccounts(
    viewerId: string,
    limit = 12,
  ): Promise<
    Array<{
      id: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
      verified: boolean;
      followerCount: number;
      mutualCount: number;
      /** Amis en commun (3 max) : nom et avatar, pour les visages Facebook. */
      mutuals: Array<{ name: string; avatarUrl: string | null }>;
    }>
  > {
    const bounded = Math.min(Math.max(1, limit), 30);
    const result = await this.db.execute(sql`
      with mine as (
        select following_id, status from follows where follower_id = ${viewerId}
      ),
      -- Seuls les abonnements acceptés comptent comme « ami » : une demande
      -- envoyée en attente ne doit ni exclure ni servir de raison.
      mine_accepted as (
        select following_id from mine where status = 'accepted'
      ),
      excluded as (
        select ${viewerId}::text as id
        union select following_id from mine
        union select blocked_id from blocks where blocker_id = ${viewerId}
        union select blocker_id from blocks where blocked_id = ${viewerId}
        union select target_id from suggestion_dismissals where viewer_id = ${viewerId}
      ),
      mutual as (
        select f.following_id as id, count(*)::int as n,
               jsonb_agg(
                 jsonb_build_object('name', mu.display_name, 'avatar', mu.avatar_url)
                 order by mu.follower_count desc, mu.display_name
               ) as all_mutuals
        from follows f
        join users mu on mu.id = f.follower_id
        where f.follower_id in (select following_id from mine_accepted)
          and f.status = 'accepted'
        group by f.following_id
      ),
      mutual_limited as (
        select id, n, (
          select jsonb_agg(e.m order by e.ord)
          from jsonb_array_elements(all_mutuals) with ordinality as e(m, ord)
          where e.ord <= 3
        ) as mutuals
        from mutual
      )
      select u.id, u.username, u.display_name, u.avatar_url, u.verified,
             u.follower_count, coalesce(ml.n, 0) as mutual_count,
             coalesce(ml.mutuals, '[]'::jsonb) as mutuals
      from users u
      left join mutual_limited ml on ml.id = u.id
      where u.deleted_at is null
        and u.id not in (select id from excluded)
      order by coalesce(ml.n, 0) desc, u.verified desc, u.follower_count desc, u.created_at desc
      limit ${bounded}
    `);
    const rows =
      (result as unknown as { rows: Array<Record<string, unknown>> }).rows ??
      [];
    return rows.map((row) => ({
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      avatarUrl: (row.avatar_url as string | null) ?? null,
      verified: Boolean(row.verified),
      followerCount: Number(row.follower_count ?? 0),
      mutualCount: Number(row.mutual_count ?? 0),
      mutuals: Array.isArray(row.mutuals)
        ? (row.mutuals as Array<Record<string, unknown>>).map((entry) => ({
            name: String(entry.name ?? ''),
            avatarUrl: (entry.avatar as string | null) ?? null,
          }))
        : [],
    }));
  }

  /**
   * « Ne plus suggérer » : mémorise l'écartement pour que le compte ne
   * réapparaisse pas dans les prochaines listes de suggestions.
   */
  async dismissSuggestedAccount(
    viewerId: string,
    accountId: string,
  ): Promise<void> {
    await this.db
      .insert(suggestionDismissals)
      .values({ viewerId, targetId: accountId })
      .onConflictDoNothing();
  }

  /**
   * Publications récentes éligibles au fil, pour la pastille « Nouvelles
   * publications » : le client sonde cet endpoint toutes les 60 s par onglet
   * visible. Seuls l'identifiant et l'auteur sont renvoyés — la pastille
   * n'affiche que des avatars, et reconstruire une session de fil complète
   * (classement + hydratation) pour ce seul besoin coûterait une requête
   * lourde par minute et par utilisateur.
   */
  async listFresh(
    viewerId: string,
    tab: FeedTab,
    since: Date,
    format?: FeedFormat,
  ): Promise<{
    count: number;
    posts: Array<{ id: string; author: AuthorCard }>;
  }> {
    const conditions = [...this.baseConditions(viewerId)];
    conditions.push(
      sql`${publications.createdAt} > ${since.toISOString()}::timestamptz`,
    );
    if (tab === 'local') {
      const [viewer] = await this.db
        .select({ city: users.city })
        .from(users)
        .where(eq(users.id, viewerId));
      if (!viewer?.city) {
        return { count: 0, posts: [] };
      }
      conditions.push(eq(users.city, viewer.city));
    } else if (tab === 'following') {
      // Comme le fil Abonnements : les republications d'anciens posts ne sont
      // pas des nouveautés (leur `created_at` est celui de l'original).
      conditions.push(this.followsAuthor(viewerId));
    } else {
      // Ses propres publications ne comptent pas comme « nouveautés » de son
      // propre fil : elles y sont insérées côté client à la publication.
      conditions.push(this.ownPostsExclusion(viewerId));
    }
    if (format) {
      conditions.push(...this.formatConditions(format));
    }
    const { rows } = await this.db.execute<{
      id: string;
      author_id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      verified: boolean;
      total: string;
    }>(sql`
      select publications.id,
             users.id as author_id,
             users.username,
             users.display_name,
             users.avatar_url,
             users.verified,
             count(*) over() as total
      from publications
      inner join users on users.id = publications.author_id
      where ${sql.join(conditions, sql` and `)}
      order by publications.created_at desc, publications.id desc
      limit ${FEED_FRESH_LIMIT}
    `);
    const posts = rows.map((row) => ({
      id: row.id,
      author: {
        id: row.author_id,
        username: row.username,
        displayName: row.display_name,
        avatarUrl: row.avatar_url,
        verified: row.verified,
      } satisfies AuthorCard,
    }));
    return { count: rows.length > 0 ? Number(rows[0]!.total) : 0, posts };
  }

  /**
   * Enregistrements du visiteur, du plus récent au plus ancien, comme l'écran
   * « Enregistrés » d'Instagram. `collectionId` filtre une collection ;
   * absent = tous les enregistrements. Privé : seul le propriétaire y accède.
   */
  async listSaved(
    viewerId: string,
    limit: number,
    cursor?: string,
    collectionId?: string,
  ): Promise<FeedPage> {
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);
    if (collectionId) {
      const [owned] = await this.db
        .select({ id: saveCollections.id })
        .from(saveCollections)
        .where(
          and(
            eq(saveCollections.id, collectionId),
            eq(saveCollections.userId, viewerId),
          ),
        );
      if (!owned) {
        throw new NotFoundException('Collection introuvable.');
      }
    }
    const conditions = [
      eq(publicationSaves.userId, viewerId),
      ...visiblePublicationConditions(viewerId),
      ...(collectionId
        ? [eq(publicationSaves.collectionId, collectionId)]
        : []),
    ];
    if (cursor) {
      const decoded = decodeFeedTimeCursor(cursor);
      conditions.push(
        sql`(${publicationSaves.createdAt}, ${publications.id}) < (${decoded.createdAt.toISOString()}::timestamptz, ${decoded.id})`,
      );
    }
    const rows = await this.db
      .select({
        ...this.feedColumns(viewerId),
        savedAt: publicationSaves.createdAt,
      })
      .from(publicationSaves)
      .innerJoin(
        publications,
        eq(publications.id, publicationSaves.publicationId),
      )
      .innerJoin(users, eq(users.id, publications.authorId))
      .leftJoin(
        publicationReactions,
        and(
          eq(publicationReactions.publicationId, publications.id),
          eq(publicationReactions.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationReposts,
        and(
          eq(publicationReposts.publicationId, publications.id),
          eq(publicationReposts.userId, viewerId),
        ),
      )
      .leftJoin(quotedPublications, quotedPublicationIdJoin())
      .leftJoin(
        quotedAuthors,
        eq(quotedAuthors.id, quotedPublications.authorId),
      )
      .where(and(...conditions))
      .orderBy(desc(publicationSaves.createdAt), desc(publications.id))
      .limit(bounded + 1);

    const page = rows.slice(0, bounded);
    const last = page.at(-1);
    const items = await this.toItems(page, viewerId);
    return {
      items,
      nextCursor:
        rows.length > bounded && last?.savedAt
          ? encodeFeedTimeCursor(last.savedAt, last.id)
          : null,
    };
  }

  /**
   * Publications aimées par le spectateur, pour l'onglet « Aimé » de sa
   * grille de profil. Mêmes règles de visibilité que les enregistrements.
   */
  async listLiked(
    viewerId: string,
    limit: number,
    cursor?: string,
  ): Promise<FeedPage> {
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);
    // Toutes les réactions positives (« j'aime », « j'adore », « bravo »…)
    // alimentent l'onglet « Aimé » : le client n'envoie qu'une réaction par
    // publication, et en exclure une variante ferait disparaître des posts.
    const conditions = [
      eq(likedReactions.userId, viewerId),
      ...visiblePublicationConditions(viewerId),
    ];
    if (cursor) {
      const decoded = decodeFeedTimeCursor(cursor);
      conditions.push(
        sql`(${likedReactions.createdAt}, ${publications.id}) < (${decoded.createdAt.toISOString()}::timestamptz, ${decoded.id})`,
      );
    }
    const rows = await this.db
      .select({
        ...this.feedColumns(viewerId),
        likedAt: likedReactions.createdAt,
      })
      .from(likedReactions)
      .innerJoin(
        publications,
        eq(publications.id, likedReactions.publicationId),
      )
      .innerJoin(users, eq(users.id, publications.authorId))
      .leftJoin(
        publicationReactions,
        and(
          eq(publicationReactions.publicationId, publications.id),
          eq(publicationReactions.userId, viewerId),
        ),
      )
      // `feedColumns` lit aussi l'état « enregistré » : sans cette jointure la
      // requête référence une table absente du FROM et `/feed/liked` échoue.
      .leftJoin(
        publicationSaves,
        and(
          eq(publicationSaves.publicationId, publications.id),
          eq(publicationSaves.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationReposts,
        and(
          eq(publicationReposts.publicationId, publications.id),
          eq(publicationReposts.userId, viewerId),
        ),
      )
      .leftJoin(quotedPublications, quotedPublicationIdJoin())
      .leftJoin(
        quotedAuthors,
        eq(quotedAuthors.id, quotedPublications.authorId),
      )
      .where(and(...conditions))
      .orderBy(desc(likedReactions.createdAt), desc(publications.id))
      .limit(bounded + 1);

    const page = rows.slice(0, bounded);
    const last = page.at(-1);
    const items = await this.toItems(page, viewerId);
    return {
      items,
      nextCursor:
        rows.length > bounded && last?.likedAt
          ? encodeFeedTimeCursor(last.likedAt, last.id)
          : null,
    };
  }

  /**
   * Publications d'un compte pour la grille de son profil, comme Instagram :
   * épinglées d'abord (3 au plus), puis les plus récentes. Mêmes règles de
   * visibilité que le fil (profil privé, blocages, modération).
   */
  async listAuthored(
    userId: string,
    viewerId: string,
    limit: number,
    cursor?: string,
    media?: 'video' | 'image',
  ): Promise<FeedPage> {
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);
    const [target] = await this.db
      .select({
        privateAccount: users.privateAccount,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, userId));
    if (!target || target.deletedAt) {
      throw new NotFoundException('Profil introuvable.');
    }
    if (userId !== viewerId) {
      const [blockedRow] = await this.db
        .select({ blockerId: blocks.blockerId })
        .from(blocks)
        .where(
          or(
            and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, userId)),
            and(eq(blocks.blockerId, userId), eq(blocks.blockedId, viewerId)),
          ),
        )
        .limit(1);
      let allowed = !blockedRow;
      if (allowed && target.privateAccount) {
        const [follow] = await this.db
          .select({ followerId: follows.followerId })
          .from(follows)
          .where(
            and(
              eq(follows.followerId, viewerId),
              eq(follows.followingId, userId),
              eq(follows.status, 'accepted'),
            ),
          )
          .limit(1);
        allowed = Boolean(follow);
      }
      if (!allowed) {
        throw new ForbiddenException('Ce profil est privé.');
      }
    }

    const conditions = [
      eq(publications.authorId, userId),
      ...this.baseConditions(viewerId),
    ];
    // Onglets « Vidéo » / « Photo » de la grille : la publication doit
    // contenir au moins un média du type demandé.
    if (media === 'video' || media === 'image') {
      conditions.push(sql`exists (
        select 1 from ${publicationMedia}
        join ${mediaAssets} on ${mediaAssets.id} = ${publicationMedia.assetId}
        where ${publicationMedia.publicationId} = ${publications.id}
          and ${mediaAssets.kind} = ${media}
          and ${mediaAssets.deletedAt} is null
      )`);
    }
    if (cursor) {
      const decoded = decodeAuthoredCursor(cursor);
      // `coalesce` reproduit « épinglées d'abord » : les publications non
      // épinglées ont la valeur `-infinity` et viennent après toutes les
      // épinglées, sans sauter celles qui restent sur la page suivante.
      conditions.push(sql`(
        coalesce(${publications.pinnedAt}, '-infinity'::timestamptz),
        ${publications.createdAt},
        ${publications.id}
      ) < (
        ${decoded.pinnedAt?.toISOString() ?? '-infinity'}::timestamptz,
        ${decoded.createdAt.toISOString()}::timestamptz,
        ${decoded.id}
      )`);
    }
    const rows = await this.db
      .select({
        ...this.feedColumns(viewerId),
        pinnedAt: publications.pinnedAt,
      })
      .from(publications)
      .innerJoin(users, eq(users.id, publications.authorId))
      .leftJoin(
        publicationReactions,
        and(
          eq(publicationReactions.publicationId, publications.id),
          eq(publicationReactions.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationSaves,
        and(
          eq(publicationSaves.publicationId, publications.id),
          eq(publicationSaves.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationReposts,
        and(
          eq(publicationReposts.publicationId, publications.id),
          eq(publicationReposts.userId, viewerId),
        ),
      )
      .leftJoin(quotedPublications, quotedPublicationIdJoin())
      .leftJoin(
        quotedAuthors,
        eq(quotedAuthors.id, quotedPublications.authorId),
      )
      .where(and(...conditions))
      .orderBy(
        sql`${publications.pinnedAt} desc nulls last`,
        desc(publications.createdAt),
        desc(publications.id),
      )
      .limit(bounded + 1);

    const page = rows.slice(0, bounded);
    const last = page.at(-1);
    const items = await this.toItems(page, viewerId);
    const pinnedIds = new Set(
      page.filter((row) => row.pinnedAt).map((row) => row.id),
    );
    for (const item of items) {
      (item as FeedItem & { pinned?: boolean }).pinned = pinnedIds.has(item.id);
    }
    return {
      items,
      nextCursor:
        rows.length > bounded && last
          ? encodeAuthoredCursor({
              pinnedAt: last.pinnedAt,
              createdAt: last.createdAt,
              id: last.id,
            })
          : null,
    };
  }

  async listReposts(
    userId: string,
    viewerId: string,
    limit: number,
    cursor?: string,
  ): Promise<FeedPage> {
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);
    const [target] = await this.db
      .select({
        privateAccount: users.privateAccount,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, userId));
    if (!target || target.deletedAt) {
      throw new NotFoundException('Profil introuvable.');
    }
    if (userId !== viewerId) {
      const [blockedRow] = await this.db
        .select({ blockerId: blocks.blockerId })
        .from(blocks)
        .where(
          or(
            and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, userId)),
            and(eq(blocks.blockerId, userId), eq(blocks.blockedId, viewerId)),
          ),
        )
        .limit(1);
      let allowed = !blockedRow;
      if (allowed && target.privateAccount) {
        const [follow] = await this.db
          .select({ followerId: follows.followerId })
          .from(follows)
          .where(
            and(
              eq(follows.followerId, viewerId),
              eq(follows.followingId, userId),
              eq(follows.status, 'accepted'),
            ),
          )
          .limit(1);
        allowed = Boolean(follow);
      }
      if (!allowed) {
        throw new ForbiddenException('Ce profil est privé.');
      }
    }

    const conditions = [
      eq(profileReposts.userId, userId),
      ...this.baseConditions(viewerId),
    ];
    if (cursor) {
      const decoded = decodeFeedTimeCursor(cursor);
      conditions.push(
        sql`(${profileReposts.createdAt}, ${publications.id}) < (${decoded.createdAt.toISOString()}::timestamptz, ${decoded.id})`,
      );
    }

    const rows = await this.db
      .select({
        ...this.feedColumns(viewerId),
        repostedAt: profileReposts.createdAt,
      })
      .from(profileReposts)
      .innerJoin(
        publications,
        eq(publications.id, profileReposts.publicationId),
      )
      .innerJoin(users, eq(users.id, publications.authorId))
      .leftJoin(
        publicationReactions,
        and(
          eq(publicationReactions.publicationId, publications.id),
          eq(publicationReactions.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationSaves,
        and(
          eq(publicationSaves.publicationId, publications.id),
          eq(publicationSaves.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationReposts,
        and(
          eq(publicationReposts.publicationId, publications.id),
          eq(publicationReposts.userId, viewerId),
        ),
      )
      .leftJoin(quotedPublications, quotedPublicationIdJoin())
      .leftJoin(
        quotedAuthors,
        eq(quotedAuthors.id, quotedPublications.authorId),
      )
      .where(and(...conditions))
      .orderBy(desc(profileReposts.createdAt), desc(publications.id))
      .limit(bounded + 1);

    const page = rows.slice(0, bounded);
    const last = page.at(-1);
    const items = await this.toItems(page, viewerId);
    // Comme dans le fil, chaque republication porte l'auteur du repost.
    const reposters = await this.authorCards([userId]);
    const reposter = reposters.get(userId) ?? null;
    for (const item of items) {
      item.repostedBy = reposter;
    }
    return {
      items,
      nextCursor:
        rows.length > bounded && last?.repostedAt
          ? encodeFeedTimeCursor(last.repostedAt, last.id)
          : null,
    };
  }

  /** Cartes auteurs pour l'attribution « a republié ». */
  private async authorCards(ids: string[]): Promise<Map<string, AuthorCard>> {
    const result = new Map<string, AuthorCard>();
    if (ids.length === 0) {
      return result;
    }
    const rows = await this.db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        verified: users.verified,
      })
      .from(users)
      .where(inArray(users.id, ids));
    for (const row of rows) {
      result.set(row.id, { ...row });
    }
    return result;
  }

  /**
   * Pour toi / Local : classement puis session figée.
   *
   * Sans curseur, une session est construite (classement + exploration +
   * diversité) puis la première page est servie. Avec curseur, on relit l'ordre
   * figé : aucune ligne ne peut être sautée ni répétée par une interaction
   * survenue entre deux pages.
   */
  private async listRanked(
    viewerId: string,
    tab: Exclude<FeedTab, 'following'>,
    limit: number,
    cursor?: string,
    format?: FeedFormat,
    city?: string | null,
  ): Promise<FeedPage> {
    if (cursor) {
      const { sessionId, offset } = decodeSessionCursor(cursor);
      const [session] = await this.db
        .select()
        .from(feedSessions)
        .where(
          and(
            eq(feedSessions.id, sessionId),
            eq(feedSessions.userId, viewerId),
          ),
        );
      if (!session || session.expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException(
          'Session de fil expirée. Recharge le fil.',
        );
      }
      const sessionCity = tab === 'local' ? (city ?? null) : null;
      if (
        session.tab !== tab ||
        session.format !== (format ?? null) ||
        session.city !== sessionCity
      ) {
        throw new BadRequestException(
          'Curseur incompatible avec le fil demandé.',
        );
      }
      if (offset > session.publicationIds.length) {
        throw new BadRequestException('Curseur de fil invalide.');
      }
      // Une publication écartée (« Pas intéressé », supprimée, retirée par la
      // modération) entre deux pages est filtrée à l'hydratation : on complète
      // avec les identifiants suivants de la session pour rendre une page
      // pleine, plutôt que de laisser un trou.
      let cursorOffset = offset;
      let items: FeedItem[] = [];
      while (
        items.length < limit &&
        cursorOffset < session.publicationIds.length
      ) {
        const chunk = session.publicationIds.slice(
          cursorOffset,
          cursorOffset + limit,
        );
        cursorOffset += chunk.length;
        items = [
          ...items,
          ...(await this.hydrate(chunk, viewerId, {
            tab,
            format,
            city: sessionCity,
          })),
        ];
      }
      return {
        items: items.slice(0, limit),
        nextCursor:
          cursorOffset < session.publicationIds.length
            ? encodeSessionCursor(session.id, cursorOffset)
            : null,
      };
    }

    const conditions = this.baseConditions(viewerId);
    if (tab === 'local') {
      conditions.push(eq(users.city, city!));
    } else {
      // « Pour toi » est un fil de découverte : ni ce qui vient d'être vu, ni
      // les publications du lecteur lui-même — comme Facebook et Instagram.
      // Les siennes reviennent en tête du fil juste après la publication,
      // insérées côté client (cf. `insertOwnPublication`).
      conditions.push(this.ownPostsExclusion(viewerId));
      // « Pour toi » ne resert pas ce qui vient d'être vu : le fil doit avancer.
      // Les Reels gardent une fenêtre bien plus courte : une session ne doit
      // pas se vider en quelques swipes, mais une vidéo ne doit pas revenir
      // dans la foulée.
      const seenInterval =
        format === 'video'
          ? sql`${REELS_SEEN_WINDOW_MINUTES} * interval '1 minute'`
          : sql`${SEEN_WINDOW_HOURS} * interval '1 hour'`;
      conditions.push(
        sql`not exists (
          select 1 from publication_views v
          where v.publication_id = ${publications.id}
            and v.user_id = ${viewerId}
            and v.viewed_at > now() - (${seenInterval})
        )`,
      );
    }
    if (format) {
      conditions.push(...this.formatConditions(format));
    }
    // Candidate generation : récentes ou déjà performantes uniquement.
    conditions.push(
      sql`(${publications.createdAt} > now() - ${FEED_CANDIDATE_WINDOW_DAYS} * interval '1 day' or ${publications.hotScore} >= ${FEED_CANDIDATE_HOT_FLOOR})`,
    );

    // Graine stable par construction : deux sessions ne mélangent pas les mêmes
    // contenus, mais une session donnée reste reproductible.
    const seed = crypto.randomUUID();

    const rankedRows = await this.db
      .select({ id: publications.id, authorId: publications.authorId })
      .from(publications)
      .innerJoin(users, eq(users.id, publications.authorId))
      .where(and(...conditions))
      .orderBy(
        sql`${this.rankExpression(viewerId)} desc`,
        desc(publications.id),
      )
      .limit(FEED_SESSION_SIZE);

    const explorationRows = await this.db
      .select({ id: publications.id, authorId: publications.authorId })
      .from(publications)
      .innerJoin(users, eq(users.id, publications.authorId))
      .where(and(...conditions, sql`not (${this.followsAuthor(viewerId)})`))
      // Exploration déterministe : l'ordre dépend de la session, pas du hasard
      // de `random()`, sinon deux lectures de la même page divergeraient.
      .orderBy(sql`md5(${publications.id} || ${seed})`)
      .limit(FEED_EXPLORATION_SIZE);

    const order = buildSessionOrder(
      rankedRows as RankedCandidate[],
      explorationRows as RankedCandidate[],
    );
    // Repli « inventaire déjà vu », comme Facebook : la fenêtre « déjà vu »
    // est une préférence de classement, pas un filtre absolu. Quand il n'y a
    // plus rien de neuf à montrer, le fil resert ce qui a déjà été vu plutôt
    // que de mourir sur une liste vide — et les vraies nouveautés viendront
    // s'insérer ensuite, au fil du scroll et des actualisations.
    let finalOrder = order;
    if (finalOrder.length === 0) {
      // Le repli non plus ne resert pas les publications du lecteur : « Pour
      // toi » est un fil de découverte, pas un journal de ses propres posts —
      // ceux-ci reviennent en tête du fil juste après la publication (insérés
      // côté client, comme Facebook).
      const fallbackConditions = this.baseConditions(viewerId);
      if (tab === 'local') {
        fallbackConditions.push(eq(users.city, city!));
      } else {
        // Le repli non plus ne resert pas les publications du lecteur.
        fallbackConditions.push(this.ownPostsExclusion(viewerId));
      }
      if (format) {
        fallbackConditions.push(...this.formatConditions(format));
      }
      const fallbackRows = await this.db
        .select({ id: publications.id })
        .from(publications)
        .innerJoin(users, eq(users.id, publications.authorId))
        .where(and(...fallbackConditions))
        .orderBy(desc(publications.createdAt), desc(publications.id))
        .limit(FEED_SESSION_SIZE);
      finalOrder = fallbackRows.map((row) => row.id);
    }
    if (finalOrder.length === 0) {
      return { items: [], nextCursor: null };
    }

    const [session] = await this.db
      .insert(feedSessions)
      .values({
        userId: viewerId,
        tab,
        format: format ?? null,
        city: tab === 'local' ? (city ?? null) : null,
        publicationIds: finalOrder,
        expiresAt: new Date(Date.now() + FEED_SESSION_TTL_MS),
      })
      .returning({ id: feedSessions.id });

    const pageIds = finalOrder.slice(0, limit);
    return {
      items: await this.hydrate(pageIds, viewerId, {
        tab,
        format,
        city: tab === 'local' ? (city ?? null) : null,
      }),
      nextCursor:
        finalOrder.length > limit && session
          ? encodeSessionCursor(session.id, limit)
          : null,
    };
  }

  /** Charge les publications d'une page dans l'ordre demandé. */
  private async hydrate(
    ids: string[],
    viewerId: string,
    scope?: {
      tab: Exclude<FeedTab, 'following'>;
      format?: FeedFormat;
      city: string | null;
    },
  ): Promise<FeedItem[]> {
    if (ids.length === 0) {
      return [];
    }
    const conditions = [...this.baseConditions(viewerId)];
    if (scope?.format) {
      conditions.push(...this.formatConditions(scope.format));
    }
    if (scope?.tab === 'local') {
      conditions.push(eq(users.city, scope.city!));
    }
    const rows = await this.db
      .select(this.feedColumns(viewerId))
      .from(publications)
      .innerJoin(users, eq(users.id, publications.authorId))
      .leftJoin(
        publicationReactions,
        and(
          eq(publicationReactions.publicationId, publications.id),
          eq(publicationReactions.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationSaves,
        and(
          eq(publicationSaves.publicationId, publications.id),
          eq(publicationSaves.userId, viewerId),
        ),
      )
      .leftJoin(
        publicationReposts,
        and(
          eq(publicationReposts.publicationId, publications.id),
          eq(publicationReposts.userId, viewerId),
        ),
      )
      .leftJoin(quotedPublications, quotedPublicationIdJoin())
      .leftJoin(
        quotedAuthors,
        eq(quotedAuthors.id, quotedPublications.authorId),
      )
      .where(
        and(
          inArray(publications.id, ids),
          // Une publication retirée ou supprimée entre deux pages disparaît,
          // même si son identifiant était figé dans la session.
          ...conditions,
        ),
      );

    const byId = new Map(rows.map((row) => [row.id, row]));
    const ordered = ids
      .map((id) => byId.get(id))
      .filter((row): row is PublicationRow => row !== undefined);
    return this.toItems(ordered, viewerId, { why: true });
  }

  /** Colonnes communes aux deux chemins. */
  private feedColumns(viewerId: string) {
    return {
      id: publications.id,
      kind: publications.kind,
      format: publications.format,
      caption: publications.caption,
      textBackground: publications.textBackground,
      textPages: publications.textPages,
      textPageStyles: publications.textPageStyles,
      textFont: publications.textFont,
      textAlign: publications.textAlign,
      textColor: publications.textColor,
      textTitle: publications.textTitle,
      textSize: publications.textSize,
      location: publications.location,
      linkPreview: publications.linkPreview,
      mediaFilter: publications.mediaFilter,
      mediaFilterIntensity: publications.mediaFilterIntensity,
      visibility: publications.visibility,
      commentsDisabled: publications.commentsDisabled,
      hideLikeCount: publications.hideLikeCount,
      authorId: publications.authorId,
      createdAt: publications.createdAt,
      editedAt: publications.editedAt,
      author: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        verified: users.verified,
      },
      authorPrivateAccount: users.privateAccount,
      likeCount: publications.likeCount,
      commentCount: publications.commentCount,
      repostCount: publications.repostCount,
      saveCount: publications.saveCount,
      shareCount: publications.shareCount,
      viewCount: publications.viewCount,
      reaction: publicationReactions.kind,
      followingAuthor: this.followsAuthor(viewerId),
      reactedToAuthor: this.reactedToAuthor(viewerId),
      commentedOnAuthor: this.commentedOnAuthor(viewerId),
      hotScore: publications.hotScore,
      saved: publicationSaves.userId,
      reposted: publicationReposts.userId,
      quotedId: publications.quotedPublicationId,
      quotedVisibleId: sql<
        string | null
      >`case when (${quotedPublicationVisibility(viewerId)}) then ${quotedPublications.id} else null end`,
      quotedCaption: quotedPublications.caption,
      quotedAuthorUsername: quotedAuthors.username,
      quotedAuthorDisplayName: quotedAuthors.displayName,
    };
  }

  /** Conditions d'autorisation communes à tous les onglets. */
  private baseConditions(viewerId: string) {
    return [
      ...visiblePublicationConditions(viewerId),
      this.feedbackCondition(viewerId),
    ];
  }

  /**
   * Les publications du lecteur ne sont jamais candidates dans ses fils de
   * découverte (« Pour toi », « Local ») : on n'y croise pas ses propres
   * posts, comme sur Facebook et Instagram.
   */
  private ownPostsExclusion(viewerId: string) {
    return sql`${publications.authorId} <> ${viewerId}`;
  }

  /**
   * Filtre de format du fil (`?format=`), plus la règle des Reels.
   *
   * Le pager plein écran ne sait monter qu'une vidéo unique : il écarte un
   * carrousel, et il attend une vidéo verticale. Quand le serveur lui envoyait
   * des carrousels et des vidéos paysage, ses pages se vidaient — ce qui
   * relançait le chargement en boucle et pouvait laisser l'onglet vide.
   *
   * Une publication dont les dimensions sont inconnues reste servie : le
   * client la traite comme verticale (même règle que `isVideoPost`).
   */
  private formatConditions(format: FeedFormat): SQL[] {
    const conditions: SQL[] = [eq(publications.format, format)];
    if (format !== 'video') {
      return conditions;
    }
    conditions.push(sql`(
      (
        select count(*)
        from publication_media pm
        join media_assets ma on ma.id = pm.asset_id
        where pm.publication_id = ${publications.id}
          and ma.deleted_at is null
      ) = 1
      and exists (
        select 1
        from publication_media pm
        join media_assets ma on ma.id = pm.asset_id
        where pm.publication_id = ${publications.id}
          and ma.kind = 'video'
          and ma.deleted_at is null
          and (
            ma.width is null
            or ma.height is null
            or ma.width < ma.height
          )
      )
    )`);
    return conditions;
  }

  /**
   * Contenus écartés par le visiteur : « Pas intéressé » sur une publication
   * ou masquage d'un auteur. Partagé entre le query builder et la requête
   * brute de l'onglet Abonnements.
   */
  private feedbackCondition(viewerId: string) {
    return sql`not exists (
      select 1 from content_feedback cf
      where cf.user_id = ${viewerId}
        and (
          (cf.target_type = 'publication' and cf.target_id = ${publications.id})
          or (cf.target_type = 'author' and cf.target_id = ${publications.authorId})
        )
    )`;
  }

  private followsAuthor(viewerId: string) {
    return sql`exists (
      select 1 from follows f
      where f.follower_id = ${viewerId}
        and f.following_id = ${publications.authorId}
        and f.status = 'accepted'
    )`;
  }

  /** Le visiteur a réagi à une publication de cet auteur sur 30 jours. */
  private reactedToAuthor(viewerId: string) {
    return sql`exists (
      select 1
      from publication_reactions r
      inner join publications pr on pr.id = r.publication_id
      where r.user_id = ${viewerId}
        and pr.author_id = ${publications.authorId}
        and pr.created_at > now() - interval '30 days'
    )`;
  }

  /** Le visiteur a commenté une publication de cet auteur sur 30 jours. */
  private commentedOnAuthor(viewerId: string) {
    return sql`exists (
      select 1
      from comments c
      inner join publications pc on pc.id = c.publication_id
      where c.author_id = ${viewerId}
        and pc.author_id = ${publications.authorId}
        and c.created_at > now() - interval '30 days'
    )`;
  }

  /**
   * Score de classement effectif : portée matérialisée × affinité.
   *
   * L'affinité est une somme bornée de signaux explicites (abonnement, réaction
   * récente à cet auteur, commentaire récent). Elle ne peut pas noyer la
   * fraîcheur : son coefficient maximal est de 1,6, appliqué au score déjà
   * amorti par l'âge.
   */
  private rankExpression(viewerId: string) {
    const affinity = sql`(
      1
      + case when ${this.followsAuthor(viewerId)} then 0.6 else 0 end
      + case when ${this.reactedToAuthor(viewerId)} then 0.25 else 0 end
      + case when ${this.commentedOnAuthor(viewerId)} then 0.15 else 0 end
    )`;
    return sql`${publications.hotScore} * ${affinity}`;
  }

  /** Hydrate les URLs de médias et rend les éléments de fil. */
  private async toItems(
    rows: PublicationRow[],
    viewerId: string,
    options: { why?: boolean } = {},
  ): Promise<FeedItem[]> {
    if (rows.length === 0) {
      return [];
    }
    // Une citation copie les assets de son originale. Si celle-ci n'est plus
    // visible, ni son attribution ni ses médias ne sont renvoyés. Sinon ses
    // médias restent signés : leur lecture doit pouvoir être révoquée ensuite.
    const readableRows = rows.filter(
      (row) => !row.quotedId || row.quotedVisibleId,
    );
    const access = new Map<string, MediaAccess>(
      readableRows.map((row) => [
        row.id,
        !row.quotedId &&
        isPubliclyCacheable({
          visibility: row.visibility,
          // Le fil exclut déjà `flagged` et `removed` : ce qui passe est
          // `pending` ou `approved`.
          moderationStatus: 'pending',
          deleted: false,
          authorPrivateAccount: row.authorPrivateAccount,
        })
          ? 'public'
          : 'signed',
      ]),
    );
    const [media, likers] = await Promise.all([
      loadPublicationMedia(
        this.db,
        readableRows.map((row) => row.id),
        this.storage.isConfigured() ? this.storage : null,
        (publicationId) => access.get(publicationId) ?? 'signed',
      ),
      loadLikedByFollowed(
        this.db,
        rows
          .filter(
            (row) =>
              row.likeCount > 0 &&
              (!row.hideLikeCount || viewerId === row.authorId),
          )
          .map((row) => row.id),
        viewerId,
      ),
    ]);

    // Pistes musicales de la page, en une requête : aucune jointure ajoutée aux
    // requêtes de classement (leur plan d'exécution reste celui qui est réglé).
    const soundsByPublication = await this.sounds.hydrateForPublications(
      rows.map((row) => row.id),
    );

    return rows.map((row) => ({
      id: row.id,
      media:
        row.quotedId && !row.quotedVisibleId ? [] : (media.get(row.id) ?? []),
      kind: row.kind,
      format: row.format,
      caption: row.caption,
      textBackground: row.textBackground,
      pages: row.textPages,
      pageStyles: row.textPageStyles,
      textFont: row.textFont,
      textAlign: row.textAlign,
      textColor: row.textColor,
      textTitle: row.textTitle,
      textSize: row.textSize,
      location: row.location,
      linkPreview: row.linkPreview,
      mediaFilter: row.mediaFilter,
      mediaFilterIntensity: row.mediaFilterIntensity ?? 100,
      sound: soundsByPublication.get(row.id)?.sound ?? null,
      soundStartMs: soundsByPublication.get(row.id)?.startMs ?? 0,
      visibility: row.visibility,
      commentsDisabled: row.commentsDisabled,
      hideLikeCount: row.hideLikeCount,
      createdAt: row.createdAt,
      editedAt: row.editedAt ?? null,
      author: { ...row.author } as AuthorCard,
      counters: {
        // Nombre masqué par l'auteur : seul l'auteur le voit.
        likes:
          row.hideLikeCount && viewerId !== row.authorId ? 0 : row.likeCount,
        comments: row.commentCount,
        reposts: row.repostCount,
        saves: row.saveCount,
        shares: row.shareCount,
        views: row.viewCount,
      },
      viewer: {
        reaction: row.reaction ?? null,
        saved: Boolean(row.saved),
        reposted: Boolean(row.reposted),
        followingAuthor: Boolean(row.followingAuthor),
      },
      quoted:
        row.quotedVisibleId && row.quotedAuthorDisplayName !== null
          ? {
              id: row.quotedVisibleId,
              authorUsername: row.quotedAuthorUsername ?? '',
              authorDisplayName: row.quotedAuthorDisplayName,
              caption: row.quotedCaption,
            }
          : null,
      likedBy: likers.get(row.id) ?? null,
      // Raisons du classement, façon « Why you're seeing this post » :
      // signaux d'affinité d'abord, « populaire » en appoint.
      ...(options.why
        ? {
            why: [
              ...(row.followingAuthor ? (['following'] as const) : []),
              ...(row.reactedToAuthor ? (['reacted'] as const) : []),
              ...(row.commentedOnAuthor ? (['commented'] as const) : []),
              ...(row.hotScore >= FEED_WHY_POPULAR_SCORE
                ? (['popular'] as const)
                : []),
            ] as FeedWhyReason[],
          }
        : {}),
    }));
  }
}
