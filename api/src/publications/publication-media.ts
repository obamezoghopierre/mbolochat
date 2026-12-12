import { and, eq, inArray, isNull, or } from 'drizzle-orm';

import type { Database } from '../db/db.module.js';
import { mediaAssets, publicationMedia } from '../db/schema.js';
import type {
  MediaAdjustments,
  MediaCrop,
  MediaVariant,
  TextSlideContent,
} from '../db/schema.js';

/** Média tel que le client le reçoit : URL prête à lire, jamais la clé S3. */
export interface PublicationMediaView {
  /** Identifiant de la ligne `publication_media` (stable, média ou texte). */
  id: string;
  /** `null` sur une diapositive texte : elle n'a pas d'objet stocké. */
  assetId: string | null;
  kind: 'image' | 'video' | 'audio' | 'text';
  mime: string | null;
  position: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  url: string | null;
  /** Variante basse qualité d'une vidéo, pour les réseaux mobiles. */
  lowUrl: string | null;
  /**
   * Couverture affichée d'une vidéo, déjà résolue avec sa priorité : la
   * couverture personnalisée de l'auteur (`coverAssetId`) d'abord, puis le
   * libellé de variante choisi (`posterKey`), puis le poster automatique du
   * worker. `null` pour une image ou tant qu'aucun poster n'existe encore.
   */
  posterUrl: string | null;
  /** Vignette légère (320 px) pour les grilles — images uniquement. */
  thumbUrl: string | null;
  /** Nature de la diapositive : `media` (asset) ou `text` (carte sans objet). */
  slideKind: 'media' | 'text';
  /** Contenu d'une diapositive `slideKind = 'text'`, `null` sinon. */
  textSlide: TextSlideContent | null;
  altText: string | null;
  /**
   * Texte incrusté sur le média, dessiné par-dessus à l'aperçu, dans le fil et
   * sur les vignettes. `null` = aucun texte.
   */
  text: string | null;
  /**
   * Taille du texte incrusté, en fraction de la largeur du média. `null` = la
   * taille par défaut de l'éditeur, comme pour les publications d'avant.
   */
  textScale: number | null;
  /** Police du texte incrusté : identifiant du catalogue. `null` = défaut. */
  textFont: string | null;
  /** Couleur du texte incrusté, en `#rrggbb`. `null` = blanc. */
  textColor: string | null;
  /** Style du texte incrusté (bouton « A »). `null` = texte nu. */
  textStyle: string | null;
  /** Animation du texte incrusté. `null` = immobile. */
  textAnimation: string | null;
  /** Effet du texte incrusté. `null` = aucun effet. */
  textEffect: string | null;
  /** Alignement du texte incrusté. `null` = centré. */
  textAlign: string | null;
  /**
   * Centre du texte, en fractions du cadre (0–1 sur chaque axe). `null` sur les
   * deux = centré : les deux vont ensemble, l'un sans l'autre retombe au centre.
   */
  textX: number | null;
  textY: number | null;
  /** Rotation du texte en degrés (−180 à 180). `null` = droit. */
  textRotation: number | null;
  /** Début de la fenêtre du texte, en ms. `null` = début du média. */
  textStartMs: number | null;
  /** Fin de la fenêtre du texte, en ms. `null` = fin du média. */
  textEndMs: number | null;
  /** Durée de l'animation, en ms. `null` = rythme du preset. */
  textAnimationDurationMs: number | null;
  /** Animation jouée en boucle pendant la fenêtre du texte. */
  textAnimationLoop: boolean;
  /**
   * Composition choisie dans l'éditeur. `null` = média entier, rendu
   * historique. Le client la rejoue telle quelle : c'est elle qui garantit
   * que l'aperçu de création et le fil montrent le même cadrage.
   */
  crop: MediaCrop | null;
  /** Rotation par quarts de tour, appliquée par-dessus le cadrage. */
  rotation: number;
  /** Réglages photo rejoués par calques, `null` = aucun réglage. */
  adjustments: MediaAdjustments | null;
  /** Miroir horizontal, appliqué après la rotation. */
  mirrored: boolean;
  /**
   * Fenêtre de lecture d'une vidéo (début/fin, en millisecondes dans le
   * fichier d'origine) : lecture seule, jamais un retraitement du fichier.
   * `null` sur les deux = vidéo entière.
   */
  trimStartMs: number | null;
  trimEndMs: number | null;
  /**
   * Identifiant brut de la couverture personnalisée choisie par l'auteur
   * (un `media_assets` image), pour que l'éditeur sache ce qui est
   * sélectionné. Le rendu affiché est dans `posterUrl`, déjà résolu avec sa
   * priorité. `null` = pas de couverture personnalisée.
   */
  coverAssetId: string | null;
}

