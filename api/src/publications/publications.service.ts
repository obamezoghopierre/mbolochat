import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
  type Column,
  type SQL,
} from 'drizzle-orm';
import { extractHashtags, extractMentions } from '../common/social-tags.js';
import { syncPublicationTopics } from './publication-topics.js';
import {
  actionForView,
  recordInterest,
  type InterestAction,
} from './user-interests.js';
import { computeHotScore, hotScoreSql } from '../feed/hot-score.js';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  commentDislikes,
  commentLikes,
  commentReactions,
  comments,
  commentSessions,
  follows,
  hashtags,
  mediaAssets,
  mediaJobs,
  publicationMedia,
  publicationReactions,
  publicationReposts,
  publicationSaves,
  publicationViews,
  publications,
  sounds,
  userSocialSettings,
  users,
  type MediaAdjustments,
  type MediaCrop,
  type TextPageStyle,
  type TextSlideContent,
} from '../db/schema.js';
import { FollowsService } from '../follows/follows.service.js';
import { ModerationService } from '../moderation/moderation.service.js';
import {
  enqueueOrphanAssetCleanup,
  enqueuePublicationCleanup,
} from '../social-media/media-cleanup.js';
import { ObjectStorageService } from '../social-media/object-storage.service.js';
import { SocialNotificationsService } from '../social-notifications/social-notifications.service.js';
import { SoundsService } from '../sounds/sounds.service.js';
import {
  canInteract,
  canViewPublication,
  canViewQuotedOriginal,
  isPubliclyCacheable,
  type SocialViewer,
} from '../users/visibility.js';
import type {
  CommentReactionKind,
  CreateCommentDto,
  ReactDto,
  RecordViewDto,
} from './dto/interactions.dto.js';
import {
  COMMENT_REACTION_KINDS,
  MAX_WATCH_MS,
} from './dto/interactions.dto.js';
import {
  DEFAULT_ROTATION,
  MAX_CAROUSEL_SLIDES,
  normalizeMediaEdit,
  pristineMediaEdit,
  type MediaEdit,
  type MediaEditDto,
  type TextSlideContentDto,
} from './dto/media-edit.dto.js';
import {
  loadPublicationMedia,
  type PublicationMediaView,
} from './publication-media.js';
import { PublicationEvents } from './publication-events.js';
import { loadLikedByFollowed } from '../social/liked-by.js';
import {
  visibleCommentAuthorCondition,
  visibleCommentCondition,
} from '../social/comment-visibility.js';
import {
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  type CreatePublicationDto,
  type TextPageStyleDto,
} from './dto/create-publication.dto.js';
import type { UpdatePublicationDto } from './dto/update-publication.dto.js';
import { previewForText, type LinkPreviewMeta } from './link-preview.js';
import {
  COMMENT_SESSION_TTL_MS,
  decodeCommentSessionCursor,
  encodeCommentSessionCursor,
} from './comment-session.js';

/** Borne anti-spam : au-delà, les mentions suivantes ne notifient pas. */
const MAX_MENTIONS_PER_PUBLICATION = 20;
/** Publications épinglées en tête de profil. */
export const MAX_PINNED_PUBLICATIONS = 3;

/** Carte d'auteur réduite au strict public : aucune donnée personnelle. */
export interface AuthorCard {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
  /** Présent sur les commentaires : état du graphe social avec le lecteur. */
  following?: boolean;
  followedBy?: boolean;
}

export interface PublicationView {
  id: string;
  /** Médias attachés, dans l'ordre du carrousel. */
  media: PublicationMediaView[];
  /**
   * Son de la publication (vidéo uniquement) : titre de la bibliothèque et
   * nombre d'utilisations. `null` pour une photo ou un post texte.
   */
  sound?: { id: string; title: string; usageCount: number } | null;
  kind: 'post' | 'reel';
  format: 'text' | 'image' | 'carousel' | 'video';
  caption: string | null;
  /** Fond choisi pour un post texte, `null` = dégradé par défaut. */
  textBackground?: string | null;
  /** Pages d'un post texte multi-cartes, `null` pour une publication classique. */
  pages?: string[] | null;
  /** Style par page (fond/couleur), aligné sur `pages`, `null` = défaut. */
  pageStyles?: Array<TextPageStyle | null> | null;
  /** Police choisie pour un post texte, `null` = police système. */
  textFont?: string | null;
  /** Alignement d'un post texte (`left`/`center`/`right`), `null` = centré. */
  textAlign?: string | null;
  /** Couleur du texte d'un post texte, `null` = couleur du thème. */
  textColor?: string | null;
  /** Titre facultatif d'un post texte, `null` = déduit de la première ligne. */
  textTitle?: string | null;
  /** Taille manuelle d'un post texte (points), `null` = auto-ajustement. */
  textSize?: number | null;
  /** Lieu facultatif d'un post texte, `null` = pas de localisation. */
  location?: string | null;
  /** Aperçu OG du premier lien du texte, `null` = pas de lien exploitable. */
  linkPreview?: LinkPreviewMeta | null;
  /** Filtre visuel choisi pour une publication média, `null` = brut. */
  mediaFilter?: string | null;
  /** Intensité du filtre en pourcentage (0–100), 100 = rendu du catalogue. */
  mediaFilterIntensity?: number;
  visibility: 'public' | 'followers' | 'private';
  /** Options de l'auteur : commentaires coupés, nombre de J'aime masqué. */
  commentsDisabled?: boolean;
  hideLikeCount?: boolean;
  /** Épinglée en tête du profil de l'auteur. */
  pinned?: boolean;
  createdAt: Date;
  /** Dernière retouche du texte par l'auteur, `null` = jamais modifiée. */
  editedAt?: Date | null;
  author: AuthorCard;
  counters: {
    likes: number;
    comments: number;
    reposts: number;
    saves: number;
    shares: number;
    views: number;
  };
  viewer: {
    /** Réaction du visiteur, `null` s'il n'a pas réagi. */
    reaction: 'like' | 'love' | 'fire' | 'clap' | null;
    /** Le visiteur a enregistré la publication. */
    saved?: boolean;
    /** Le visiteur a republié la publication. */
    reposted?: boolean;
  };
  /**
   * Publication citée (« Citer »), résumé pour l'attribution « a republié ».
   * `null` pour une publication classique ; absent si l'originale a été
   * supprimée (`quoted_publication_id` passe à `null` en base).
   */
  quoted?: {
    id: string;
    authorUsername: string;
    authorDisplayName: string;
    caption: string | null;
  } | null;
  /**
   * « Aimé par X et N autres » : compte suivi par le visiteur qui a réagi le
   * plus récemment, `null` si aucun (cf. `loadLikedByFollowed`).
   */
  likedBy?: AuthorCard | null;
}

export interface CommentView {
  id: string;
  publicationId: string;
  parentId: string | null;
  kind: 'text' | 'audio' | 'image' | 'sticker';
  body: string;
  /** Pièce jointe : média (photo/vocal) résolu en URL, ou sticker de catalogue. */
  attachment: {
    kind: 'image' | 'audio' | 'sticker';
    url: string | null;
    mime: string | null;
    durationMs: number | null;
    width: number | null;
    height: number | null;
    stickerRef: string | null;
    /** Note vocale jointe en légende (photo/sticker), URL signée. */
    voice: {
      url: string | null;
      mime: string;
      durationMs: number | null;
    } | null;
  } | null;
  createdAt: Date;
  author: AuthorCard;
  likeCount: number;
  /** Nombre de réponses directes, maintenu par le serveur. */
  replyCount: number;
  /** Le visiteur a aimé ce commentaire. */
  viewerLiked: boolean;
  /** Le visiteur a marqué ce commentaire « Je n'aime pas ». */
  viewerDisliked: boolean;
  /** Nombre de « Je n'aime pas ». */
  dislikeCount: number;
  /** Pertinence : likes − dislikes, plancher à 0. Sert au classement. */
  score: number;
  /** Épinglé par l'auteur de la publication (toujours un commentaire racine). */
  pinned: boolean;
  /** Réactions emoji agrégées, triées par kind pour une sortie stable. */
  reactions: { kind: CommentReactionKind; count: number }[];
  /** Réaction emoji du visiteur, `null` s'il n'a pas réagi. */
  viewerReaction: CommentReactionKind | null;
}

/** Compteurs « courant » d'un commentaire : likes − dislikes, plancher à 0. */
function commentScoreSql() {
  const dislikes = sql<number>`(
    select count(*)::int from ${commentDislikes}
    where ${commentDislikes.commentId} = ${comments.id}
  )`;
  return {
    dislikes,
    score: sql<number>`greatest(${comments.likeCount} - ${dislikes}, 0)`,
  };
}

/** État du graphe social entre le lecteur et l'auteur d'un commentaire. */
function followStateSql(viewerId: string, authorId: SQL | Column) {
  return {
    following: sql<boolean>`exists (
      select 1 from ${follows}
      where ${follows.followerId} = ${viewerId}
        and ${follows.followingId} = ${authorId}
        and ${follows.status} = 'accepted'
    )`,
    followedBy: sql<boolean>`exists (
      select 1 from ${follows}
      where ${follows.followerId} = ${authorId}
        and ${follows.followingId} = ${viewerId}
        and ${follows.status} = 'accepted'
    )`,
  };
}

function encodeCommentCursor(
  sort: CommentSort,
  score: number,
  createdAtText: string,
  id: string,
): string {
  return Buffer.from(
    `${sort}|${score}|${createdAtText}|${id}`,
    'utf8',
  ).toString('base64url');
}

function decodeCommentCursor(cursor: string): {
  sort: CommentSort;
  score: number;
  createdAtText: string;
  id: string;
} {
  const parts = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  if (parts.length !== 4) {
    throw new BadRequestException('Curseur invalide.');
  }
  const [sort, scoreText, createdAtText, id] = parts;
  const score = Number(scoreText);
  if (
    (sort !== 'top' && sort !== 'recent') ||
    !Number.isInteger(score) ||
    !id ||
    Number.isNaN(new Date(createdAtText).getTime())
  ) {
    throw new BadRequestException('Curseur invalide.');
  }
  return { sort, score, createdAtText, id };
}

export interface CommentPage {
  /** Commentaires épinglés par l'auteur de la publication (racines uniquement). */
  pinned: CommentView[];
  items: CommentView[];
  nextCursor: string | null;
}

/** Tri des commentaires : pertinence (défaut) ou plus récents d'abord. */
export type CommentSort = 'top' | 'recent';

/** Nombre maximal de commentaires épinglés renvoyés en tête de fil. */
const MAX_PINNED_COMMENTS = 3;

/** Ordre d'affichage stable des réactions emoji dans la vue. */
const COMMENT_REACTION_ORDER = COMMENT_REACTION_KINDS;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
/** Valeur par défaut des listes de commentaires, partagée avec le contrôleur. */
export const COMMENT_LIST_DEFAULT_LIMIT = DEFAULT_LIMIT;

type PublicationRow = typeof publications.$inferSelect;
type PublicationCommentNotification = NonNullable<
  Awaited<ReturnType<SocialNotificationsService['create']>>
>;

/** Plafond du décalage de départ d'une piste musicale (10 minutes). */
const MAX_SOUND_START_MS = 10 * 60 * 1000;

/**
 * Durée maximale d'une vidéo publiée, en millisecondes.
 *
 * C'est l'autorité : la caméra borne déjà l'enregistrement, mais la galerie
 * peut fournir n'importe quel fichier. Sans ce contrôle, un clip de dix
 * minutes partirait au transcodage et serait servi en entier à chaque
 * lecture du fil. La valeur reprend la borne du compositeur (3 minutes) : un
 * reel du fil ne dépasse pas 60 s, mais un extrait importé garde une marge.
 */
const MAX_VIDEO_DURATION_MS = 3 * 60 * 1000;

/**
 * Couvertures acceptées : le poster automatique du worker ou une frame choisie
 * (`poster:3`). Le libellé sert d'identifiant de variante, jamais de clé de
 * stockage brute — voir `MediaVariant.label` au schéma.
 */
const POSTER_KEY_PATTERN = /^poster(?::[0-9]{1,3})?$/;

/**
 * Convertit le contenu DTO d'une diapositive texte en la forme stockée : les
 * clés absentes ou `null` sont omises (`TextSlideContent` n'a que des clés
 * optionnelles non nulles, comme `TextPageStyle`).
 */
function toTextSlideContent(dto: TextSlideContentDto): TextSlideContent {
  return {
    content: dto.content,
    ...(dto.background != null ? { background: dto.background } : {}),
    ...(dto.font != null ? { font: dto.font } : {}),
    ...(dto.align != null ? { align: dto.align } : {}),
    ...(dto.color != null ? { color: dto.color } : {}),
    ...(dto.size != null ? { size: dto.size } : {}),
  };
}

/**
 * Publications et interactions de base (ADR-0001, plan phase 1).
 *
 * Les règles de visibilité sont celles de `users/visibility.ts`. Les compteurs
 * sont incrémentés dans la même transaction que l'action et jamais lus depuis le
 * client. Toutes les créations clientes sont idempotentes par `clientId`.
 * Une publication peut porter une piste du catalogue musical (`soundId`).
 */