/**
 * Ce dont la résolution d'URL a besoin côté stockage. Interface étroite à
 * dessein : `loadPublicationMedia` reste testable sans S3, et la signature des
 * URL n'est jamais décidée dans la couche de lecture.
 */
export interface MediaUrlResolver {
  /** URL publique immuable (contenu réellement public uniquement). */
  publicUrl(key: string): string | null;
  /** URL signée courte, pour tout contenu qui ne doit pas rester public. */
  presignGet(key: string): Promise<string>;
  /** Clé d'objet déduite d'une URL publique (variantes historiques). */
  keyFromPublicUrl(url: string): string | null;
}

/**
 * Niveau de diffusion d'une publication :
 * - `public` : le média peut être servi par le CDN (publication publique d'un
 *   compte public, non supprimée, non retirée par la modération) ;
 * - `signed` : tout le reste (abonnés, privé, compte privé, `flagged`,
 *   supprimé). Un contenu non public ne doit jamais être atteignable par une
 *   URL qui ne peut pas être révoquée.
 */
export type MediaAccess = 'public' | 'signed';

export type MediaAccessFor = (publicationId: string) => MediaAccess;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Executor = Database | Transaction;
type AssetRow = typeof mediaAssets.$inferSelect;

/** Variantes préférées selon le type, de la meilleure à la plus légère. */
const IMAGE_PREFERENCE = ['medium', 'thumb'];
const VIDEO_PREFERENCE = ['mp4'];
const VIDEO_LOW_PREFERENCE = ['mp4-low'];
const POSTER_PREFERENCE = ['poster'];
/** Vignette légère pour les grilles (images uniquement). */
const THUMB_PREFERENCE = ['thumb'];

function findVariant(asset: AssetRow, labels: string[]): MediaVariant | null {
  for (const label of labels) {
    const found = (asset.variants ?? []).find(
      (variant) => variant.label === label,
    );
    if (found?.url) {
      return found;
    }
  }
  return null;
}

/**
 * Variante dont le libellé correspond exactement à `label` (ex. `posterKey`
 * choisi par l'auteur). Distinct de `findVariant` : ici on ne veut PAS de
 * repli vers une autre variante, un libellé qui ne correspond à rien doit
 * retomber sur l'appelant, pas sur une variante différente de celle demandée.
 */
function findVariantByLabel(
  asset: AssetRow,
  label: string,
): MediaVariant | null {
  return (
    (asset.variants ?? []).find(
      (variant) => variant.label === label && Boolean(variant.url),
    ) ?? null
  );
}

/** Clé de stockage d'une variante, avec repli pour les lignes sans `key`. */
function variantKey(
  variant: MediaVariant,
  resolver: MediaUrlResolver,
): string | null {
  return variant.key ?? resolver.keyFromPublicUrl(variant.url);
}

/** Résout une clé de stockage selon le niveau de diffusion. */
async function resolveKeyUrl(
  key: string | null,
  resolver: MediaUrlResolver,
  access: MediaAccess,
): Promise<string | null> {
  if (!key) {
    return null;
  }
  return access === 'public'
    ? resolver.publicUrl(key)
    : resolver.presignGet(key);
}

/**
 * Résout les URL d'un asset selon le niveau de diffusion (média principal,
 * variante basse qualité, vignette). La couverture d'une vidéo est résolue à
 * part par `resolveCoverUrl`, parce qu'elle dépend de données propres à la
 * ligne `publication_media` (`posterKey`, `coverAssetId`), pas seulement de
 * l'asset.
 *
 * Aucun repli d'un contenu `signed` vers son URL publique : si la clé n'est pas
 * retrouvable, le média est rendu sans URL et le client affiche son état
 * d'erreur, plutôt que d'exposer une adresse non révocable.
 */
async function resolveUrls(
  asset: AssetRow,
  resolver: MediaUrlResolver,
  access: MediaAccess,
): Promise<{
  url: string | null;
  lowUrl: string | null;
  thumbUrl: string | null;
}> {
  const main =
    asset.kind === 'video'
      ? findVariant(asset, VIDEO_PREFERENCE)
      : findVariant(asset, IMAGE_PREFERENCE);
  const low =
    asset.kind === 'video' ? findVariant(asset, VIDEO_LOW_PREFERENCE) : null;
  const thumb =
    asset.kind === 'video' ? null : findVariant(asset, THUMB_PREFERENCE);
  // Sans variante (image sans worker, vidéo non transcodée) : l'original.
  const mainKey = main ? variantKey(main, resolver) : asset.storageKey;
  const lowKey = low ? variantKey(low, resolver) : null;
  const thumbKey = thumb ? variantKey(thumb, resolver) : null;
  const ready = asset.status === 'ready';

  const [url, lowUrl, thumbUrl] = await Promise.all([
    resolveKeyUrl(ready ? mainKey : null, resolver, access),
    resolveKeyUrl(ready ? lowKey : null, resolver, access),
    resolveKeyUrl(ready ? thumbKey : null, resolver, access),
  ]);
  return { url, lowUrl, thumbUrl };
}

/**
 * Résout la couverture affichée d'une vidéo, avec sa priorité :
 * 1. couverture personnalisée de l'auteur (`coverAsset`, une image prête) ;
 * 2. variante dont le libellé correspond exactement à `posterKeyLabel` ;
 * 3. poster automatique du worker.
 *
 * `null` pour une image (`asset.kind !== 'video'` et aucune couverture
 * personnalisée), ou tant qu'aucune de ces trois sources n'existe encore.
 */
async function resolveCoverUrl(
  asset: AssetRow,
  posterKeyLabel: string | null,
  coverAsset: AssetRow | null,
  resolver: MediaUrlResolver,
  access: MediaAccess,
): Promise<string | null> {
  if (coverAsset && coverAsset.status === 'ready') {
    const variant = findVariant(coverAsset, IMAGE_PREFERENCE);
    const key = variant ? variantKey(variant, resolver) : coverAsset.storageKey;
    const resolved = await resolveKeyUrl(key, resolver, access);
    if (resolved) {
      return resolved;
    }
  }
  if (asset.kind !== 'video') {
    return null;
  }
  const poster =
    (posterKeyLabel ? findVariantByLabel(asset, posterKeyLabel) : null) ??
    findVariant(asset, POSTER_PREFERENCE);
  const posterKey = poster ? variantKey(poster, resolver) : null;
  return resolveKeyUrl(posterKey, resolver, access);
}

/**
 * Charge les médias d'un lot de publications, en une requête par table.
 * Utilisé par le détail, le fil et l'aperçu public pour éviter une requête
 * par publication.
 *
 * `accessFor` décide, publication par publication, si l'URL peut être publique
 * ou doit être signée. L'appelant connaît la visibilité, la modération et le
 * statut du compte auteur : cette couche ne les devine pas.
 */