@Injectable()
export class PublicationsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly follows: FollowsService,
    private readonly notifications: SocialNotificationsService,
    private readonly moderation: ModerationService,
    private readonly storage: ObjectStorageService,
    private readonly events: PublicationEvents,
    private readonly sounds: SoundsService,
  ) {
    // Un post signalé n'a notifié personne à sa création : ses mentions
    // partent quand la modération le valide.
    this.moderation.onPublicationApproved((publicationId) =>
      this.notifyMentionsAfterApproval(publicationId),
    );
    // ModerationService notifie après commit : aucune dépendance circulaire
    // entre modération et publications. Le retrait ne contient que des ids.
    this.moderation.onCommentHidden(({ commentId, publicationId }) => {
      this.events.emitCommentDeleted(publicationId, commentId);
      return this.broadcastStats(publicationId);
    });
  }

  /**
   * Mentions d'une publication validée après revue : mêmes garde-fous qu'à
   * la création (visibilité, réglage « qui peut me mentionner », blocage).
   * La clé de déduplication évite tout doublon si le post avait déjà notifié
   * (masqué puis rétabli).
   */
  async notifyMentionsAfterApproval(publicationId: string): Promise<void> {
    const [row] = await this.db
      .select({
        authorId: publications.authorId,
        caption: publications.caption,
        textPages: publications.textPages,
        visibility: publications.visibility,
        moderationStatus: publications.moderationStatus,
        deletedAt: publications.deletedAt,
      })
      .from(publications)
      .where(eq(publications.id, publicationId));
    if (!row || row.deletedAt || row.moderationStatus !== 'approved') {
      return;
    }
    const pages = row.textPages ?? [];
    const text = pages.length > 0 ? pages.join('\n') : (row.caption ?? '');
    if (text.trim().length === 0) {
      return;
    }
    const created = await this.db.transaction((tx) =>
      this.applyPublicationMentions(
        tx,
        text,
        row.authorId,
        publicationId,
        row.visibility,
      ),
    );
    for (const notification of created) {
      await this.notifications.deliver(notification);
    }
  }

  async create(
    authorId: string,
    dto: CreatePublicationDto,
  ): Promise<PublicationView> {
    const assetIds = dto.assetIds ?? [];
    if (new Set(assetIds).size !== assetIds.length) {
      throw new BadRequestException('Média fourni deux fois.');
    }
    const quotedPublicationId = dto.quotedPublicationId?.trim() || null;
    if (quotedPublicationId && assetIds.length > 0) {
      throw new BadRequestException(
        'Une citation ne peut pas ajouter de média.',
      );
    }
    // Protocole unifié des carrousels mixtes : prioritaire sur
    // `assetIds`/`mediaEdits` quand il est fourni. Une citation reste une
    // copie : elle ne peut pas non plus recevoir de diapositives du client.
    const mediaSlides = dto.mediaSlides ?? null;
    // Le décorateur borne déjà la longueur ; le service tient la règle pour
    // toutes les entrées (appels internes, garde-fou si la validation change).
    if (mediaSlides && mediaSlides.length > MAX_CAROUSEL_SLIDES) {
      throw new BadRequestException(
        `Un carrousel ne peut pas dépasser ${MAX_CAROUSEL_SLIDES} diapositives.`,
      );
    }
    if (mediaSlides && quotedPublicationId) {
      throw new BadRequestException(
        'Une citation ne peut pas ajouter de média.',
      );
    }
    if (
      mediaSlides &&
      !mediaSlides.some((slide) => slide.slideKind === 'media')
    ) {
      throw new BadRequestException(
        'Un carrousel doit contenir au moins un média.',
      );
    }
    const mediaSlideAssetIds = mediaSlides
      ? mediaSlides
          .filter((slide) => slide.slideKind === 'media')
          .map((slide) => slide.assetId!)
      : null;
    if (
      mediaSlideAssetIds &&
      new Set(mediaSlideAssetIds).size !== mediaSlideAssetIds.length
    ) {
      throw new BadRequestException('Média fourni deux fois.');
    }
    const caption = (dto.caption ?? '').trim();
    // Pages d'un post texte multi-cartes : une seule page non vide reste une
    // publication classique (`caption` suffit), `textPages` n'est persisté
    // qu'à partir de deux pages. Le style de chaque page reste appairé à son
    // index **avant** le filtrage des pages vides, pour ne pas le décaler.
    const pagePairs = (dto.textPages ?? [])
      .map((page, index) => ({
        text: page.trim(),
        style: this.cleanPageStyle(dto.textPageStyles?.[index]),
      }))
      .filter((pair) => pair.text.length > 0);
    const storedPages =
      pagePairs.length > 1 ? pagePairs.map((pair) => pair.text) : [];
    const storedPageStyles = this.packPageStyles(
      storedPages.length > 0 ? pagePairs.map((pair) => pair.style) : [],
    );
    // Quand des pages sont fournies, la première fait office de légende
    // (recherche plein texte, extraits, citation) et `caption` est ignoré.
    // Conforme au DTO : dès que des pages sont fournies, `caption` est ignoré,
    // y compris quand une seule page est non vide (elle devient la légende).
    const pagesProvided = (dto.textPages?.length ?? 0) > 0;
    const effectiveCaption = pagesProvided
      ? (pagePairs[0]?.text ?? '')
      : caption;
    if (
      effectiveCaption.length === 0 &&
      assetIds.length === 0 &&
      !quotedPublicationId
    ) {
      throw new BadRequestException(
        'La légende ne peut pas être vide sans média.',
      );
    }
    // Une citation copie les médias de l'originale : la citation devient une
    // publication à part entière, visible selon sa propre visibilité. Seul un
    // contenu déjà public d'un compte public peut être cité, sinon la copie
    // exposerait un contenu `followers`/privé à un autre audience.
    let quoted: {
      id: string;
      authorId: string;
      assetIds: string[];
      slides: {
        assetId: string | null;
        slideKind: 'media' | 'text';
        textSlide: TextSlideContent | null;
        altText: string | null;
        text: string | null;
        textScale: number | null;
        textFont: string | null;
        textColor: string | null;
        textStyle: string | null;
        textAnimation: string | null;
        textEffect: string | null;
        textAlign: string | null;
        textX: number | null;
        textY: number | null;
        textRotation: number | null;
        textStartMs: number | null;
        textEndMs: number | null;
        textAnimationDurationMs: number | null;
        textAnimationLoop: boolean;
        crop: MediaCrop | null;
        rotation: number;
        adjustments: MediaAdjustments | null;
        mirrored: boolean;
      }[];
    } | null = null;
    if (quotedPublicationId) {
      const { row: original, facts } = await this.assertVisible(
        quotedPublicationId,
        authorId,
      );
      if (facts.blocked || original.deletedAt) {
        throw new NotFoundException('Publication introuvable.');
      }
      const [originalAuthor] = await this.db
        .select({ privateAccount: users.privateAccount })
        .from(users)
        .where(eq(users.id, original.authorId));
      if (
        original.visibility !== 'public' ||
        originalAuthor?.privateAccount === true
      ) {
        throw new BadRequestException(
          'Seule une publication publique peut être citée.',
        );
      }
      const mediaRows = await this.db
        .select({
          assetId: publicationMedia.assetId,
          slideKind: publicationMedia.slideKind,
          textSlide: publicationMedia.textSlide,
          altText: publicationMedia.altText,
          text: publicationMedia.text,
          textScale: publicationMedia.textScale,
          textFont: publicationMedia.textFont,
          textColor: publicationMedia.textColor,
          textStyle: publicationMedia.textStyle,
          textAnimation: publicationMedia.textAnimation,
          textEffect: publicationMedia.textEffect,
          textAlign: publicationMedia.textAlign,
          textX: publicationMedia.textX,
          textY: publicationMedia.textY,
          textRotation: publicationMedia.textRotation,
          textStartMs: publicationMedia.textStartMs,
          textEndMs: publicationMedia.textEndMs,
          textAnimationDurationMs: publicationMedia.textAnimationDurationMs,
          textAnimationLoop: publicationMedia.textAnimationLoop,
          crop: publicationMedia.crop,
          rotation: publicationMedia.rotation,
          adjustments: publicationMedia.adjustments,
          mirrored: publicationMedia.mirrored,
        })
        .from(publicationMedia)
        .where(eq(publicationMedia.publicationId, original.id))
        .orderBy(publicationMedia.position);
      quoted = {
        id: original.id,
        authorId: original.authorId,
        assetIds: mediaRows
          .map((media) => media.assetId)
          .filter((assetId): assetId is string => assetId !== null),
        slides: mediaRows,
      };
    }
    // Médias de la citation : ceux de l'originale, dans leur ordre. Sinon,
    // les assets des diapositives média quand `mediaSlides` est fourni, sinon
    // `assetIds` (protocole historique).
    const effectiveAssetIds = quoted
      ? quoted.assetIds
      : (mediaSlideAssetIds ?? assetIds);
    if (
      storedPages.length > 0 &&
      (effectiveAssetIds.length > 0 || quotedPublicationId)
    ) {
      throw new BadRequestException(
        'Un post multi-pages ne peut pas avoir de média ni être une citation.',
      );
    }
    const kind = quoted ? 'post' : (dto.kind ?? 'post');
    // Composition des médias (cadrage, rotation, texte alternatif) : la liste
    // est alignée sur `assetIds`. Une entrée absente = rendu brut. La
    // validation des bornes se fait ici, pas dans le décorateur, parce que
    // `x + w ≤ 1` compare deux champs entre eux.
    const mediaEdits = this.normalizeMediaEdits(
      // `mediaSlides` porte sa propre composition par diapositive : la liste
      // `mediaEdits` historique ne s'y applique pas et ne doit pas être
      // comptée contre les seuls assets.
      mediaSlides ? undefined : dto.mediaEdits,
      effectiveAssetIds.length,
    );
    // Couverture : réservée à une vidéo seule, et seulement si le libellé
    // désigne une variante réellement produite pour ce média. Sans ce
    // contrôle, un client pourrait pointer vers n'importe quelle clé.
    const posterKey = this.resolvePosterKey(
      dto.posterKey,
      effectiveAssetIds.length,
    );
    // Auto-flag : un contenu qui contient un mot bloqué part en revue humaine
    // au lieu d'être publié directement. Toutes les pages sont modérées.
    const moderationText =
      storedPages.length > 0 ? storedPages.join('\n') : effectiveCaption;
    const flagged =
      moderationText.length > 0
        ? await this.moderation.hasBlockedWord(moderationText)
        : false;

    let quoteNotification: Awaited<
      ReturnType<SocialNotificationsService['create']>
    > = null;
    let mentionNotifications: Awaited<
      ReturnType<SocialNotificationsService['create']>
    >[] = [];
    // Piste reprise par la publication, relue à la sortie : seul un rejeu
    // idempotent ne doit pas recomper un usage.
    let reusedSound: string | null = null;

    const inserted = await this.db.transaction(async (tx) => {
      const assets =
        effectiveAssetIds.length === 0
          ? []
          : await tx
              .select()
              .from(mediaAssets)
              .where(
                and(
                  inArray(mediaAssets.id, effectiveAssetIds),
                  // Une citation réutilise les assets de l'originale, qui
                  // appartiennent à un autre compte : pas de contrôle
                  // `ownerId`, seulement la disponibilité.
                  ...(quoted ? [] : [eq(mediaAssets.ownerId, authorId)]),
                  eq(mediaAssets.status, 'ready'),
                  isNull(mediaAssets.deletedAt),
                ),
              );
      if (assets.length !== effectiveAssetIds.length) {
        throw new BadRequestException('Média introuvable ou pas encore prêt.');
      }
      // Diapositives unifiées du carrousel : médias (asset + composition) ou
      // cartes texte, dans l'ordre du client — ou celui des diapositives de
      // l'originale pour une citation, composition comprise.
      const assetById = new Map(assets.map((asset) => [asset.id, asset]));
      type MediaSlideSpec = {
        kind: 'media';
        asset: (typeof assets)[number];
        edit: MediaEdit;
      };
      type SlideInsertSpec =
        MediaSlideSpec | { kind: 'text'; textSlide: TextSlideContent };
      const isMediaSpec = (spec: SlideInsertSpec): spec is MediaSlideSpec =>
        spec.kind === 'media';
      let slideSpecs: SlideInsertSpec[];
      if (quoted) {
        slideSpecs = quoted.slides.map((row) =>
          row.slideKind === 'text'
            ? { kind: 'text' as const, textSlide: row.textSlide! }
            : {
                kind: 'media' as const,
                asset: assetById.get(row.assetId!)!,
                edit: {
                  ...pristineMediaEdit(),
                  crop: row.crop,
                  rotation: row.rotation as MediaEdit['rotation'],
                  altText: row.altText,
                  text: row.text,
                  textScale: row.textScale,
                  textFont: row.textFont,
                  textColor: row.textColor,
                  textStyle: row.textStyle,
                  textAnimation: row.textAnimation,
                  textEffect: row.textEffect,
                  textAlign: row.textAlign,
                  textX: row.textX,
                  textY: row.textY,
                  textRotation: row.textRotation,
                  textStartMs: row.textStartMs,
                  textEndMs: row.textEndMs,
                  textAnimationDurationMs: row.textAnimationDurationMs,
                  textAnimationLoop: row.textAnimationLoop,
                  adjustments: row.adjustments,
                  mirrored: row.mirrored,
                },
              },
        );
      } else if (mediaSlides) {
        slideSpecs = mediaSlides.map((slide) => {
          if (slide.slideKind === 'text') {
            const content = slide.textSlide;
            if (!content) {
              throw new BadRequestException(
                'Le contenu de la diapositive texte est requis.',
              );
            }
            return {
              kind: 'text' as const,
              textSlide: toTextSlideContent(content),
            };
          }
          const normalized = normalizeMediaEdit(slide);
          if (!normalized.ok) {
            throw new BadRequestException(normalized.message);
          }
          return {
            kind: 'media' as const,
            asset: assetById.get(slide.assetId!)!,
            edit: normalized.value,
          };
        });
      } else {
        slideSpecs = effectiveAssetIds.map((assetId, position) => ({
          kind: 'media' as const,
          asset: assetById.get(assetId)!,
          edit: mediaEdits[position] ?? pristineMediaEdit(),
        }));
      }
      const mediaSpecs = slideSpecs.filter(isMediaSpec);
      const primaryAsset = mediaSpecs[0]?.asset ?? null;
      // Couverture personnalisée : réservée au média unique d'une vidéo,
      // comme `posterKey`. Résolue ici (dans la transaction) parce qu'elle
      // doit vérifier la propriété de l'asset référencé, contrairement au
      // simple format de `posterKey`. L'identifiant demandé est cherché sur
      // tous les médias (pas seulement le premier) pour que le garde
      // `slideCount !== 1` produise le bon message même sur un carrousel.
      const requestedCoverAssetId =
        mediaSpecs.find((spec) => spec.edit.coverAssetId)?.edit.coverAssetId ??
        null;
      const validatedCoverAssetId = await this.resolveCoverAssetId(
        tx,
        authorId,
        requestedCoverAssetId,
        primaryAsset?.kind,
        slideSpecs.length,
      );

      if (slideSpecs.length === 0 && effectiveCaption.length === 0) {
        throw new BadRequestException(
          'La légende ne peut pas être vide sans média.',
        );
      }
      // Carrousel façon Instagram : jusqu'à 10 photos et vidéos, mélangées
      // dans l'ordre choisi. Le son seul n'est jamais un média de publication.
      if (mediaSpecs.some((spec) => spec.asset.kind === 'audio')) {
        throw new BadRequestException('Le son seul n’est pas une publication.');
      }
      // Durée : la galerie peut fournir plus long que la caméra. Le worker a
      // déjà renseigné la durée réelle quand l'asset est `ready`.
      const tooLong = mediaSpecs.find(
        (spec) =>
          spec.asset.kind === 'video' &&
          spec.asset.durationMs !== null &&
          spec.asset.durationMs > MAX_VIDEO_DURATION_MS,
      );
      if (tooLong) {
        throw new BadRequestException(
          `Une vidéo ne peut pas dépasser ${MAX_VIDEO_DURATION_MS / 60_000} minutes.`,
        );
      }
      const firstMediaKind = primaryAsset?.kind;
      const format: 'text' | 'image' | 'carousel' | 'video' =
        slideSpecs.length > 1
          ? 'carousel'
          : firstMediaKind === 'video'
            ? 'video'
            : slideSpecs.length === 1
              ? 'image'
              : 'text';

      const now = new Date();
      // Son : une vidéo crée automatiquement son « Son original · auteur »,
      // réutilisable par les autres ; une reprise (`soundId`) rattache la
      // publication au son choisi et incrémente son compteur côté serveur.
      // Une photo n'a pas d'audio : aucun son. Le client ne touche jamais
      // `usageCount`.
      //
      // La piste est validée une seule fois : elle doit exister, rester publiée
      // et venir d'un compte visible — reprendre le son d'un compte privé ou
      // supprimé exposerait son contenu (voir `SoundsService`).
      const reusedSoundId = await this.sounds.resolveForPublication(
        dto.soundId,
      );
      reusedSound = reusedSoundId;
      const clampedSoundStart = Math.min(
        Math.max(0, Math.trunc(dto.soundStartMs ?? 0)),
        MAX_SOUND_START_MS,
      );
      let soundId = reusedSoundId;
      const [row] = await tx
        .insert(publications)
        .values({
          authorId,
          kind,
          format,
          caption: effectiveCaption.length > 0 ? effectiveCaption : null,
          // Le fond n'a de sens que sur une carte texte sans média.
          textBackground:
            format === 'text' ? (dto.textBackground ?? null) : null,
          textPages: storedPages.length > 0 ? storedPages : null,
          // Styles par page : réservés au post texte multi-cartes.
          textPageStyles: format === 'text' ? storedPageStyles : null,
          // Police et alignement : réservés au post texte sans média.
          textFont: format === 'text' ? (dto.textFont ?? null) : null,
          textAlign: format === 'text' ? (dto.textAlign ?? null) : null,
          textColor: format === 'text' ? (dto.textColor ?? null) : null,
          // Titre dédié : réservé au post texte, les blancs ne sont pas stockés.
          textTitle:
            format === 'text'
              ? dto.textTitle?.trim()
                ? dto.textTitle.trim()
                : null
              : null,
          textSize: format === 'text' ? (dto.textSize ?? null) : null,
          // Lieu : texte libre borné, blancs non stockés.
          location: dto.location?.trim() ? dto.location.trim() : null,
          // Aperçu du premier lien : les métadonnées sont lues côté serveur
          // pour que les lecteurs ne contactent jamais les sites liés.
          linkPreview:
            format === 'text'
              ? await previewForText([effectiveCaption, ...storedPages])
              : null,
          // Idem pour le filtre : il ne s'applique qu'aux publications média.
          mediaFilter: format !== 'text' ? (dto.mediaFilter ?? null) : null,
          // L'intensité n'a de sens qu'avec un filtre ; sans lui, elle reste au
          // rendu du catalogue pour ne pas stocker un réglage sans objet.
          mediaFilterIntensity:
            format !== 'text' && dto.mediaFilter
              ? Math.min(100, Math.max(0, dto.mediaFilterIntensity ?? 100))
              : 100,
          visibility: dto.visibility ?? 'public',
          commentsDisabled: dto.commentsDisabled === true,
          hideLikeCount: dto.hideLikeCount === true,
          moderationStatus: flagged ? 'flagged' : 'pending',
          // Une piste retirée du catalogue refuse la publication au lieu de
          // publier un reel muet.
          ...(soundId ? { soundId, soundStartMs: clampedSoundStart } : {}),
          quotedPublicationId: quoted?.id ?? null,
          clientId: dto.clientId,
          createdAt: now,
          // Score matérialisé dès la création : le feed pagine dessus.
          hotScore: computeHotScore(
            { likes: 0, comments: 0, reposts: 0, saves: 0 },
            now,
            now,
          ),
        })
        .onConflictDoNothing()
        .returning();

      if (!row) {
        return null;
      }
      if (slideSpecs.length > 0) {
        await tx.insert(publicationMedia).values(
          slideSpecs.map((spec, position) =>
            spec.kind === 'text'
              ? {
                  publicationId: row.id,
                  assetId: null,
                  slideKind: 'text' as const,
                  textSlide: spec.textSlide,
                  position,
                  rotation: DEFAULT_ROTATION,
                  mirrored: false,
                }
              : {
                  publicationId: row.id,
                  assetId: spec.asset.id,
                  slideKind: 'media' as const,
                  textSlide: null,
                  position,
                  // Composition choisie dans l'éditeur ; `null`/défaut = rendu
                  // brut, ce que les publications existantes ont déjà.
                  crop: spec.edit.crop ?? null,
                  rotation: spec.edit.rotation ?? DEFAULT_ROTATION,
                  altText: spec.edit.altText ?? null,
                  text: spec.edit.text ?? null,
                  textScale: spec.edit.textScale ?? null,
                  textFont: spec.edit.textFont ?? null,
                  textColor: spec.edit.textColor ?? null,
                  textStyle: spec.edit.textStyle ?? null,
                  textAnimation: spec.edit.textAnimation ?? null,
                  textEffect: spec.edit.textEffect ?? null,
                  textAlign: spec.edit.textAlign ?? null,
                  textX: spec.edit.textX ?? null,
                  textY: spec.edit.textY ?? null,
                  textRotation: spec.edit.textRotation ?? null,
                  textStartMs: spec.edit.textStartMs ?? null,
                  textEndMs: spec.edit.textEndMs ?? null,
                  textAnimationDurationMs:
                    spec.edit.textAnimationDurationMs ?? null,
                  textAnimationLoop: spec.edit.textAnimationLoop ?? false,
                  adjustments: spec.edit.adjustments ?? null,
                  mirrored: spec.edit.mirrored ?? false,
                  // La couverture ne concerne que le média unique d'une vidéo.
                  posterKey:
                    slideSpecs.length === 1 ? (posterKey ?? null) : null,
                  // Fenêtre de lecture : lecture seule, jamais un retraitement
                  // du fichier. Sans objet sur une image.
                  trimStartMs:
                    spec.asset.kind === 'video'
                      ? (spec.edit.trimStartMs ?? null)
                      : null,
                  trimEndMs:
                    spec.asset.kind === 'video'
                      ? (spec.edit.trimEndMs ?? null)
                      : null,
                  // Couverture personnalisée, déjà validée ci-dessus.
                  coverAssetId:
                    slideSpecs.length === 1 ? validatedCoverAssetId : null,
                },
          ),
        );
      }
      // « Son original » d'une vidéo : la piste naît avec la publication. Elle
      // est créée **après** l'insertion réussie — la placer avant ferait naître
      // une piste orpheline à chaque rejeu idempotent, puisque la publication
      // renvoie `null` sans être créée.
      //
      // L'audio n'existe pas encore : le worker l'extrait du média publié
      // (`video_audio`). La piste est donc reprenable et listée immédiatement,
      // et devient écoutable dès que l'extraction a abouti.
      if (!soundId && format === 'video' && primaryAsset) {
        const [authorRow] = await tx
          .select({ displayName: users.displayName })
          .from(users)
          .where(eq(users.id, authorId))
          .limit(1);
        const [createdSound] = await tx
          .insert(sounds)
          .values({
            title: `Son original · ${authorRow?.displayName ?? ''}`.trim(),
            assetId: primaryAsset.id,
            createdById: authorId,
            durationMs: primaryAsset.durationMs ?? null,
            // L'auteur compte comme premier usage : le son est déjà dans une
            // vidéo publiée.
            usageCount: 1,
            // Une vidéo signalée n'alimente pas encore le catalogue : sa piste
            // attend la décision de modération, comme le reste du contenu.
            status: flagged ? 'hidden' : 'published',
          })
          // Deux publications simultanées de la même vidéo ne créent qu'une
          // piste (`sounds_asset_idx`).
          .onConflictDoNothing()
          .returning({ id: sounds.id });
        if (createdSound) {
          soundId = createdSound.id;
          // La publication a été insérée avant la piste (l'ordre inverse
          // laissait une piste orpheline à chaque rejeu idempotent) : il faut
          // donc la rattacher maintenant, sinon la vidéo d'origine n'apparaît
          // jamais dans « Vidéos avec ce son ».
          await tx
            .update(publications)
            .set({ soundId: createdSound.id })
            .where(eq(publications.id, row.id));
          await tx
            .insert(mediaJobs)
            .values({ assetId: primaryAsset.id, kind: 'video_audio' })
            .onConflictDoNothing();
        }
      }
      await tx
        .update(users)
        .set({
          publicationCount: sql`${users.publicationCount} + 1`,
          ...(kind === 'reel'
            ? { reelCount: sql`${users.reelCount} + 1` }
            : {}),
        })
        .where(eq(users.id, authorId));
      if (quoted) {
        // La citation compte comme une republication de l'originale.
        await tx
          .update(publications)
          .set({ repostCount: sql`${publications.repostCount} + 1` })
          .where(eq(publications.id, quoted.id));
        await this.refreshHotScore(tx, quoted.id);
        quoteNotification = await this.notifications.create(tx, {
          recipientId: quoted.authorId,
          actorId: authorId,
          type: 'repost',
          dedupeKey: `repost:${quoted.id}:${authorId}`,
          publicationId: quoted.id,
        });
      }
      // Mentions de la légende et de toutes les pages. Un post signalé attend
      // une décision humaine : personne n'est notifié d'un contenu invisible.
      if (!flagged && moderationText.length > 0) {
        mentionNotifications = await this.applyPublicationMentions(
          tx,
          moderationText,
          authorId,
          row.id,
          row.visibility,
        );
      }
      // Sujets de la publication (hashtags + mots-clés) pour le classement. Un
      // post signalé ou non public est rattaché mais ne compte pas dans les
      // tendances visibles de tous.
      if (moderationText.length > 0) {
        await syncPublicationTopics(tx, row.id, moderationText, {
          isPublic: row.visibility === 'public' && !flagged,
        });
      }
      return row;
    });

    if (inserted) {
      // Le compteur d'usages de la piste suit la création réelle : un rejeu
      // idempotent (`clientId` déjà vu) ne recompte pas. Une piste créée pour
      // cette vidéo compte déjà son premier usage à l'insertion.
      if (reusedSound) {
        await this.sounds.countUsage(reusedSound, 1);
      }
      await this.notifications.deliver(quoteNotification);
      for (const notification of mentionNotifications) {
        await this.notifications.deliver(notification);
      }
      this.events.emitAuthorLibraryChanged(authorId, 'created');
      return this.view(inserted, authorId);
    }
    // Rejeu : on rend la publication déjà enregistrée pour ce `clientId`.
    const [existing] = await this.db
      .select()
      .from(publications)
      .where(
        and(
          eq(publications.authorId, authorId),
          eq(publications.clientId, dto.clientId),
        ),
      );
    if (!existing) {
      throw new ForbiddenException('Publication en conflit.');
    }
    return this.view(existing, authorId);
  }

  /**
   * Aperçu public d'une publication pour la page web de partage (`/p/:id`) :
   * rien n'est renvoyé si la publication n'est pas réellement publique
   * (visibilité, compte privé, modération, suppression) — même règle que le
   * CDN public. Aucune donnée du visiteur, aucune interaction.
   */
  async publicPreview(publicationId: string): Promise<{
    id: string;
    caption: string | null;
    title: string | null;
    author: { username: string; displayName: string; avatarUrl: string | null };
    imageUrl: string | null;
    isVideo: boolean;
  } | null> {
    const [row] = await this.db
      .select()
      .from(publications)
      .where(eq(publications.id, publicationId));
    if (!row) {
      return null;
    }
    const [authorRow] = await this.db
      .select({
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        privateAccount: users.privateAccount,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, row.authorId));
    if (
      !authorRow ||
      authorRow.deletedAt ||
      !isPubliclyCacheable({
        visibility: row.visibility,
        moderationStatus: row.moderationStatus,
        deleted: row.deletedAt !== null,
        authorPrivateAccount: authorRow.privateAccount,
      })
    ) {
      return null;
    }
    const copiedMediaVisible =
      !row.quotedPublicationId ||
      (await this.loadVisibleQuote(row.quotedPublicationId, null)) !== null;
    const media = copiedMediaVisible
      ? (
          await loadPublicationMedia(
            this.db,
            [row.id],
            this.storage.isConfigured() ? this.storage : null,
            // Une citation ne doit jamais produire d'URL publique immuable.
            () => (row.quotedPublicationId ? 'signed' : 'public'),
          )
        ).get(row.id)
      : undefined;
    const first = media?.[0] ?? null;
    return {
      id: row.id,
      caption: row.caption,
      title: row.textTitle,
      author: {
        username: authorRow.username,
        displayName: authorRow.displayName,
        avatarUrl: authorRow.avatarUrl,
      },
      imageUrl: first
        ? first.kind === 'video'
          ? first.posterUrl
          : first.url
        : null,
      isVideo: first?.kind === 'video',
    };
  }

  /** Profil : 3 publications épinglées au plus, comme Instagram. */
  async setPinned(
    publicationId: string,
    viewerId: string,
    pinned: boolean,
  ): Promise<PublicationView> {
    const updated = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`publication-pin:${viewerId}`}, 0))`,
      );
      const [row] = await tx
        .select()
        .from(publications)
        .where(eq(publications.id, publicationId))
        .for('update');
      if (!row) {
        throw new NotFoundException('Publication introuvable.');
      }
      if (row.authorId !== viewerId) {
        throw new ForbiddenException(
          'Seul l’auteur peut épingler sa publication.',
        );
      }
      if (row.deletedAt) {
        throw new NotFoundException('Publication introuvable.');
      }
      if (pinned && row.pinnedAt === null) {
        const [{ value }] = await tx
          .select({ value: count() })
          .from(publications)
          .where(
            and(
              eq(publications.authorId, viewerId),
              isNotNull(publications.pinnedAt),
              isNull(publications.deletedAt),
            ),
          );
        if (value >= MAX_PINNED_PUBLICATIONS) {
          throw new BadRequestException(
            `Tu peux épingler ${MAX_PINNED_PUBLICATIONS} publications au plus.`,
          );
        }
      }
      const [result] = await tx
        .update(publications)
        .set({ pinnedAt: pinned ? (row.pinnedAt ?? new Date()) : null })
        .where(
          and(
            eq(publications.id, publicationId),
            isNull(publications.deletedAt),
          ),
        )
        .returning();
      if (!result) {
        throw new NotFoundException('Publication introuvable.');
      }
      return result;
    });
    return this.view(updated, viewerId);
  }

  async get(publicationId: string, viewerId: string): Promise<PublicationView> {
    const { row } = await this.assertVisible(publicationId, viewerId);
    return this.view(row, viewerId);
  }

  /**
   * Édition par l'auteur : légende et, pour un post texte, pages, titre et
   * style. `undefined` = inchangé ; `textTitle: null` efface le titre.
   * Une publication retirée par la modération ne peut plus être éditée.
   */
  async update(
    publicationId: string,
    viewerId: string,
    dto: UpdatePublicationDto,
  ): Promise<PublicationView> {
    const { row } = await this.load(publicationId);
    if (row.authorId !== viewerId) {
      throw new ForbiddenException(
        'Seul l’auteur peut modifier sa publication.',
      );
    }
    if (row.deletedAt || row.moderationStatus === 'removed') {
      throw new NotFoundException('Publication introuvable.');
    }
    const isTextPost = row.format === 'text';

    // Pages fournies : même règle qu'à la création — plus d'une page non vide
    // les persiste et fait de la première la légende ; sinon `caption` prime.
    // Le style de chaque page reste appairé à son index **avant** le filtrage
    // des pages vides, comme à la création.
    const pagesProvided = dto.textPages !== undefined;
    const stylesProvided = dto.textPageStyles !== undefined;
    const submittedPairs = pagesProvided
      ? (dto.textPages ?? []).map((page, index) => ({
          text: page.trim(),
          style: this.cleanPageStyle(dto.textPageStyles?.[index]),
        }))
      : null;
    const nextPages = submittedPairs
      ? submittedPairs
          .filter((pair) => pair.text.length > 0)
          .map((pair) => pair.text)
      : null;
    let storedPages =
      nextPages !== null && nextPages.length > 1 ? nextPages : [];

    // Légende seule sur un post multi-pages : elle devient la première page,
    // comme à la création où la légende EST la première page.
    const rowPages = row.textPages ?? [];
    const syncCaptionToPages =
      !pagesProvided && dto.caption !== undefined && rowPages.length > 1;
    if (syncCaptionToPages && dto.caption !== undefined) {
      storedPages = [dto.caption.trim(), ...rowPages.slice(1)];
    }

    const nextCaption =
      dto.caption !== undefined
        ? dto.caption.trim()
        : storedPages.length > 0
          ? storedPages[0]
          : nextPages !== null && nextPages.length === 1
            ? nextPages[0]
            : row.caption;

    const effectiveCaption =
      storedPages.length > 0 ? storedPages[0] : (nextCaption ?? '').trim();

    // Styles par page : réécrits dès que `textPages` ou `textPageStyles` est
    // fourni (les pages changent ou on restyle l'existant). `stylesProvided`
    // seul s'aligne sur les pages persistées ; repasser sous deux pages ou
    // sur un post simple efface les styles devenus sans objet. Quand les
    // pages sont fournies, c'est leur nouveau compte qui fait foi ; sinon
    // on retombe sur les pages existantes.
    const effectivePageCount =
      storedPages.length > 0
        ? storedPages.length
        : pagesProvided
          ? 0
          : (row.textPages ?? []).length;
    let resolvedPageStyles: Array<TextPageStyle | null> | null = null;
    if (pagesProvided || stylesProvided) {
      const source = submittedPairs
        ? submittedPairs
            .filter((pair) => pair.text.length > 0)
            .map((pair) => pair.style)
        : (dto.textPageStyles ?? []).map((style) => this.cleanPageStyle(style));
      resolvedPageStyles =
        effectivePageCount > 1
          ? this.packPageStyles(
              Array.from(
                { length: effectivePageCount },
                (_, index) => source[index] ?? null,
              ),
            )
          : null;
    }

    const hasMedia = row.format !== 'text';
    if (!hasMedia && effectiveCaption.length === 0) {
      throw new BadRequestException(
        'La légende ne peut pas être vide sans média.',
      );
    }

    // Médias : retirer ou réordonner ceux déjà attachés, jamais en ajouter.
    // `crop` et `rotation` sont conservés quand l'ordre change : une
    // réorganisation ne doit pas effacer le cadrage déjà choisi.
    // Une diapositive à réécrire : média (`assetId` + composition) ou carte
    // texte (`textSlide`, sans asset). `slideKind`/`id`/`textSlide` sont
    // absents des entrées du protocole historique `mediaAssetIds`, d'où les
    // optionnels sur la branche média.
    type NextMediaEntry =
      | {
          slideKind?: 'media';
          id?: string | null;
          assetId: string;
          altText: string | null;
          text: string | null;
          textScale: number | null;
          textFont: string | null;
          textColor: string | null;
          textStyle: string | null;
          textAnimation: string | null;
          textEffect: string | null;
          textAlign: string | null;
          textX: number | null;
          textY: number | null;
          textRotation: number | null;
          textStartMs: number | null;
          textEndMs: number | null;
          textAnimationDurationMs: number | null;
          textAnimationLoop: boolean;
          crop: MediaCrop | null;
          rotation: number;
          adjustments: MediaAdjustments | null;
          mirrored: boolean;
          posterKey: string | null;
          trimStartMs: number | null;
          trimEndMs: number | null;
          coverAssetId: string | null;
          textSlide?: null;
        }
      | {
          slideKind: 'text';
          id: string | null;
          assetId: null;
          textSlide: TextSlideContent;
        };
    let nextMedia: NextMediaEntry[] | null = null;
    let nextFormat: 'image' | 'carousel' | 'video' | null = null;
    let removedAssetIds: string[] = [];
    // Protocole unifié des carrousels mixtes : prioritaire sur
    // `mediaAssetIds`/`mediaEdits` quand il est fourni. Il impose la
    // réécriture complète (delete + insert), jamais le chemin en place.
    const mediaSlides = dto.mediaSlides ?? null;
    // Le décorateur borne déjà la longueur ; le service tient la règle pour
    // toutes les entrées (appels internes, garde-fou si la validation change).
    if (mediaSlides && mediaSlides.length > MAX_CAROUSEL_SLIDES) {
      throw new BadRequestException(
        `Un carrousel ne peut pas dépasser ${MAX_CAROUSEL_SLIDES} diapositives.`,
      );
    }
    if (mediaSlides !== null || dto.mediaAssetIds !== undefined) {
      if (!hasMedia) {
        throw new BadRequestException(
          'Un post texte n’a pas de média à modifier.',
        );
      }
      const current = await this.db
        .select({
          id: publicationMedia.id,
          assetId: publicationMedia.assetId,
          slideKind: publicationMedia.slideKind,
          textSlide: publicationMedia.textSlide,
          altText: publicationMedia.altText,
          text: publicationMedia.text,
          textScale: publicationMedia.textScale,
          textFont: publicationMedia.textFont,
          textColor: publicationMedia.textColor,
          textStyle: publicationMedia.textStyle,
          textAnimation: publicationMedia.textAnimation,
          textEffect: publicationMedia.textEffect,
          textAlign: publicationMedia.textAlign,
          textX: publicationMedia.textX,
          textY: publicationMedia.textY,
          textRotation: publicationMedia.textRotation,
          textStartMs: publicationMedia.textStartMs,
          textEndMs: publicationMedia.textEndMs,
          textAnimationDurationMs: publicationMedia.textAnimationDurationMs,
          textAnimationLoop: publicationMedia.textAnimationLoop,
          crop: publicationMedia.crop,
          rotation: publicationMedia.rotation,
          adjustments: publicationMedia.adjustments,
          mirrored: publicationMedia.mirrored,
          posterKey: publicationMedia.posterKey,
          trimStartMs: publicationMedia.trimStartMs,
          trimEndMs: publicationMedia.trimEndMs,
          coverAssetId: publicationMedia.coverAssetId,
          kind: mediaAssets.kind,
        })
        .from(publicationMedia)
        .leftJoin(mediaAssets, eq(mediaAssets.id, publicationMedia.assetId))
        .where(eq(publicationMedia.publicationId, publicationId))
        .orderBy(asc(publicationMedia.position));
      if (mediaSlides !== null) {
        // Diapositives existantes : les médias par `assetId`, les cartes
        // texte par `id` de ligne. Rien ne peut être ajouté : médias et
        // textes doivent déjà exister dans la publication.
        if (!mediaSlides.some((slide) => slide.slideKind === 'media')) {
          throw new BadRequestException(
            'Un carrousel doit contenir au moins un média.',
          );
        }
        const currentMediaAssetIds = new Set(
          current
            .filter((entry) => entry.assetId !== null)
            .map((entry) => entry.assetId as string),
        );
        const currentTextIds = new Set(
          current
            .filter((entry) => entry.slideKind === 'text')
            .map((entry) => entry.id),
        );
        const requestedAssetIds = mediaSlides
          .filter((slide) => slide.slideKind === 'media')
          .map((slide) => slide.assetId!);
        if (requestedAssetIds.some((id) => !currentMediaAssetIds.has(id))) {
          throw new BadRequestException(
            'Seuls les médias déjà publiés peuvent être gardés ou réordonnés.',
          );
        }
        if (new Set(requestedAssetIds).size !== requestedAssetIds.length) {
          throw new BadRequestException('Média fourni deux fois.');
        }
        // Une carte texte s'identifie par sa ligne : la répéter dupliquerait la
        // carte, puisque la réécriture est un `delete` + `insert` et que l'`id`
        // ne sert qu'à désigner la ligne à recopier.
        const requestedTextIds = mediaSlides
          .filter((slide) => slide.slideKind === 'text' && slide.id)
          .map((slide) => slide.id!);
        if (new Set(requestedTextIds).size !== requestedTextIds.length) {
          throw new BadRequestException('Diapositive texte fournie deux fois.');
        }
        const byAssetId = new Map(
          current
            .filter((entry) => entry.assetId !== null)
            .map((entry) => [entry.assetId as string, entry]),
        );
        const slidesPosterKey = this.resolvePosterKey(
          dto.posterKey,
          mediaSlides.length,
        );
        nextMedia = await Promise.all(
          mediaSlides.map(async (slide): Promise<NextMediaEntry> => {
            if (slide.slideKind === 'text') {
              if (slide.id && !currentTextIds.has(slide.id)) {
                throw new BadRequestException('Diapositive texte introuvable.');
              }
              if (!slide.textSlide) {
                throw new BadRequestException(
                  'Le contenu de la diapositive texte est requis.',
                );
              }
              return {
                slideKind: 'text',
                id: slide.id ?? null,
                assetId: null,
                textSlide: toTextSlideContent(slide.textSlide),
              };
            }
            const existing = byAssetId.get(slide.assetId!) ?? null;
            // Composition fusionnée (diapositive fournie, sinon actuelle) puis
            // normalisée une fois : les bornes `x + w ≤ 1` ne sont pas
            // exprimables en décorateur.
            const normalized = normalizeMediaEdit({
              crop: slide.crop ?? existing?.crop ?? undefined,
              rotation: (slide.rotation ??
                existing?.rotation) as MediaEditDto['rotation'],
              altText: slide.altText ?? existing?.altText,
              text: slide.text ?? existing?.text,
              textScale: slide.textScale ?? existing?.textScale,
              textFont: slide.textFont ?? existing?.textFont,
              textColor: slide.textColor ?? existing?.textColor,
              textStyle: slide.textStyle ?? existing?.textStyle,
              textAnimation: slide.textAnimation ?? existing?.textAnimation,
              textEffect: slide.textEffect ?? existing?.textEffect,
              textAlign: slide.textAlign ?? existing?.textAlign,
              textX: slide.textX ?? existing?.textX,
              textY: slide.textY ?? existing?.textY,
              textRotation: slide.textRotation ?? existing?.textRotation,
              textStartMs: slide.textStartMs ?? existing?.textStartMs,
              textEndMs: slide.textEndMs ?? existing?.textEndMs,
              textAnimationDurationMs:
                slide.textAnimationDurationMs ??
                existing?.textAnimationDurationMs,
              textAnimationLoop:
                slide.textAnimationLoop ?? existing?.textAnimationLoop,
              adjustments: slide.adjustments ?? existing?.adjustments,
              mirrored: slide.mirrored ?? existing?.mirrored,
              trimStartMs: slide.trimStartMs ?? existing?.trimStartMs,
              trimEndMs: slide.trimEndMs ?? existing?.trimEndMs,
              coverAssetId: slide.coverAssetId ?? existing?.coverAssetId,
            });
            if (!normalized.ok) {
              throw new BadRequestException(normalized.message);
            }
            // Couverture : résolue ici, comme à la création — elle doit
            // vérifier la propriété de l'asset référencé, contrairement au
            // simple format de `posterKey`.
            const validatedCoverAssetId = await this.resolveCoverAssetId(
              this.db,
              viewerId,
              normalized.value.coverAssetId,
              existing?.kind ?? undefined,
              mediaSlides.length,
            );
            return {
              slideKind: 'media',
              id: null,
              assetId: slide.assetId!,
              textSlide: null,
              ...normalized.value,
              // La couverture ne concerne que le média unique d'une vidéo.
              posterKey:
                mediaSlides.length === 1
                  ? (slidesPosterKey ?? existing?.posterKey ?? null)
                  : null,
              coverAssetId:
                mediaSlides.length === 1 ? validatedCoverAssetId : null,
            };
          }),
        );
        removedAssetIds = Array.from(currentMediaAssetIds).filter(
          (id) => !requestedAssetIds.includes(id),
        );
        // Même règle qu'à la création : plusieurs diapositives = carrousel,
        // sinon le format suit le média restant.
        const only = nextMedia.length === 1 ? nextMedia[0] : null;
        nextFormat =
          nextMedia.length > 1
            ? 'carousel'
            : only?.slideKind === 'media' &&
                byAssetId.get(only.assetId)?.kind === 'video'
              ? 'video'
              : 'image';
      } else {
        const requested = dto.mediaAssetIds ?? [];
        if (requested.length === 0) {
          throw new BadRequestException(
            'Garde au moins un média, ou supprime la publication.',
          );
        }
        if (new Set(requested).size !== requested.length) {
          throw new BadRequestException('Média fourni deux fois.');
        }
        const byId = new Map(current.map((entry) => [entry.assetId, entry]));
        if (requested.some((assetId) => !byId.has(assetId))) {
          throw new BadRequestException(
            'Seuls les médias déjà publiés peuvent être gardés ou réordonnés.',
          );
        }
        const unchangedOrder =
          requested.length === current.length &&
          requested.every(
            (assetId, index) => current[index]?.assetId === assetId,
          );
        if (!unchangedOrder) {
          nextMedia = requested.map((assetId): NextMediaEntry => ({
            assetId,
            altText: byId.get(assetId)?.altText ?? null,
            text: byId.get(assetId)?.text ?? null,
            textScale: byId.get(assetId)?.textScale ?? null,
            textFont: byId.get(assetId)?.textFont ?? null,
            textColor: byId.get(assetId)?.textColor ?? null,
            textStyle: byId.get(assetId)?.textStyle ?? null,
            textAnimation: byId.get(assetId)?.textAnimation ?? null,
            textEffect: byId.get(assetId)?.textEffect ?? null,
            textAlign: byId.get(assetId)?.textAlign ?? null,
            textX: byId.get(assetId)?.textX ?? null,
            textY: byId.get(assetId)?.textY ?? null,
            textRotation: byId.get(assetId)?.textRotation ?? null,
            textStartMs: byId.get(assetId)?.textStartMs ?? null,
            textEndMs: byId.get(assetId)?.textEndMs ?? null,
            textAnimationDurationMs:
              byId.get(assetId)?.textAnimationDurationMs ?? null,
            textAnimationLoop:
              byId.get(assetId)?.textAnimationLoop ?? false,
            crop: byId.get(assetId)?.crop ?? null,
            rotation: byId.get(assetId)?.rotation ?? DEFAULT_ROTATION,
            // Les réglages et le miroir suivent le média quand l'ordre change :
            // réorganiser un carrousel ne doit rien perdre de sa composition.
            adjustments: byId.get(assetId)?.adjustments ?? null,
            mirrored: byId.get(assetId)?.mirrored ?? false,
            // Une couverture n'a de sens que tant que la vidéo est seule dans la
            // publication : un carrousel n'en affiche pas.
            posterKey:
              requested.length === 1
                ? (byId.get(assetId)?.posterKey ?? null)
                : null,
            // Fenêtre de lecture : suit le média, comme les réglages.
            trimStartMs: byId.get(assetId)?.trimStartMs ?? null,
            trimEndMs: byId.get(assetId)?.trimEndMs ?? null,
            coverAssetId:
              requested.length === 1
                ? (byId.get(assetId)?.coverAssetId ?? null)
                : null,
          }));
          // Les cartes texte déjà publiées survivent à une retouche par le
          // protocole historique : elles sont réinsérées à leur position
          // d'origine (bornée), dans leur ordre relatif.
          const textRows = current
            .map((entry, index) => ({ entry, index }))
            .filter(({ entry }) => entry.slideKind === 'text');
          if (textRows.length > 0) {
            const merged: NextMediaEntry[] = [...nextMedia];
            for (const { entry, index } of textRows) {
              merged.splice(Math.min(index, merged.length), 0, {
                slideKind: 'text',
                id: entry.id,
                assetId: null,
                textSlide: entry.textSlide!,
              });
            }
            nextMedia = merged;
          }
          removedAssetIds = current
            .map((entry) => entry.assetId)
            .filter(
              (assetId): assetId is string =>
                assetId !== null && !requested.includes(assetId),
            );
          // Même règle qu'à la création : plusieurs diapositives = carrousel,
          // sinon le format suit le média restant.
          nextFormat =
            requested.length + textRows.length > 1
              ? 'carousel'
              : byId.get(requested[0])?.kind === 'video'
                ? 'video'
                : 'image';
        }
      }
    }

    // Composition seule (cadrage, rotation, texte alternatif, couverture),
    // sans réorganisation : l'éditeur retouche un média sans renvoyer l'ordre.
    // La liste suit l'ordre actuel, ou celui de `mediaAssetIds` s'il change.
    const edits = dto.mediaEdits;
    const posterKeyProvided = dto.posterKey !== undefined;
    let mediaComposition: Map<
      string,
      {
        altText: string | null;
        text: string | null;
        textScale: number | null;
        textFont: string | null;
        textColor: string | null;
        textStyle: string | null;
        textAnimation: string | null;
        textEffect: string | null;
        textAlign: string | null;
        textX: number | null;
        textY: number | null;
        textRotation: number | null;
        textStartMs: number | null;
        textEndMs: number | null;
        textAnimationDurationMs: number | null;
        textAnimationLoop: boolean;
        crop: MediaCrop | null;
        rotation: number;
        adjustments: MediaAdjustments | null;
        mirrored: boolean;
        posterKey: string | null;
        trimStartMs: number | null;
        trimEndMs: number | null;
        coverAssetId: string | null;
      }
    > | null = null;
    // `mediaSlides` porte sa propre composition par diapositive et impose la
    // réécriture complète : le chemin « composition en place » ne s'applique
    // qu'au protocole historique.
    if (!mediaSlides && (edits !== undefined || posterKeyProvided)) {
      if (!hasMedia) {
        throw new BadRequestException(
          'Un post texte n’a pas de média à composer.',
        );
      }
      const currentMedia =
        nextMedia ??
        (
          await this.db
            .select({
              assetId: publicationMedia.assetId,
              altText: publicationMedia.altText,
              text: publicationMedia.text,
              textScale: publicationMedia.textScale,
              textFont: publicationMedia.textFont,
              textColor: publicationMedia.textColor,
              textStyle: publicationMedia.textStyle,
              textAnimation: publicationMedia.textAnimation,
              textEffect: publicationMedia.textEffect,
              textAlign: publicationMedia.textAlign,
              textX: publicationMedia.textX,
              textY: publicationMedia.textY,
              textRotation: publicationMedia.textRotation,
              textStartMs: publicationMedia.textStartMs,
              textEndMs: publicationMedia.textEndMs,
              textAnimationDurationMs: publicationMedia.textAnimationDurationMs,
              textAnimationLoop: publicationMedia.textAnimationLoop,
              crop: publicationMedia.crop,
              rotation: publicationMedia.rotation,
              adjustments: publicationMedia.adjustments,
              mirrored: publicationMedia.mirrored,
              posterKey: publicationMedia.posterKey,
              trimStartMs: publicationMedia.trimStartMs,
              trimEndMs: publicationMedia.trimEndMs,
              coverAssetId: publicationMedia.coverAssetId,
            })
            .from(publicationMedia)
            .where(eq(publicationMedia.publicationId, publicationId))
            .orderBy(asc(publicationMedia.position))
        ).map((entry) => ({ ...entry }));
      if (edits !== undefined && edits.length > currentMedia.length) {
        throw new BadRequestException(
          'La composition des médias ne correspond pas aux médias publiés.',
        );
      }
      // La couverture ne concerne qu'une vidéo seule.
      const finalCount = nextMedia?.length ?? currentMedia.length;
      const posterKey = this.resolvePosterKey(dto.posterKey, finalCount);
      // Normalisé une seule fois par entrée : la validation de la couverture
      // (ci-dessous) a besoin de la valeur déjà normalisée, sans la recalculer.
      const normalizedEdits = currentMedia.map((entry, index) => {
        const normalized = edits?.[index]
          ? normalizeMediaEdit(edits[index])
          : null;
        if (normalized && !normalized.ok) {
          throw new BadRequestException(normalized.message);
        }
        return normalized;
      });
      // Couverture : le format actuel (ou celui résultant d'un réordonnancement
      // déjà décidé ci-dessus) dit si le média restant est une vidéo. Résolue
      // contre `this.db` : ce chemin s'exécute avant l'ouverture de la transaction.
      const requestedCoverAssetId = normalizedEdits.reduce<string | null>(
        (found, normalized) =>
          found ?? (normalized?.ok ? normalized.value.coverAssetId : null),
        null,
      );
      const validatedCoverAssetId = await this.resolveCoverAssetId(
        this.db,
        viewerId,
        requestedCoverAssetId,
        (nextFormat ?? row.format) === 'video' ? 'video' : undefined,
        finalCount,
      );
      mediaComposition = new Map(
        currentMedia.flatMap((entry, index) => {
          const normalized = normalizedEdits[index];
          // Une diapositive texte n'a pas d'asset : elle n'entre pas dans la
          // composition des médias (index `edits` toujours aligné, l'entrée
          // est simplement ignorée).
          if (entry.assetId === null) {
            return [];
          }
          return [
            [
              entry.assetId,
              {
                // Une entrée absente garde la composition actuelle.
                altText: normalized?.ok
                  ? normalized.value.altText
                  : entry.altText,
                text: normalized?.ok ? normalized.value.text : entry.text,
                textScale: normalized?.ok
                  ? normalized.value.textScale
                  : entry.textScale,
                textFont: normalized?.ok
                  ? normalized.value.textFont
                  : entry.textFont,
                textColor: normalized?.ok
                  ? normalized.value.textColor
                  : entry.textColor,
                textStyle: normalized?.ok
                  ? normalized.value.textStyle
                  : entry.textStyle,
                textAnimation: normalized?.ok
                  ? normalized.value.textAnimation
                  : entry.textAnimation,
                textEffect: normalized?.ok
                  ? normalized.value.textEffect
                  : entry.textEffect,
                textAlign: normalized?.ok
                  ? normalized.value.textAlign
                  : entry.textAlign,
                textX: normalized?.ok ? normalized.value.textX : entry.textX,
                textY: normalized?.ok ? normalized.value.textY : entry.textY,
                textRotation: normalized?.ok
                  ? normalized.value.textRotation
                  : entry.textRotation,
                textStartMs: normalized?.ok
                  ? normalized.value.textStartMs
                  : entry.textStartMs,
                textEndMs: normalized?.ok
                  ? normalized.value.textEndMs
                  : entry.textEndMs,
                textAnimationDurationMs: normalized?.ok
                  ? normalized.value.textAnimationDurationMs
                  : entry.textAnimationDurationMs,
                textAnimationLoop: normalized?.ok
                  ? normalized.value.textAnimationLoop
                  : entry.textAnimationLoop,
                crop: normalized?.ok ? normalized.value.crop : entry.crop,
                rotation: normalized?.ok
                  ? normalized.value.rotation
                  : entry.rotation,
                adjustments: normalized?.ok
                  ? normalized.value.adjustments
                  : entry.adjustments,
                mirrored: normalized?.ok
                  ? normalized.value.mirrored
                  : entry.mirrored,
                // Couverture : seul le média unique d'une vidéo peut en porter une.
                posterKey:
                  finalCount === 1 && posterKeyProvided
                    ? posterKey
                    : finalCount === 1
                      ? entry.posterKey
                      : null,
                trimStartMs: normalized?.ok
                  ? normalized.value.trimStartMs
                  : entry.trimStartMs,
                trimEndMs: normalized?.ok
                  ? normalized.value.trimEndMs
                  : entry.trimEndMs,
                coverAssetId:
                  finalCount === 1
                    ? normalized?.ok
                      ? validatedCoverAssetId
                      : entry.coverAssetId
                    : null,
              },
            ],
          ];
        }),
      );
    }

    // Le texte réellement publié est re-scanné, légende d'une photo ou d'une
    // vidéo comprise : une retouche qui introduit un mot bloqué repasse le
    // post en revue.
    const moderationText =
      storedPages.length > 0 ? storedPages.join('\n') : effectiveCaption;
    const flagged =
      moderationText.length > 0
        ? await this.moderation.hasBlockedWord(moderationText)
        : false;

    // « Modifié » : seulement si le texte lu change vraiment (légende, pages
    // ou titre), pas pour un simple changement de fond ou de police.
    const previousText = [
      (row.textPages ?? []).length > 1
        ? (row.textPages ?? []).join('\n')
        : (row.caption ?? ''),
      row.textTitle ?? '',
    ].join('\u0000');
    const nextTitle =
      isTextPost && dto.textTitle !== undefined
        ? dto.textTitle === null
          ? ''
          : dto.textTitle.trim()
        : (row.textTitle ?? '');
    const textChanged =
      previousText !== [moderationText, nextTitle].join('\u0000');
    let mentionNotifications: Awaited<
      ReturnType<SocialNotificationsService['create']>
    >[] = [];

    const updated = await this.db.transaction(async (tx) => {
      const [result] = await tx
        .update(publications)
        .set({
          caption: effectiveCaption.length > 0 ? effectiveCaption : null,
          ...(pagesProvided || syncCaptionToPages
            ? { textPages: storedPages.length > 0 ? storedPages : null }
            : {}),
          ...(pagesProvided || stylesProvided
            ? { textPageStyles: isTextPost ? resolvedPageStyles : null }
            : {}),
          ...(isTextPost
            ? {
                ...(dto.textTitle !== undefined
                  ? {
                      textTitle:
                        dto.textTitle === null
                          ? null
                          : dto.textTitle.trim()
                            ? dto.textTitle.trim()
                            : null,
                    }
                  : {}),
                ...(dto.textBackground !== undefined
                  ? { textBackground: dto.textBackground }
                  : {}),
                ...(dto.textFont !== undefined
                  ? { textFont: dto.textFont }
                  : {}),
                ...(dto.textAlign !== undefined
                  ? { textAlign: dto.textAlign }
                  : {}),
                ...(dto.textColor !== undefined
                  ? { textColor: dto.textColor }
                  : {}),
                ...(dto.textSize !== undefined
                  ? { textSize: dto.textSize }
                  : {}),
              }
            : {}),
          ...(dto.commentsDisabled !== undefined
            ? { commentsDisabled: dto.commentsDisabled }
            : {}),
          ...(dto.hideLikeCount !== undefined
            ? { hideLikeCount: dto.hideLikeCount }
            : {}),
          // Lieu : pour toutes les publications (texte, photo, vidéo).
          ...(dto.location !== undefined
            ? {
                location:
                  dto.location === null || !dto.location.trim()
                    ? null
                    : dto.location.trim(),
              }
            : {}),
          ...(flagged ? { moderationStatus: 'flagged' as const } : {}),
          ...(textChanged || nextMedia ? { editedAt: new Date() } : {}),
          ...(nextFormat ? { format: nextFormat } : {}),
          updatedAt: new Date(),
          // Le texte a pu changer : l'aperçu du premier lien est recalculé
          // (annulé s'il n'y a plus d'URL exploitable).
          ...(isTextPost &&
          (dto.caption !== undefined || dto.textPages !== undefined)
            ? {
                linkPreview: await previewForText([
                  effectiveCaption,
                  ...storedPages,
                ]),
              }
            : {}),
        })
        .where(eq(publications.id, publicationId))
        .returning();
      if (result && nextMedia) {
        // Réécriture complète : l'index unique (publication, position) interdit
        // de permuter les lignes en place.
        await tx
          .delete(publicationMedia)
          .where(eq(publicationMedia.publicationId, publicationId));
        await tx.insert(publicationMedia).values(
          nextMedia.map((entry, position) =>
            entry.slideKind === 'text'
              ? {
                  publicationId,
                  assetId: null,
                  slideKind: 'text' as const,
                  textSlide: entry.textSlide,
                  position,
                  rotation: DEFAULT_ROTATION,
                  mirrored: false,
                }
              : {
                  publicationId,
                  assetId: entry.assetId,
                  slideKind: 'media' as const,
                  textSlide: null,
                  altText:
                    mediaComposition?.get(entry.assetId)?.altText ??
                    entry.altText,
                  text:
                    mediaComposition?.get(entry.assetId)?.text ?? entry.text,
                  textScale:
                    mediaComposition?.get(entry.assetId)?.textScale ??
                    entry.textScale,
                  textFont:
                    mediaComposition?.get(entry.assetId)?.textFont ??
                    entry.textFont,
                  textColor:
                    mediaComposition?.get(entry.assetId)?.textColor ??
                    entry.textColor,
                  textStyle:
                    mediaComposition?.get(entry.assetId)?.textStyle ??
                    entry.textStyle,
                  textAnimation:
                    mediaComposition?.get(entry.assetId)?.textAnimation ??
                    entry.textAnimation,
                  textEffect:
                    mediaComposition?.get(entry.assetId)?.textEffect ??
                    entry.textEffect,
                  textAlign:
                    mediaComposition?.get(entry.assetId)?.textAlign ??
                    entry.textAlign,
                  textX:
                    mediaComposition?.get(entry.assetId)?.textX ?? entry.textX,
                  textY:
                    mediaComposition?.get(entry.assetId)?.textY ?? entry.textY,
                  textRotation:
                    mediaComposition?.get(entry.assetId)?.textRotation ??
                    entry.textRotation,
                  textStartMs:
                    mediaComposition?.get(entry.assetId)?.textStartMs ??
                    entry.textStartMs,
                  textEndMs:
                    mediaComposition?.get(entry.assetId)?.textEndMs ??
                    entry.textEndMs,
                  textAnimationDurationMs:
                    mediaComposition?.get(entry.assetId)
                      ?.textAnimationDurationMs ??
                    entry.textAnimationDurationMs,
                  textAnimationLoop:
                    mediaComposition?.get(entry.assetId)
                      ?.textAnimationLoop ?? false,
                  crop:
                    mediaComposition?.get(entry.assetId)?.crop ?? entry.crop,
                  rotation:
                    mediaComposition?.get(entry.assetId)?.rotation ??
                    entry.rotation,
                  adjustments:
                    mediaComposition?.get(entry.assetId)?.adjustments ?? null,
                  mirrored:
                    mediaComposition?.get(entry.assetId)?.mirrored ?? false,
                  posterKey:
                    mediaComposition?.get(entry.assetId)?.posterKey ??
                    entry.posterKey,
                  trimStartMs:
                    mediaComposition?.get(entry.assetId)?.trimStartMs ??
                    entry.trimStartMs,
                  trimEndMs:
                    mediaComposition?.get(entry.assetId)?.trimEndMs ??
                    entry.trimEndMs,
                  coverAssetId:
                    mediaComposition?.get(entry.assetId)?.coverAssetId ??
                    entry.coverAssetId,
                  position,
                },
          ),
        );
        // Médias retirés et plus utilisés ailleurs : effacés du stockage, sinon
        // leur URL resterait valable.
        if (removedAssetIds.length > 0) {
          await enqueueOrphanAssetCleanup(tx, removedAssetIds);
        }
      } else if (mediaComposition) {
        // Composition seule : chaque média est mis à jour sur place. L'ordre
        // des lignes ne change pas, donc l'index unique (publication, position)
        // n'est jamais violé, même transitoirement.
        for (const [assetId, composition] of mediaComposition) {
          await tx
            .update(publicationMedia)
            .set(composition)
            .where(
              and(
                eq(publicationMedia.publicationId, publicationId),
                eq(publicationMedia.assetId, assetId),
              ),
            );
        }
      }
      // Nouvelles mentions ajoutées par la retouche : notifiées comme à la
      // création (la clé de déduplication ignore celles déjà prévenues). Un
      // post en revue attend la décision de la modération.
      const visible =
        result &&
        result.moderationStatus !== 'flagged' &&
        result.moderationStatus !== 'removed';
      if (result && textChanged && visible && moderationText.length > 0) {
        mentionNotifications = await this.applyPublicationMentions(
          tx,
          moderationText,
          viewerId,
          result.id,
          result.visibility,
        );
      }
      // Le texte a changé : les sujets sont recalculés (liens remplacés, pas
      // empilés). Une légende vidée retire tous les sujets.
      if (result && textChanged) {
        await syncPublicationTopics(tx, result.id, moderationText, {
          isPublic: result.visibility === 'public' && visible === true,
        });
      }
      return result;
    });
    if (!updated) {
      throw new NotFoundException('Publication introuvable.');
    }
    for (const notification of mentionNotifications) {
      await this.notifications.deliver(notification);
    }
    return this.view(updated, viewerId);
  }

  /**
   * Enregistre une vue et son temps de visionnage.
   *
   * Idempotent par construction : une seule ligne par `(publication, compte)`.
   * Le temps ne peut que croître (`greatest`), `completed` ne peut que passer à
   * vrai, et le compteur public `view_count` n'est incrémenté qu'à la **première**
   * vue — un spectateur qui revient ne fabrique pas de reach supplémentaire.
   *
   * C'est le signal qui manquait au classement : sans lui, « Pour toi » ne peut
   * mesurer que les likes, donc favoriser indéfiniment le contenu ancien.
   */
  async recordView(
    publicationId: string,
    viewerId: string,
    input: RecordViewDto,
  ): Promise<{
    viewCount: number;
    watchMs: number;
    completed: boolean;
    firstView: boolean;
  }> {
    const { row: viewed } = await this.assertVisible(publicationId, viewerId);
    const watchedMs = Math.min(
      Math.max(0, Math.trunc(input.watchedMs ?? 0)),
      MAX_WATCH_MS,
    );
    const completed = input.completed === true;

    const result = await this.db.transaction(async (tx) => {
      const [before] = await tx
        .select({
          completed: publicationViews.completed,
          watchMs: publicationViews.watchMs,
        })
        .from(publicationViews)
        .where(
          and(
            eq(publicationViews.publicationId, publicationId),
            eq(publicationViews.userId, viewerId),
          ),
        );
      const [upserted] = await tx
        .insert(publicationViews)
        .values({
          publicationId,
          userId: viewerId,
          watchMs: watchedMs,
          completed,
        })
        .onConflictDoUpdate({
          target: [publicationViews.publicationId, publicationViews.userId],
          set: {
            watchMs: sql`greatest(${publicationViews.watchMs}, excluded.watch_ms)`,
            completed: sql`${publicationViews.completed} or excluded.completed`,
            viewedAt: sql`now()`,
          },
        })
        // `xmax = 0` distingue l'insertion de la mise à jour dans un upsert.
        .returning({
          inserted: sql<boolean>`(xmax = 0)`,
          watchMs: publicationViews.watchMs,
          completed: publicationViews.completed,
        });
      if (!upserted) {
        throw new NotFoundException('Publication introuvable.');
      }
      if (upserted.inserted) {
        await tx
          .update(publications)
          .set({ viewCount: sql`${publications.viewCount} + 1` })
          .where(eq(publications.id, publicationId));
      }
      return {
        ...upserted,
        wasCompleted: before?.completed === true,
        previousWatchMs: before?.watchMs ?? null,
      };
    });

    // Une vue n'incrémente le compteur qu'à la première consultation :
    // on ne notifie les pairs que dans ce cas pour limiter le bruit.
    if (result.inserted) {
      void this.broadcastStats(publicationId);
    }
    // Intérêts du spectateur : on compte le **changement de palier** de la vue
    // (zap, vue, terminée), jamais chaque requête. Un palier ne se compte donc
    // qu'une fois, même si le client renvoie la même vue ; et une vue d'abord
    // zappée puis regardée longtemps compte bien comme un intérêt. Le palier est
    // calculé sur le temps **cumulé retenu** par le serveur (`greatest`), pas sur
    // la valeur brute envoyée.
    const tier = (watchMs: number | null, done: boolean) =>
      watchMs === null ? null : actionForView(watchMs, done);
    const tierBefore = tier(result.previousWatchMs, result.wasCompleted);
    const tierAfter = actionForView(result.watchMs, result.completed);
    if (tierAfter !== null && tierAfter !== tierBefore) {
      this.rememberInterest(
        viewerId,
        viewed.authorId,
        publicationId,
        tierAfter,
      );
    }
    return {
      viewCount: await this.viewCount(publicationId),
      watchMs: result.watchMs,
      completed: result.completed,
      firstView: result.inserted,
    };
  }

  /**
   * Compte un partage de la publication (envoi en discussion, feuille de
   * partage système, copie du lien). Volontairement non idempotent : chaque
   * action de partage est un événement ; le rate limit du endpoint borne
   * les abus.
   */
  async recordShare(
    publicationId: string,
    viewerId: string,
  ): Promise<{ shareCount: number }> {
    const { row: shared } = await this.assertVisible(publicationId, viewerId);

    // Le partage entre dans le score : compteur et score dans la même
    // transaction, comme les autres interactions.
    const row = await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(publications)
        .set({ shareCount: sql`${publications.shareCount} + 1` })
        .where(eq(publications.id, publicationId))
        .returning({ shareCount: publications.shareCount });
      if (updated) {
        await this.refreshHotScore(tx, publicationId);
      }
      return updated;
    });
    if (!row) {
      throw new NotFoundException('Publication introuvable.');
    }
    // Un envoi est le signal le plus fort : recommander à quelqu'un d'autre. Pas
    // d'idempotence ici (voir plus haut) : chaque partage est un événement, et le
    // score est borné, donc des envois répétés ne le font pas exploser.
    this.rememberInterest(viewerId, shared.authorId, publicationId, 'share');
    void this.broadcastStats(publicationId);
    return { shareCount: row.shareCount };
  }

  /** Suppression logique par l'auteur, idempotente. */
  async remove(
    publicationId: string,
    viewerId: string,
  ): Promise<{ deleted: true }> {
    const { row } = await this.load(publicationId);
    if (row.authorId !== viewerId) {
      throw new ForbiddenException(
        'Seul l’auteur peut supprimer sa publication.',
      );
    }
    if (row.deletedAt) {
      return { deleted: true };
    }

    // La transaction renvoie la piste à décrémenter seulement si la suppression
    // a bien eu lieu : le compteur d'usages ne bouge qu'une fois.
    const releasedSoundId = await this.db.transaction(async (tx) => {
      const deleted = await tx
        .update(publications)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(publications.id, publicationId),
            isNull(publications.deletedAt),
          ),
        )
        .returning({ id: publications.id });
      if (deleted.length === 0) {
        return null;
      }
      await tx
        .update(users)
        .set({
          publicationCount: sql`greatest(${users.publicationCount} - 1, 0)`,
          ...(row.kind === 'reel'
            ? { reelCount: sql`greatest(${users.reelCount} - 1, 0)` }
            : {}),
        })
        .where(eq(users.id, row.authorId));
      // La suppression logique ne retire pas les octets : le worker doit purger
      // l'original, le poster et les variantes du stockage.
      await enqueuePublicationCleanup(tx, publicationId);
      if (row.quotedPublicationId) {
        // La citation comptait comme une republication de l'originale.
        await tx
          .update(publications)
          .set({
            repostCount: sql`greatest(${publications.repostCount} - 1, 0)`,
          })
          .where(eq(publications.id, row.quotedPublicationId));
        await this.refreshHotScore(tx, row.quotedPublicationId);
      }
      return row.soundId ?? null;
    });
    // La publication quitte le catalogue : la piste utilisée perd un usage.
    if (releasedSoundId) {
      await this.sounds.countUsage(releasedSoundId, -1);
    }
    this.events.emitAuthorLibraryChanged(viewerId, 'deleted');
    return { deleted: true };
  }

  /**
   * Réagit à une publication. Une seule réaction par compte : rejouer la même
   * requête ne réincrémente pas le compteur, changer de type met à jour la ligne.
   */
  async react(publicationId: string, viewerId: string, dto: ReactDto) {
    const { row, facts } = await this.assertVisible(publicationId, viewerId);
    if (facts.blocked) {
      throw new ForbiddenException('Interaction impossible avec ce compte.');
    }
    const kind = dto.kind ?? 'like';
    let notification: Awaited<
      ReturnType<SocialNotificationsService['create']>
    > = null;
    // Vrai seulement à la **première** réaction : changer de type ne compte pas.
    let firstReaction = false;

    await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(publicationReactions)
        .values({ publicationId, userId: viewerId, kind })
        .onConflictDoNothing()
        .returning({ kind: publicationReactions.kind });

      if (inserted.length === 0) {
        await tx
          .update(publicationReactions)
          .set({ kind })
          .where(
            and(
              eq(publicationReactions.publicationId, publicationId),
              eq(publicationReactions.userId, viewerId),
            ),
          );
        return;
      }
      firstReaction = true;
      await tx
        .update(publications)
        .set({ likeCount: sql`${publications.likeCount} + 1` })
        .where(eq(publications.id, publicationId));
      await tx
        .update(users)
        .set({ likeReceivedCount: sql`${users.likeReceivedCount} + 1` })
        .where(eq(users.id, row.authorId));
      await this.refreshHotScore(tx, publicationId);
      notification = await this.notifications.create(tx, {
        recipientId: row.authorId,
        actorId: viewerId,
        type: 'like',
        dedupeKey: `like:${publicationId}:${viewerId}`,
        publicationId,
      });
    });

    // Effet push hors transaction : un échec réseau ne défait pas la réaction.
    await this.notifications.deliver(notification);

    if (firstReaction) {
      this.rememberInterest(viewerId, row.authorId, publicationId, 'like');
    }
    void this.broadcastStats(publicationId);
    return {
      reaction: kind,
      likeCount: await this.likeCount(publicationId, viewerId),
    };
  }

  /**
   * Enregistre la publication (signet). Idempotent : rejouer ne réincrémente
   * pas le compteur, l'enregistrement reste privé et n'émet aucune notification.
   */
  async save(publicationId: string, viewerId: string) {
    const { row: target } = await this.assertVisible(publicationId, viewerId);
    let newlySaved = false;

    await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(publicationSaves)
        .values({ publicationId, userId: viewerId })
        .onConflictDoNothing()
        .returning({ userId: publicationSaves.userId });
      if (inserted.length === 0) {
        return;
      }
      newlySaved = true;
      await tx
        .update(publications)
        .set({ saveCount: sql`${publications.saveCount} + 1` })
        .where(eq(publications.id, publicationId));
      await this.refreshHotScore(tx, publicationId);
    });

    if (newlySaved) {
      this.rememberInterest(viewerId, target.authorId, publicationId, 'save');
    }
    void this.broadcastStats(publicationId);
    return { saved: true, saveCount: await this.saveCount(publicationId) };
  }

  /** Retire l'enregistrement, idempotent. */
  async unsave(publicationId: string, viewerId: string) {
    await this.assertVisible(publicationId, viewerId);

    await this.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(publicationSaves)
        .where(
          and(
            eq(publicationSaves.publicationId, publicationId),
            eq(publicationSaves.userId, viewerId),
          ),
        )
        .returning({ userId: publicationSaves.userId });
      if (deleted.length === 0) {
        return;
      }
      await tx
        .update(publications)
        .set({ saveCount: sql`greatest(${publications.saveCount} - 1, 0)` })
        .where(eq(publications.id, publicationId));
      await this.refreshHotScore(tx, publicationId);
    });

    void this.broadcastStats(publicationId);
    return { saved: false, saveCount: await this.saveCount(publicationId) };
  }

  /**
   * Republie la publication sur son propre profil. Idempotent par couple
   * `(publication, reposteur)` ; l'auteur est notifié une seule fois.
   */
  async repost(publicationId: string, viewerId: string) {
    const { row, facts } = await this.assertVisible(publicationId, viewerId);
    if (facts.blocked) {
      throw new ForbiddenException('Interaction impossible avec ce compte.');
    }
    if (row.authorId === viewerId) {
      throw new BadRequestException(
        'On ne peut pas republier sa propre publication.',
      );
    }

    let notification: Awaited<
      ReturnType<SocialNotificationsService['create']>
    > = null;
    let newlyReposted = false;

    await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(publicationReposts)
        .values({ publicationId, userId: viewerId })
        .onConflictDoNothing()
        .returning({ userId: publicationReposts.userId });
      if (inserted.length === 0) {
        return;
      }
      newlyReposted = true;
      await tx
        .update(publications)
        .set({ repostCount: sql`${publications.repostCount} + 1` })
        .where(eq(publications.id, publicationId));
      await this.refreshHotScore(tx, publicationId);
      notification = await this.notifications.create(tx, {
        recipientId: row.authorId,
        actorId: viewerId,
        type: 'repost',
        dedupeKey: `repost:${publicationId}:${viewerId}`,
        publicationId,
      });
    });

    // Effet push hors transaction : un échec réseau ne défait pas le repost.
    await this.notifications.deliver(notification);

    if (newlyReposted) {
      this.rememberInterest(viewerId, row.authorId, publicationId, 'repost');
    }
    void this.broadcastStats(publicationId);
    return {
      reposted: true,
      repostCount: await this.repostCount(publicationId),
    };
  }

  /** Retire la republication, idempotent. */
  async unrepost(publicationId: string, viewerId: string) {
    await this.assertVisible(publicationId, viewerId);

    await this.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(publicationReposts)
        .where(
          and(
            eq(publicationReposts.publicationId, publicationId),
            eq(publicationReposts.userId, viewerId),
          ),
        )
        .returning({ userId: publicationReposts.userId });
      if (deleted.length === 0) {
        return;
      }
      await tx
        .update(publications)
        .set({ repostCount: sql`greatest(${publications.repostCount} - 1, 0)` })
        .where(eq(publications.id, publicationId));
      await this.refreshHotScore(tx, publicationId);
    });

    void this.broadcastStats(publicationId);
    return {
      reposted: false,
      repostCount: await this.repostCount(publicationId),
    };
  }

  /** Retire la réaction, idempotent. */
  async unreact(publicationId: string, viewerId: string) {
    const { row } = await this.assertVisible(publicationId, viewerId);

    await this.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(publicationReactions)
        .where(
          and(
            eq(publicationReactions.publicationId, publicationId),
            eq(publicationReactions.userId, viewerId),
          ),
        )
        .returning({ kind: publicationReactions.kind });

      if (deleted.length === 0) {
        return;
      }
      await tx
        .update(publications)
        .set({ likeCount: sql`greatest(${publications.likeCount} - 1, 0)` })
        .where(eq(publications.id, publicationId));
      await tx
        .update(users)
        .set({
          likeReceivedCount: sql`greatest(${users.likeReceivedCount} - 1, 0)`,
        })
        .where(eq(users.id, row.authorId));
      await this.refreshHotScore(tx, publicationId);
    });

    void this.broadcastStats(publicationId);
    return {
      reaction: null,
      likeCount: await this.likeCount(publicationId, viewerId),
    };
  }

  /** Commente ou répond. Idempotent par `(auteur, clientId)`. */
  async comment(
    publicationId: string,
    viewerId: string,
    dto: CreateCommentDto,
  ): Promise<CommentView> {
    const body = (dto.body ?? '').trim();
    const { row, facts } = await this.assertVisible(publicationId, viewerId);
    if (row.commentsDisabled && row.authorId !== viewerId) {
      throw new ForbiddenException(
        'Les commentaires sont désactivés pour cette publication.',
      );
    }

    // Pièce jointe : sticker de catalogue, ou asset image/audio `ready` du
    // compte. Un commentaire sans corps ni pièce jointe est refusé.
    let kind: 'text' | 'audio' | 'image' | 'sticker' = 'text';
    let mediaAssetId: string | null = null;
    let voiceMediaAssetId: string | null = null;
    let stickerRef: string | null = null;
    if (dto.stickerRef) {
      if (!/^[\w-]+\/[\w-]+$/.test(dto.stickerRef)) {
        throw new BadRequestException('Sticker invalide.');
      }
      kind = 'sticker';
      stickerRef = dto.stickerRef;
    } else if (dto.mediaAssetId) {
      const [asset] = await this.db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.id, dto.mediaAssetId));
      if (
        !asset ||
        asset.ownerId !== viewerId ||
        (asset.status !== 'ready' && asset.status !== 'uploaded') ||
        asset.deletedAt !== null ||
        (asset.kind !== 'image' && asset.kind !== 'audio')
      ) {
        throw new BadRequestException('Média introuvable ou pas encore prêt.');
      }
      kind = asset.kind;
      mediaAssetId = asset.id;
    }

    // Note vocale : légende d'une photo/sticker, ou pièce jointe principale
    // quand elle est seule (commentaire purement vocal, corps = légende).
    if (dto.voiceMediaAssetId) {
      const [voiceAsset] = await this.db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.id, dto.voiceMediaAssetId));
      if (
        !voiceAsset ||
        voiceAsset.ownerId !== viewerId ||
        (voiceAsset.status !== 'ready' && voiceAsset.status !== 'uploaded') ||
        voiceAsset.deletedAt !== null ||
        voiceAsset.kind !== 'audio' ||
        voiceAsset.id === mediaAssetId
      ) {
        throw new BadRequestException(
          'Note vocale introuvable ou pas encore prête.',
        );
      }
      if (!mediaAssetId && !stickerRef) {
        kind = 'audio';
        mediaAssetId = voiceAsset.id;
      } else if (kind === 'audio') {
        throw new BadRequestException('Une seule note vocale par commentaire.');
      } else {
        voiceMediaAssetId = voiceAsset.id;
      }
    }

    if (!mediaAssetId && !stickerRef && body.length === 0) {
      throw new BadRequestException('Le commentaire ne peut pas être vide.');
    }

    const [settings] = await this.db
      .select({ commentPermission: userSocialSettings.commentPermission })
      .from(userSocialSettings)
      .where(eq(userSocialSettings.userId, row.authorId));
    if (!canInteract(settings?.commentPermission ?? 'everyone', facts)) {
      throw new ForbiddenException(
        'Ce compte n’autorise pas les commentaires.',
      );
    }

    let parentAuthorId: string | null = null;
    let created: PublicationCommentNotification[] = [];
    const inserted = await this.db.transaction(async (tx) => {
      if (dto.parentId) {
        const [parent] = await tx
          .select({
            id: comments.id,
            publicationId: comments.publicationId,
            authorId: comments.authorId,
          })
          .from(comments)
          .innerJoin(users, eq(users.id, comments.authorId))
          .where(
            and(
              eq(comments.id, dto.parentId),
              visibleCommentCondition(),
              visibleCommentAuthorCondition(viewerId),
            ),
          )
          .for('update');
        if (!parent || parent.publicationId !== publicationId) {
          throw new NotFoundException('Commentaire parent introuvable.');
        }
        parentAuthorId = parent.authorId;
      }
      const [publication] = await tx
        .select({
          id: publications.id,
          authorId: publications.authorId,
          commentsDisabled: publications.commentsDisabled,
          deletedAt: publications.deletedAt,
          moderationStatus: publications.moderationStatus,
        })
        .from(publications)
        .where(eq(publications.id, publicationId))
        .for('update');
      if (
        !publication ||
        publication.deletedAt ||
        publication.moderationStatus === 'removed' ||
        publication.moderationStatus === 'flagged'
      ) {
        throw new NotFoundException('Publication introuvable.');
      }
      if (publication.commentsDisabled && publication.authorId !== viewerId) {
        throw new ForbiddenException(
          'Les commentaires sont désactivés pour cette publication.',
        );
      }
      const [comment] = await tx
        .insert(comments)
        .values({
          publicationId,
          authorId: viewerId,
          parentId: dto.parentId ?? null,
          kind,
          body,
          mediaAssetId,
          voiceMediaAssetId,
          stickerRef,
          clientId: dto.clientId,
        })
        .onConflictDoNothing()
        .returning();

      if (!comment) {
        return null;
      }
      await tx
        .update(publications)
        .set({ commentCount: sql`${publications.commentCount} + 1` })
        .where(eq(publications.id, publicationId));
      if (comment.parentId) {
        await tx
          .update(comments)
          .set({ replyCount: sql`${comments.replyCount} + 1` })
          .where(
            and(eq(comments.id, comment.parentId), isNull(comments.deletedAt)),
          );
      }
      await this.refreshHotScore(tx, publicationId);
      const tagged =
        body.length > 0
          ? await this.applyCommentTags(
              tx,
              body,
              viewerId,
              publicationId,
              comment.id,
            )
          : [];
      const notifications = [
        await this.notifications.create(tx, {
          recipientId: row.authorId,
          actorId: viewerId,
          type: 'comment',
          dedupeKey: `comment:${comment.id}`,
          publicationId,
          commentId: comment.id,
        }),
      ];
      if (
        comment.parentId &&
        parentAuthorId &&
        parentAuthorId !== row.authorId
      ) {
        notifications.push(
          await this.notifications.create(tx, {
            recipientId: parentAuthorId,
            actorId: viewerId,
            type: 'reply',
            dedupeKey: `reply:${comment.id}:${parentAuthorId}`,
            publicationId,
            commentId: comment.id,
          }),
        );
      }
      created = [
        ...notifications.filter(
          (item): item is NonNullable<typeof item> => item !== null,
        ),
        ...tagged,
      ];
      return comment;
    });

    for (const notification of created) {
      await this.notifications.deliver(notification);
    }
    // Un commentaire rejoué (même `clientId`) ne recrée rien : on ne compte
    // l'intérêt que pour un commentaire réellement créé.
    if (inserted) {
      this.rememberInterest(viewerId, row.authorId, publicationId, 'comment');
    }

    const view = inserted
      ? await this.loadCommentView(inserted.id, viewerId)
      : await this.loadExistingCommentView(dto.clientId, viewerId);
    // Le salon est scopé par publication et n'accueille que des viewers ayant
    // passé la même vérification de visibilité que la route REST.
    this.events.emitCommentCreated(publicationId, view);
    void this.broadcastStats(publicationId);
    return view;
  }

  /** Rejeu idempotent : le commentaire existe déjà pour ce `clientId`. */
  private async loadExistingCommentView(
    clientId: string,
    viewerId: string,
  ): Promise<CommentView> {
    const [existing] = await this.db
      .select()
      .from(comments)
      .where(
        and(
          eq(comments.authorId, viewerId),
          eq(comments.clientId, clientId),
          visibleCommentCondition(),
        ),
      );
    if (!existing) {
      throw new ForbiddenException('Commentaire en conflit.');
    }
    return this.loadCommentView(existing.id, viewerId);
  }

  /**
   * Commentaires d'une publication, paginés par curseur.
   *
   * `sort=top` classe par pertinence (likes − dislikes, puis ancienneté) ;
   * `sort=recent` renvoie les plus récents d'abord. Les commentaires épinglés
   * par l'auteur de la publication sont exclus de la pagination et renvoyés à
   * part dans `pinned`, pour rester collés en tête quel que soit le tri.
   */
  async listComments(
    publicationId: string,
    viewerId: string,
    limit: number,
    cursor?: string,
    sort: CommentSort = 'top',
  ): Promise<CommentPage> {
    await this.assertVisible(publicationId, viewerId);
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);

    const conditions: SQL[] = [
      eq(comments.publicationId, publicationId),
      visibleCommentCondition(),
      visibleCommentAuthorCondition(viewerId),
      isNull(comments.parentId),
      isNull(comments.pinnedAt),
    ];
    if (sort === 'top') {
      return this.listTopComments(
        publicationId,
        viewerId,
        bounded,
        cursor,
        conditions,
      );
    }
    if (cursor) {
      const after = decodeCommentCursor(cursor);
      if (after.sort !== sort) {
        throw new BadRequestException(
          'Curseur incompatible avec le tri demandé.',
        );
      }
      conditions.push(
        sql`(${comments.createdAt}, ${comments.id}) < (${after.createdAtText}::timestamptz, ${after.id})`,
      );
    }

    const rows = await this.commentViewSelect(viewerId)
      .where(and(...conditions))
      .orderBy(desc(comments.createdAt), desc(comments.id))
      .limit(bounded + 1);

    const page = rows.slice(0, bounded);
    const last = page.at(-1);
    return {
      pinned: await this.pinnedComments(publicationId, viewerId),
      items: await this.hydrateCommentViews(page, viewerId),
      nextCursor:
        rows.length > bounded && last
          ? encodeCommentCursor(
              sort,
              last.score,
              last.createdAtText,
              last.comment.id,
            )
          : null,
    };
  }

  /** Figère l'ordre « Top » : les likes ne doivent pas déplacer une page à l'autre. */
  private async listTopComments(
    publicationId: string,
    viewerId: string,
    limit: number,
    cursor: string | undefined,
    conditions: SQL[],
  ): Promise<CommentPage> {
    let ids: string[];
    let sessionId: string | null = null;
    let offset = 0;

    if (cursor) {
      const decoded = decodeCommentSessionCursor(cursor);
      const [session] = await this.db
        .select({
          id: commentSessions.id,
          userId: commentSessions.userId,
          publicationId: commentSessions.publicationId,
          commentIds: commentSessions.commentIds,
          expiresAt: commentSessions.expiresAt,
        })
        .from(commentSessions)
        .where(eq(commentSessions.id, decoded.sessionId))
        .limit(1);
      if (
        !session ||
        session.userId !== viewerId ||
        session.publicationId !== publicationId ||
        session.expiresAt.getTime() <= Date.now() ||
        decoded.offset > session.commentIds.length
      ) {
        throw new BadRequestException(
          'Curseur de commentaires invalide ou expiré.',
        );
      }
      ids = session.commentIds;
      sessionId = session.id;
      offset = decoded.offset;
    } else {
      const rows = await this.db
        .select({ id: comments.id })
        .from(comments)
        .innerJoin(users, eq(users.id, comments.authorId))
        .where(and(...conditions))
        .orderBy(
          desc(commentScoreSql().score),
          asc(comments.createdAt),
          asc(comments.id),
        );
      ids = rows.map((row) => row.id);
      if (ids.length > limit) {
        const [session] = await this.db
          .insert(commentSessions)
          .values({
            userId: viewerId,
            publicationId,
            commentIds: ids,
            expiresAt: new Date(Date.now() + COMMENT_SESSION_TTL_MS),
          })
          .returning({ id: commentSessions.id });
        sessionId = session.id;
      }
    }

    const items: CommentView[] = [];
    const emitted = new Set<string>();
    while (offset < ids.length && items.length < limit) {
      const chunk = ids.slice(offset, offset + Math.max(limit, 20));
      const rows = await this.commentViewSelect(viewerId).where(
        and(
          eq(comments.publicationId, publicationId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
          isNull(comments.parentId),
          isNull(comments.pinnedAt),
          inArray(comments.id, chunk),
        ),
      );
      const views = await this.hydrateCommentViews(rows, viewerId);
      const byId = new Map(views.map((view) => [view.id, view]));
      for (const [index, id] of chunk.entries()) {
        const view = byId.get(id);
        if (view && !emitted.has(id)) {
          emitted.add(id);
          items.push(view);
          if (items.length === limit) {
            offset += index + 1;
            break;
          }
        }
      }
      if (items.length < limit) {
        offset += chunk.length;
      }
    }

    return {
      pinned: await this.pinnedComments(publicationId, viewerId),
      items,
      nextCursor:
        sessionId && offset < ids.length
          ? encodeCommentSessionCursor(sessionId, offset)
          : null,
    };
  }

  /**
   * Réponses directes d'un commentaire, paginées du plus ancien au plus récent
   * (comme un fil de discussion). Le commentaire cible doit exister
   * et sa publication être visible.
   */
  async listCommentReplies(
    commentId: string,
    viewerId: string,
    limit: number,
    cursor?: string,
  ): Promise<CommentPage> {
    const [root] = await this.db
      .select({ id: comments.id, publicationId: comments.publicationId })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.id, commentId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
        ),
      );
    if (!root) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    await this.assertVisible(root.publicationId, viewerId);
    const bounded = Math.min(Math.max(1, limit), MAX_LIMIT);

    const conditions: SQL[] = [
      eq(comments.publicationId, root.publicationId),
      eq(comments.parentId, commentId),
      visibleCommentCondition(),
      visibleCommentAuthorCondition(viewerId),
    ];
    if (cursor) {
      const after = decodeCommentCursor(cursor);
      conditions.push(
        sql`(${comments.createdAt}, ${comments.id}) > (${after.createdAtText}::timestamptz, ${after.id})`,
      );
    }

    const rows = await this.commentViewSelect(viewerId)
      .where(and(...conditions))
      .orderBy(asc(comments.createdAt), asc(comments.id))
      .limit(bounded + 1);

    const page = rows.slice(0, bounded);
    const last = page.at(-1);
    return {
      pinned: [],
      items: await this.hydrateCommentViews(page, viewerId),
      nextCursor:
        rows.length > bounded && last
          ? encodeCommentCursor(
              'recent',
              last.score,
              last.createdAtText,
              last.comment.id,
            )
          : null,
    };
  }

  /**
   * Épingle ou désépingle un commentaire racine. Réservé à l'auteur de la
   * publication, idempotent : renvoyer le même état ne change rien.
   */
  async pinComment(
    commentId: string,
    viewerId: string,
    pinned: boolean,
  ): Promise<CommentView> {
    const [target] = await this.db
      .select({ publicationId: comments.publicationId })
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);
    if (!target) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`comment-pin:${target.publicationId}`}, 0))`,
      );
      const [row] = await tx
        .select({
          id: comments.id,
          parentId: comments.parentId,
          publicationAuthorId: publications.authorId,
          publicationId: comments.publicationId,
          pinnedAt: comments.pinnedAt,
        })
        .from(comments)
        .innerJoin(publications, eq(publications.id, comments.publicationId))
        .innerJoin(users, eq(users.id, comments.authorId))
        .where(
          and(
            eq(comments.id, commentId),
            visibleCommentCondition(),
            visibleCommentAuthorCondition(viewerId),
          ),
        );
      if (!row) {
        throw new NotFoundException('Commentaire introuvable.');
      }
      if (row.publicationAuthorId !== viewerId) {
        throw new ForbiddenException(
          'Seul l’auteur de la publication peut épingler.',
        );
      }
      if (row.parentId) {
        throw new BadRequestException(
          'Seule une réponse de premier niveau peut être épinglée.',
        );
      }
      if (pinned && !row.pinnedAt) {
        const [{ value: pinnedCount } = { value: 0 }] = await tx
          .select({ value: count() })
          .from(comments)
          .innerJoin(users, eq(users.id, comments.authorId))
          .where(
            and(
              eq(comments.publicationId, row.publicationId),
              visibleCommentCondition(),
              visibleCommentAuthorCondition(viewerId),
              isNull(comments.parentId),
              isNotNull(comments.pinnedAt),
            ),
          );
        if (pinnedCount >= MAX_PINNED_COMMENTS) {
          throw new BadRequestException(
            'Limite de commentaires épinglés atteinte.',
          );
        }
      }
      const updated = await tx
        .update(comments)
        .set({ pinnedAt: pinned ? (row.pinnedAt ?? new Date()) : null })
        .where(and(eq(comments.id, commentId), visibleCommentCondition()))
        .returning({ id: comments.id });
      if (updated.length === 0) {
        throw new NotFoundException('Commentaire introuvable.');
      }
    });
    const view = await this.loadCommentView(commentId, viewerId);
    this.events.emitCommentUpdated(view);
    return view;
  }

  /** Réaction emoji sur un commentaire : une seule par compte, type modifiable. */
  async reactComment(
    commentId: string,
    viewerId: string,
    kind: CommentReactionKind | null,
  ): Promise<CommentView> {
    const [row] = await this.db
      .select({
        publicationId: comments.publicationId,
        authorId: comments.authorId,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.id, commentId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
        ),
      );
    if (!row) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    const { facts } = await this.assertVisible(row.publicationId, viewerId);
    if (facts.blocked) {
      throw new ForbiddenException('Interaction impossible avec ce compte.');
    }

    let notification: Awaited<
      ReturnType<SocialNotificationsService['create']>
    > = null;
    await this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: comments.id })
        .from(comments)
        .where(and(eq(comments.id, commentId), visibleCommentCondition()))
        .for('update');
      if (!locked) {
        throw new NotFoundException('Commentaire introuvable.');
      }
      if (kind === null) {
        await tx
          .delete(commentReactions)
          .where(
            and(
              eq(commentReactions.commentId, commentId),
              eq(commentReactions.userId, viewerId),
            ),
          );
        return;
      }
      const inserted = await tx
        .insert(commentReactions)
        .values({ commentId, userId: viewerId, kind })
        .onConflictDoNothing()
        .returning({ commentId: commentReactions.commentId });
      if (inserted.length === 0) {
        await tx
          .update(commentReactions)
          .set({ kind })
          .where(
            and(
              eq(commentReactions.commentId, commentId),
              eq(commentReactions.userId, viewerId),
            ),
          );
        return;
      }
      notification = await this.notifications.create(tx, {
        recipientId: row.authorId,
        actorId: viewerId,
        type: 'like',
        dedupeKey: `comment-react:${commentId}:${viewerId}`,
        publicationId: row.publicationId,
        commentId,
      });
    });

    await this.notifications.deliver(notification);
    const view = await this.loadCommentView(commentId, viewerId);
    this.events.emitCommentUpdated(view);
    return view;
  }

  /** Commentaires racines épinglés, du plus récemment épinglé au plus ancien. */
  private async pinnedComments(
    publicationId: string,
    viewerId: string,
  ): Promise<CommentView[]> {
    const rows = await this.commentViewSelect(viewerId)
      .where(
        and(
          eq(comments.publicationId, publicationId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
          isNull(comments.parentId),
          isNotNull(comments.pinnedAt),
        ),
      )
      .orderBy(
        desc(comments.pinnedAt),
        asc(comments.createdAt),
        asc(comments.id),
      )
      .limit(MAX_PINNED_COMMENTS);
    return this.hydrateCommentViews(rows, viewerId);
  }

  /**
   * Sélecteur commun des colonnes d'un commentaire enrichi (auteur, score,
   * état like/dislike du visiteur). Les filtrages et tris restent à la charge
   * de l'appelant.
   */
  private commentViewSelect(viewerId: string) {
    const { dislikes, score } = commentScoreSql();
    return this.db
      .select({
        comment: comments,
        author: this.authorFields(),
        createdAtText: sql<string>`${comments.createdAt}::text`,
        dislikeCount: dislikes,
        score,
        ...followStateSql(viewerId, comments.authorId),
        viewerLiked: sql<boolean>`exists (
          select 1 from ${commentLikes}
          where ${commentLikes.commentId} = ${comments.id} and ${commentLikes.userId} = ${viewerId}
        )`,
        viewerDisliked: sql<boolean>`exists (
          select 1 from ${commentDislikes}
          where ${commentDislikes.commentId} = ${comments.id} and ${commentDislikes.userId} = ${viewerId}
        )`,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId));
  }

  /**
   * Transforme les lignes du sélecteur en vues et joint les réactions emoji :
   * compteurs agrégés par kind pour toute la page, plus la réaction du visiteur.
   */
  private async hydrateCommentViews<
    T extends {
      comment: typeof comments.$inferSelect;
      author: AuthorCard;
      viewerLiked: boolean;
      viewerDisliked: boolean;
      dislikeCount: number;
      score: number;
      following: boolean;
      followedBy: boolean;
    },
  >(rows: T[], viewerId: string): Promise<CommentView[]> {
    const ids = rows.map((row) => row.comment.id);
    const counts = new Map<string, Map<CommentReactionKind, number>>();
    const mine = new Map<string, CommentReactionKind>();
    if (ids.length > 0) {
      const grouped = await this.db
        .select({
          commentId: commentReactions.commentId,
          kind: commentReactions.kind,
          count: sql<number>`count(*)::int`,
        })
        .from(commentReactions)
        .where(inArray(commentReactions.commentId, ids))
        .groupBy(commentReactions.commentId, commentReactions.kind);
      for (const row of grouped) {
        const byKind =
          counts.get(row.commentId) ?? new Map<CommentReactionKind, number>();
        byKind.set(row.kind, row.count);
        counts.set(row.commentId, byKind);
      }
      const own = await this.db
        .select({
          commentId: commentReactions.commentId,
          kind: commentReactions.kind,
        })
        .from(commentReactions)
        .where(
          and(
            inArray(commentReactions.commentId, ids),
            eq(commentReactions.userId, viewerId),
          ),
        );
      for (const row of own) {
        mine.set(row.commentId, row.kind);
      }
    }

    // Pièces jointes média : une requête pour toute la page, URL signée —
    // un commentaire n'hérite jamais de l'URL publique d'une publication,
    // même si le compte est public (le média appartient au commentateur).
    const assetIds = [
      ...new Set(
        rows
          .flatMap((row) => [
            row.comment.mediaAssetId,
            row.comment.voiceMediaAssetId,
          ])
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
    const assets = new Map<
      string,
      {
        url: string | null;
        mime: string;
        durationMs: number | null;
        width: number | null;
        height: number | null;
      }
    >();
    if (assetIds.length > 0 && this.storage.isConfigured()) {
      const found = await this.db
        .select()
        .from(mediaAssets)
        .where(
          and(inArray(mediaAssets.id, assetIds), isNull(mediaAssets.deletedAt)),
        );
      await Promise.all(
        found.map(async (asset) => {
          const url = await this.storage.presignGet(asset.storageKey);
          assets.set(asset.id, {
            url,
            mime: asset.mime,
            durationMs: asset.durationMs,
            width: asset.width,
            height: asset.height,
          });
        }),
      );
    }

    return rows.map((row) => {
      const byKind = counts.get(row.comment.id);
      const reactions = COMMENT_REACTION_ORDER.flatMap((kind) => {
        const count = byKind?.get(kind) ?? 0;
        return count > 0 ? [{ kind, count }] : [];
      });
      const media = row.comment.mediaAssetId
        ? assets.get(row.comment.mediaAssetId)
        : undefined;
      const voiceMedia = row.comment.voiceMediaAssetId
        ? assets.get(row.comment.voiceMediaAssetId)
        : undefined;
      const voice = voiceMedia
        ? {
            url: voiceMedia.url,
            mime: voiceMedia.mime,
            durationMs: voiceMedia.durationMs,
          }
        : null;
      const attachment =
        row.comment.kind === 'sticker' && row.comment.stickerRef
          ? {
              kind: 'sticker' as const,
              url: null,
              mime: null,
              durationMs: null,
              width: null,
              height: null,
              stickerRef: row.comment.stickerRef,
              voice,
            }
          : row.comment.kind !== 'text' && media
            ? {
                kind: row.comment.kind as 'image' | 'audio',
                url: media.url,
                mime: media.mime,
                durationMs: media.durationMs,
                width: media.width,
                height: media.height,
                stickerRef: null,
                voice,
              }
            : null;
      return {
        id: row.comment.id,
        publicationId: row.comment.publicationId,
        parentId: row.comment.parentId,
        kind: row.comment.kind,
        body: row.comment.body,
        attachment,
        createdAt: row.comment.createdAt,
        author: {
          ...row.author,
          following: row.following,
          followedBy: row.followedBy,
        },
        likeCount: row.comment.likeCount,
        replyCount: row.comment.replyCount,
        viewerLiked: row.viewerLiked,
        viewerDisliked: row.viewerDisliked,
        dislikeCount: row.dislikeCount,
        score: row.score,
        pinned: row.comment.pinnedAt !== null,
        reactions,
        viewerReaction: mine.get(row.comment.id) ?? null,
      };
    });
  }

  /** Suppression logique par l'auteur du commentaire ou de la publication. */
  async removeComment(
    commentId: string,
    viewerId: string,
  ): Promise<{ deleted: true }> {
    const [row] = await this.db
      .select({
        id: comments.id,
        parentId: comments.parentId,
        publicationId: comments.publicationId,
        authorId: comments.authorId,
        publicationAuthorId: publications.authorId,
        deletedAt: comments.deletedAt,
      })
      .from(comments)
      .innerJoin(publications, eq(publications.id, comments.publicationId))
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.id, commentId),
          inArray(comments.moderationStatus, ['pending', 'approved']),
          visibleCommentAuthorCondition(viewerId),
        ),
      );
    if (!row) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    if (row.authorId !== viewerId && row.publicationAuthorId !== viewerId) {
      throw new ForbiddenException('Suppression non autorisée.');
    }
    if (row.deletedAt) {
      return { deleted: true };
    }
    const deleted = await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(comments)
        .set({ deletedAt: new Date() })
        .where(and(eq(comments.id, commentId), visibleCommentCondition()))
        .returning({ id: comments.id });
      if (updated.length === 0) {
        return false;
      }
      await tx
        .update(publications)
        .set({
          commentCount: sql`greatest(${publications.commentCount} - 1, 0)`,
        })
        .where(eq(publications.id, row.publicationId));
      if (row.parentId) {
        await tx
          .update(comments)
          .set({ replyCount: sql`greatest(${comments.replyCount} - 1, 0)` })
          .where(
            and(eq(comments.id, row.parentId), isNull(comments.deletedAt)),
          );
      }
      await this.refreshHotScore(tx, row.publicationId);
      return true;
    });
    if (deleted) {
      this.events.emitCommentDeleted(row.publicationId, commentId);
      void this.broadcastStats(row.publicationId);
    }
    return { deleted: true };
  }

  /** Visibilité d'une publication pour les salons temps réel (gateway). */
  async assertVisiblePublication(
    publicationId: string,
    viewerId: string,
  ): Promise<void> {
    await this.assertVisible(publicationId, viewerId);
  }

  /**
   * Charge la publication et applique la visibilité. 404 pour ne rien fuiter.
   *
   * Deux règles au-delà de `canViewPublication`, pour rester aligné sur le SQL du
   * fil (`visiblePublicationConditions`) : un compte privé ne diffuse rien hors
   * de ses abonnés acceptés, même une publication `public`, et un compte en
   * cours de suppression n'expose plus rien. Sans cela, le détail d'une
   * publication restait accessible alors que le fil la masquait.
   */
  /**
   * Normalise la composition des médias envoyée par l'éditeur.
   *
   * Une liste absente donne un rendu brut pour tous les médias, ce qui conserve
   * le comportement des publications existantes. Une liste plus longue que les
   * médias est refusée plutôt que tronquée : c'est le signe d'un client qui
   * désynchronise `assetIds` et `mediaEdits`, et le taire produirait un cadrage
   * appliqué au mauvais média.
   */
  private normalizeMediaEdits(
    edits: MediaEditDto[] | undefined,
    mediaCount: number,
  ): MediaEdit[] {
    const result: MediaEdit[] = Array.from({ length: mediaCount }, () =>
      pristineMediaEdit(),
    );
    if (!edits || edits.length === 0) {
      return result;
    }
    if (edits.length > mediaCount) {
      throw new BadRequestException(
        'La composition des médias ne correspond pas aux médias fournis.',
      );
    }
    for (const [index, edit] of edits.entries()) {
      const normalized = normalizeMediaEdit(edit);
      if (!normalized.ok) {
        throw new BadRequestException(normalized.message);
      }
      result[index] = normalized.value;
    }
    return result;
  }

  /**
   * Couverture d'une vidéo : `null` laisse le poster automatique. Un libellé
   * n'est accepté que sur une vidéo seule — un carrousel n'a pas d'une
   * couverture — et doit désigner une frame produite (`poster` ou
   * `poster:<n>`), pas une clé libre.
   */
  private resolvePosterKey(
    posterKey: string | null | undefined,
    mediaCount: number,
  ): string | null {
    if (posterKey === undefined || posterKey === null) {
      return null;
    }
    const clean = posterKey.trim();
    if (clean.length === 0) {
      return null;
    }
    if (mediaCount !== 1) {
      throw new BadRequestException(
        'La couverture ne s’applique qu’à une vidéo seule.',
      );
    }
    if (!POSTER_KEY_PATTERN.test(clean)) {
      throw new BadRequestException('Couverture inconnue.');
    }
    return clean;
  }

  /**
   * Valide la couverture personnalisée d'une vidéo : doit référencer une
   * image prête, appartenant à l'auteur, et seule une publication à un
   * média (une vidéo) peut en avoir une — jamais un carrousel. Contrairement
   * à `resolvePosterKey` (qui ne vérifie qu'un format de libellé), la
   * couverture pointe un asset distinct : sans ce contrôle, un client
   * pourrait référencer l'image de n'importe quel autre compte.
   */
  private async resolveCoverAssetId(
    tx: Database | Parameters<Parameters<Database['transaction']>[0]>[0],
    authorId: string,
    coverAssetId: string | null,
    primaryAssetKind: string | undefined,
    slideCount: number,
  ): Promise<string | null> {
    if (coverAssetId === null) {
      return null;
    }
    if (slideCount !== 1) {
      throw new BadRequestException(
        'La couverture personnalisée ne s’applique pas à un carrousel.',
      );
    }
    if (primaryAssetKind !== 'video') {
      throw new BadRequestException(
        'La couverture personnalisée ne s’applique qu’à une vidéo seule.',
      );
    }
    const [cover] = await tx
      .select({
        id: mediaAssets.id,
        kind: mediaAssets.kind,
        status: mediaAssets.status,
      })
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.id, coverAssetId),
          eq(mediaAssets.ownerId, authorId),
          isNull(mediaAssets.deletedAt),
        ),
      );
    if (!cover || cover.kind !== 'image' || cover.status !== 'ready') {
      throw new BadRequestException(
        'Couverture introuvable ou pas encore prête.',
      );
    }
    return cover.id;
  }

  private async assertVisible(
    publicationId: string,
    viewerId: string,
  ): Promise<{ row: PublicationRow; facts: SocialViewer }> {
    const { row } = await this.load(publicationId);
    const facts = await this.follows.viewerFacts(viewerId, row.authorId);
    const visible = canViewPublication(
      {
        authorId: row.authorId,
        visibility: row.visibility,
        moderationStatus: row.moderationStatus,
        deleted: row.deletedAt !== null,
      },
      facts,
    );
    if (!visible) {
      throw new NotFoundException('Publication introuvable.');
    }
    const isAuthor = row.authorId === viewerId;
    if (!isAuthor && facts.isModerator !== true) {
      const [author] = await this.db
        .select({
          privateAccount: users.privateAccount,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, row.authorId));
      const hiddenByAuthor =
        author?.privateAccount === true && !facts.isFollower;
      if (hiddenByAuthor || author?.deletedAt) {
        throw new NotFoundException('Publication introuvable.');
      }
    }
    return { row, facts };
  }

  private async load(publicationId: string): Promise<{ row: PublicationRow }> {
    const [row] = await this.db
      .select()
      .from(publications)
      .where(eq(publications.id, publicationId));
    if (!row) {
      throw new NotFoundException('Publication introuvable.');
    }
    return { row };
  }

  /**
   * Réévalue l'originale d'une citation au moment de la lecture. Une ligne
   * persistée ne vaut pas autorisation : modération, suppression, compte privé,
   * visibilité et blocages peuvent avoir changé depuis la création de la citation.
   */
  private async loadVisibleQuote(
    publicationId: string,
    viewerId: string | null,
  ): Promise<PublicationView['quoted']> {
    const [original] = await this.db
      .select({
        id: publications.id,
        authorId: publications.authorId,
        caption: publications.caption,
        visibility: publications.visibility,
        moderationStatus: publications.moderationStatus,
        deletedAt: publications.deletedAt,
        authorUsername: users.username,
        authorDisplayName: users.displayName,
        authorPrivateAccount: users.privateAccount,
        authorDeletedAt: users.deletedAt,
      })
      .from(publications)
      .innerJoin(users, eq(users.id, publications.authorId))
      .where(eq(publications.id, publicationId));
    if (!original) {
      return null;
    }
    const viewer = await this.follows.viewerFacts(viewerId, original.authorId);
    if (
      !canViewQuotedOriginal(
        {
          authorId: original.authorId,
          visibility: original.visibility,
          moderationStatus: original.moderationStatus,
          deleted: original.deletedAt !== null,
          authorPrivateAccount: original.authorPrivateAccount,
          authorDeleted: original.authorDeletedAt !== null,
        },
        viewer,
      )
    ) {
      return null;
    }
    return {
      id: original.id,
      authorUsername: original.authorUsername,
      authorDisplayName: original.authorDisplayName,
      caption: original.caption,
    };
  }

  private async view(
    row: PublicationRow,
    viewerId: string,
  ): Promise<PublicationView> {
    const [authorRow] = await this.db
      .select({ ...this.authorFields(), privateAccount: users.privateAccount })
      .from(users)
      .where(eq(users.id, row.authorId));
    const author: AuthorCard = authorRow
      ? {
          id: authorRow.id,
          username: authorRow.username,
          displayName: authorRow.displayName,
          avatarUrl: authorRow.avatarUrl,
          verified: authorRow.verified,
        }
      : {
          id: row.authorId,
          username: '',
          displayName: '',
          avatarUrl: null,
          verified: false,
        };
    const quoted = row.quotedPublicationId
      ? await this.loadVisibleQuote(row.quotedPublicationId, viewerId)
      : null;
    const hideCopiedMedia = row.quotedPublicationId !== null && quoted === null;
    // Mêmes règles que le fil : URL publique seulement si le contenu l'est.
    // Les médias copiés d'une citation restent toujours signés, même quand
    // l'originale est encore publique, pour pouvoir révoquer les lectures suivantes.
    const access =
      !hideCopiedMedia &&
      !row.quotedPublicationId &&
      isPubliclyCacheable({
        visibility: row.visibility,
        moderationStatus: row.moderationStatus,
        deleted: row.deletedAt !== null,
        authorPrivateAccount: authorRow?.privateAccount ?? false,
      })
        ? 'public'
        : 'signed';
    const mediaMap = hideCopiedMedia
      ? new Map<string, PublicationMediaView[]>()
      : await loadPublicationMedia(
          this.db,
          [row.id],
          this.storage.isConfigured() ? this.storage : null,
          () => access,
        );
    const [reaction] = await this.db
      .select({ kind: publicationReactions.kind })
      .from(publicationReactions)
      .where(
        and(
          eq(publicationReactions.publicationId, row.id),
          eq(publicationReactions.userId, viewerId),
        ),
      );
    const [saved] = await this.db
      .select({ userId: publicationSaves.userId })
      .from(publicationSaves)
      .where(
        and(
          eq(publicationSaves.publicationId, row.id),
          eq(publicationSaves.userId, viewerId),
        ),
      );
    const [reposted] = await this.db
      .select({ userId: publicationReposts.userId })
      .from(publicationReposts)
      .where(
        and(
          eq(publicationReposts.publicationId, row.id),
          eq(publicationReposts.userId, viewerId),
        ),
      );

    // « Aimé par » : inutile de chercher quand personne n'a réagi.
    const likedBy =
      row.likeCount > 0 && (!row.hideLikeCount || viewerId === row.authorId)
        ? await loadLikedByFollowed(this.db, [row.id], viewerId)
        : new Map<string, AuthorCard>();

    // Son rattaché (vidéo seulement) : titre et compteur d'utilisations,
    // lus à la volée pour rester justes après chaque reprise.
    const soundRow = row.soundId
      ? ((
          await this.db
            .select({
              id: sounds.id,
              title: sounds.title,
              usageCount: sounds.usageCount,
            })
            .from(sounds)
            .where(eq(sounds.id, row.soundId))
            .limit(1)
        )[0] ?? null)
      : null;

    return {
      id: row.id,
      media: mediaMap.get(row.id) ?? [],
      kind: row.kind,
      format: row.format,
      sound: soundRow,
      caption: row.caption,
      textBackground: row.textBackground ?? null,
      pages: row.textPages ?? null,
      pageStyles: row.textPageStyles ?? null,
      textFont: row.textFont ?? null,
      textAlign: row.textAlign ?? null,
      textColor: row.textColor ?? null,
      textTitle: row.textTitle ?? null,
      textSize: row.textSize ?? null,
      location: row.location ?? null,
      linkPreview: row.linkPreview ?? null,
      mediaFilter: row.mediaFilter ?? null,
      mediaFilterIntensity: row.mediaFilterIntensity ?? 100,
      visibility: row.visibility,
      commentsDisabled: row.commentsDisabled,
      hideLikeCount: row.hideLikeCount,
      pinned: row.pinnedAt !== null,
      createdAt: row.createdAt,
      editedAt: row.editedAt ?? null,
      author,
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
        reaction: reaction?.kind ?? null,
        saved: Boolean(saved),
        reposted: Boolean(reposted),
      },
      quoted,
      likedBy: likedBy.get(row.id) ?? null,
    };
  }

  /**
   * Notifie les comptes `@mentionnés` dans une publication, dans la
   * transaction de création. Mêmes garde-fous que les commentaires (soi-même,
   * blocage, réglage « qui peut me mentionner »), plus la visibilité du post :
   * on ne notifie pas quelqu'un qui ne pourrait pas l'ouvrir (post « abonnés »
   * pour un non-abonné, post privé). La clé de déduplication rend le rejeu
   * inoffensif.
   */
  private async applyPublicationMentions(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    text: string,
    authorId: string,
    publicationId: string,
    visibility: 'public' | 'followers' | 'private',
  ): Promise<Awaited<ReturnType<SocialNotificationsService['create']>>[]> {
    if (visibility === 'private') {
      return [];
    }
    const usernames = extractMentions(text).slice(
      0,
      MAX_MENTIONS_PER_PUBLICATION,
    );
    if (usernames.length === 0) {
      return [];
    }
    const targets = await tx
      .select({
        id: users.id,
        permission: userSocialSettings.mentionPermission,
      })
      .from(users)
      .leftJoin(userSocialSettings, eq(userSocialSettings.userId, users.id))
      .where(inArray(sql`lower(${users.username})`, usernames));

    const delivered: Awaited<
      ReturnType<SocialNotificationsService['create']>
    >[] = [];
    for (const target of targets) {
      if (target.id === authorId) {
        continue;
      }
      const facts = await this.follows.viewerFacts(authorId, target.id);
      if (!canInteract(target.permission ?? 'everyone', facts)) {
        continue;
      }
      if (visibility === 'followers') {
        // La cible doit suivre l'auteur pour voir le post.
        const targetFacts = await this.follows.viewerFacts(target.id, authorId);
        if (!targetFacts.isFollower) {
          continue;
        }
      }
      const notification = await this.notifications.create(tx, {
        recipientId: target.id,
        actorId: authorId,
        type: 'mention',
        dedupeKey: `mention:publication:${publicationId}:${target.id}`,
        publicationId,
      });
      if (notification) {
        delivered.push(notification);
      }
    }
    return delivered;
  }

  /** Mentions et hashtags d'un commentaire, écrits dans la même transaction. */
  private async applyCommentTags(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    body: string,
    actorId: string,
    publicationId: string,
    commentId: string,
  ): Promise<PublicationCommentNotification[]> {
    const delivered: PublicationCommentNotification[] = [];
    const usernames = extractMentions(body);
    if (usernames.length > 0) {
      const targets = await tx
        .select({
          id: users.id,
          permission: userSocialSettings.mentionPermission,
        })
        .from(users)
        .leftJoin(userSocialSettings, eq(userSocialSettings.userId, users.id))
        .where(inArray(sql`lower(${users.username})`, usernames));
      for (const target of targets) {
        if (target.id === actorId) {
          continue;
        }
        const facts = await this.follows.viewerFacts(actorId, target.id);
        if (!canInteract(target.permission ?? 'everyone', facts)) {
          continue;
        }
        const notification = await this.notifications.create(tx, {
          recipientId: target.id,
          actorId,
          type: 'mention',
          dedupeKey: `mention:${commentId}:${target.id}`,
          publicationId,
          commentId,
        });
        if (notification) {
          delivered.push(notification);
        }
      }
    }

    const tags = extractHashtags(body);
    if (tags.length > 0) {
      await tx
        .insert(hashtags)
        .values(tags.map((tag) => ({ tag, usageCount: 1 })))
        .onConflictDoUpdate({
          target: hashtags.tag,
          set: {
            usageCount: sql`${hashtags.usageCount} + 1`,
            updatedAt: new Date(),
          },
        });
    }
    return delivered;
  }

  private async loadCommentView(
    commentId: string,
    viewerId: string,
  ): Promise<CommentView> {
    const rows = await this.commentViewSelect(viewerId)
      .where(
        and(
          eq(comments.id, commentId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
        ),
      )
      .limit(1);
    const [view] = await this.hydrateCommentViews(rows, viewerId);
    if (!view) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    return view;
  }

  /** J'aime sur un commentaire, idempotent et transactionnel. */
  async likeComment(
    commentId: string,
    viewerId: string,
    liked: boolean,
  ): Promise<CommentView> {
    const [row] = await this.db
      .select({
        publicationId: comments.publicationId,
        authorId: comments.authorId,
      })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.id, commentId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
        ),
      );
    if (!row) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    const { facts } = await this.assertVisible(row.publicationId, viewerId);
    if (facts.blocked) {
      throw new ForbiddenException('Interaction impossible avec ce compte.');
    }

    let notification: Awaited<
      ReturnType<SocialNotificationsService['create']>
    > = null;
    await this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: comments.id })
        .from(comments)
        .where(and(eq(comments.id, commentId), visibleCommentCondition()))
        .for('update');
      if (!locked) {
        throw new NotFoundException('Commentaire introuvable.');
      }
      if (!liked) {
        const deleted = await tx
          .delete(commentLikes)
          .where(
            and(
              eq(commentLikes.commentId, commentId),
              eq(commentLikes.userId, viewerId),
            ),
          )
          .returning({ commentId: commentLikes.commentId });
        if (deleted.length > 0) {
          await tx
            .update(comments)
            .set({ likeCount: sql`greatest(${comments.likeCount} - 1, 0)` })
            .where(eq(comments.id, commentId));
        }
        return;
      }
      await tx
        .delete(commentDislikes)
        .where(
          and(
            eq(commentDislikes.commentId, commentId),
            eq(commentDislikes.userId, viewerId),
          ),
        );
      const inserted = await tx
        .insert(commentLikes)
        .values({ commentId, userId: viewerId })
        .onConflictDoNothing()
        .returning({ commentId: commentLikes.commentId });
      if (inserted.length === 0) {
        return;
      }
      await tx
        .update(comments)
        .set({ likeCount: sql`${comments.likeCount} + 1` })
        .where(eq(comments.id, commentId));
      notification = await this.notifications.create(tx, {
        recipientId: row.authorId,
        actorId: viewerId,
        type: 'like',
        dedupeKey: `comment-like:${commentId}:${viewerId}`,
        publicationId: row.publicationId,
        commentId,
      });
    });

    await this.notifications.deliver(notification);
    const view = await this.loadCommentView(commentId, viewerId);
    this.events.emitCommentUpdated(view);
    return view;
  }

  /** « Je n'aime pas » sur un commentaire, idempotent et exclusif du j'aime. */
  async dislikeComment(
    commentId: string,
    viewerId: string,
    disliked: boolean,
  ): Promise<CommentView> {
    const [row] = await this.db
      .select({ publicationId: comments.publicationId })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(
        and(
          eq(comments.id, commentId),
          visibleCommentCondition(),
          visibleCommentAuthorCondition(viewerId),
        ),
      );
    if (!row) {
      throw new NotFoundException('Commentaire introuvable.');
    }
    const { facts } = await this.assertVisible(row.publicationId, viewerId);
    if (facts.blocked) {
      throw new ForbiddenException('Interaction impossible avec ce compte.');
    }

    await this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: comments.id })
        .from(comments)
        .where(and(eq(comments.id, commentId), visibleCommentCondition()))
        .for('update');
      if (!locked) {
        throw new NotFoundException('Commentaire introuvable.');
      }
      if (!disliked) {
        await tx
          .delete(commentDislikes)
          .where(
            and(
              eq(commentDislikes.commentId, commentId),
              eq(commentDislikes.userId, viewerId),
            ),
          );
        return;
      }
      const removedLike = await tx
        .delete(commentLikes)
        .where(
          and(
            eq(commentLikes.commentId, commentId),
            eq(commentLikes.userId, viewerId),
          ),
        )
        .returning({ commentId: commentLikes.commentId });
      if (removedLike.length > 0) {
        await tx
          .update(comments)
          .set({ likeCount: sql`greatest(${comments.likeCount} - 1, 0)` })
          .where(eq(comments.id, commentId));
      }
      await tx
        .insert(commentDislikes)
        .values({ commentId, userId: viewerId })
        .onConflictDoNothing();
    });

    const view = await this.loadCommentView(commentId, viewerId);
    this.events.emitCommentUpdated(view);
    return view;
  }

  /**
   * Retient l'intérêt du spectateur pour les sujets d'une publication.
   *
   * Un auteur n'apprend rien de ses propres publications : ses goûts se lisent
   * dans ce qu'il regarde chez les autres, pas dans ce qu'il poste. Sans cette
   * garde, un compte qui publie beaucoup sur un sujet se verrait recommander
   * encore plus de ce même sujet.
   */
  private rememberInterest(
    viewerId: string,
    authorId: string,
    publicationId: string,
    action: InterestAction,
  ): void {
    if (viewerId === authorId) {
      return;
    }
    void recordInterest(this.db, viewerId, publicationId, action);
  }

  /**
   * Recalcule le score après une interaction. Deuxième instruction de la même
   * transaction : PostgreSQL évalue les `SET` sur l'ancienne ligne, donc un
   * update unique lirait des compteurs périmés.
   */
  private async refreshHotScore(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    publicationId: string,
  ): Promise<void> {
    await tx
      .update(publications)
      .set({ hotScore: hotScoreSql() })
      .where(eq(publications.id, publicationId));
  }

  private authorFields() {
    return {
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      verified: users.verified,
    };
  }

  private async likeCount(
    publicationId: string,
    viewerId: string,
  ): Promise<number> {
    const [row] = await this.db
      .select({
        authorId: publications.authorId,
        hideLikeCount: publications.hideLikeCount,
        likeCount: publications.likeCount,
      })
      .from(publications)
      .where(eq(publications.id, publicationId));
    if (!row || (row.hideLikeCount && row.authorId !== viewerId)) {
      return 0;
    }
    return row.likeCount;
  }

  private async viewCount(publicationId: string): Promise<number> {
    const [row] = await this.db
      .select({ viewCount: publications.viewCount })
      .from(publications)
      .where(eq(publications.id, publicationId));
    return row?.viewCount ?? 0;
  }

  private async saveCount(publicationId: string): Promise<number> {
    const [row] = await this.db
      .select({ saveCount: publications.saveCount })
      .from(publications)
      .where(eq(publications.id, publicationId));
    return row?.saveCount ?? 0;
  }

  private async repostCount(publicationId: string): Promise<number> {
    const [row] = await this.db
      .select({ repostCount: publications.repostCount })
      .from(publications)
      .where(eq(publications.id, publicationId));
    return row?.repostCount ?? 0;
  }

  /**
   * Normalise le style d'une page : seules les clés connues et non vides
   * sont conservées (le DTO a déjà validé les valeurs, on blinde quand
   * même contre un client qui contournerait la validation).
   */
  private cleanPageStyle(
    style: TextPageStyleDto | null | undefined,
  ): TextPageStyle | null {
    if (!style || typeof style !== 'object') {
      return null;
    }
    const clean: TextPageStyle = {};
    if (typeof style.background === 'string' && style.background) {
      clean.background = style.background;
    }
    if (typeof style.color === 'string' && style.color) {
      clean.color = style.color;
    }
    if (typeof style.font === 'string' && style.font) {
      clean.font = style.font;
    }
    if (typeof style.align === 'string' && style.align) {
      clean.align = style.align;
    }
    if (typeof style.size === 'number' && Number.isFinite(style.size)) {
      clean.size = Math.min(
        MAX_TEXT_SIZE,
        Math.max(MIN_TEXT_SIZE, Math.trunc(style.size)),
      );
    }
    return Object.keys(clean).length > 0 ? clean : null;
  }

  /**
   * Aligne les styles sur les pages persistées : `null` si aucune page
   * n'a de style (colonne laissée vide), sinon tableau de même longueur.
   */
  private packPageStyles(
    styles: (TextPageStyle | null)[],
  ): Array<TextPageStyle | null> | null {
    if (styles.every((style) => style === null)) {
      return null;
    }
    return styles;
  }

  /**
   * Diffuse les compteurs courants de la publication aux clients du fil :
   * une action sur un post (commentaire, réaction, save…) se répercute en
   * temps réel chez tous les viewers connectés, sans attendre un rechargement.
   * Best-effort : un échec ne doit jamais faire échouer l'action.
   */
  private async broadcastStats(publicationId: string): Promise<void> {
    try {
      const [row] = await this.db
        .select({
          authorId: publications.authorId,
          hideLikeCount: publications.hideLikeCount,
          likes: publications.likeCount,
          comments: publications.commentCount,
          reposts: publications.repostCount,
          saves: publications.saveCount,
          shares: publications.shareCount,
          views: publications.viewCount,
        })
        .from(publications)
        .where(eq(publications.id, publicationId))
        .limit(1);
      if (row) {
        const { authorId, hideLikeCount, ...counters } = row;
        this.events.emitPublicationStats(
          publicationId,
          counters,
          authorId,
          hideLikeCount,
        );
      }
    } catch {
      // Diffusion best-effort : le compteur reste correct en base.
    }
  }
}