export async function loadPublicationMedia(
  db: Executor,
  publicationIds: string[],
  resolver: MediaUrlResolver | null,
  accessFor: MediaAccessFor = () => 'public',
): Promise<Map<string, PublicationMediaView[]>> {
  const result = new Map<string, PublicationMediaView[]>();
  if (publicationIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      id: publicationMedia.id,
      publicationId: publicationMedia.publicationId,
      position: publicationMedia.position,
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
      slideKind: publicationMedia.slideKind,
      textSlide: publicationMedia.textSlide,
      asset: mediaAssets,
    })
    .from(publicationMedia)
    .leftJoin(mediaAssets, eq(mediaAssets.id, publicationMedia.assetId))
    .where(
      and(
        inArray(publicationMedia.publicationId, publicationIds),
        or(
          eq(publicationMedia.slideKind, 'text'),
          isNull(mediaAssets.deletedAt),
        ),
      ),
    )
    .orderBy(publicationMedia.position);

  // Couvertures personnalisées : chargées en un lot séparé, comme l'asset
  // principal — elles pointent une ligne `media_assets` distincte (une image),
  // pas une variante de la vidéo elle-même.
  const coverAssetIds = Array.from(
    new Set(
      rows
        .map((row) => row.coverAssetId)
        .filter((id): id is string => id !== null),
    ),
  );
  const coverAssetsById = new Map<string, AssetRow>();
  if (coverAssetIds.length > 0) {
    const coverAssets = await db
      .select()
      .from(mediaAssets)
      .where(
        and(
          inArray(mediaAssets.id, coverAssetIds),
          isNull(mediaAssets.deletedAt),
        ),
      );
    for (const asset of coverAssets) {
      coverAssetsById.set(asset.id, asset);
    }
  }

  for (const row of rows) {
    const access = resolver ? accessFor(row.publicationId) : 'signed';
    const urls =
      row.asset && resolver
        ? await resolveUrls(row.asset, resolver, access)
        : { url: null, lowUrl: null, thumbUrl: null };
    const coverAsset = row.coverAssetId
      ? (coverAssetsById.get(row.coverAssetId) ?? null)
      : null;
    const posterUrl =
      row.asset && resolver
        ? await resolveCoverUrl(
            row.asset,
            row.posterKey,
            coverAsset,
            resolver,
            access,
          )
        : null;
    const list = result.get(row.publicationId) ?? [];
    list.push({
      id: row.id,
      assetId: row.asset?.id ?? null,
      kind: row.slideKind === 'text' ? 'text' : row.asset!.kind,
      mime: row.asset?.mime ?? null,
      position: row.position,
      width: row.asset?.width ?? null,
      height: row.asset?.height ?? null,
      durationMs: row.asset?.durationMs ?? null,
      url: urls.url,
      lowUrl: urls.lowUrl,
      posterUrl,
      thumbUrl: urls.thumbUrl,
      altText: row.altText,
      text: row.text ?? null,
      textScale: row.textScale ?? null,
      textFont: row.textFont ?? null,
      textColor: row.textColor ?? null,
      textStyle: row.textStyle ?? null,
      textAnimation: row.textAnimation ?? null,
      textEffect: row.textEffect ?? null,
      textAlign: row.textAlign ?? null,
      textX: row.textX ?? null,
      textY: row.textY ?? null,
      textRotation: row.textRotation ?? null,
      textStartMs: row.textStartMs ?? null,
      textEndMs: row.textEndMs ?? null,
      textAnimationDurationMs: row.textAnimationDurationMs ?? null,
      textAnimationLoop: row.textAnimationLoop ?? false,
      crop: row.crop ?? null,
      rotation: row.rotation ?? 0,
      adjustments: row.adjustments ?? null,
      mirrored: row.mirrored ?? false,
      trimStartMs: row.trimStartMs ?? null,
      trimEndMs: row.trimEndMs ?? null,
      coverAssetId: row.coverAssetId ?? null,
      slideKind: row.slideKind,
      textSlide: row.textSlide ?? null,
    });
    result.set(row.publicationId, list);
  }
  return result;
}
