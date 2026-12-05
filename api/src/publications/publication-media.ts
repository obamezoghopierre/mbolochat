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
  /** Image fixe d'une vidéo (variante `poster`). */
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

/** Clé de stockage d'une variante, avec repli pour les lignes sans `key`. */
function variantKey(
  variant: MediaVariant,
  resolver: MediaUrlResolver,
): string | null {
  return variant.key ?? resolver.keyFromPublicUrl(variant.url);
}

/**
 * Résout les deux URL d'un asset selon le niveau de diffusion.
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
  posterUrl: string | null;
  thumbUrl: string | null;
}> {
  const main =
    asset.kind === 'video'
      ? findVariant(asset, VIDEO_PREFERENCE)
      : findVariant(asset, IMAGE_PREFERENCE);
  const low =
    asset.kind === 'video' ? findVariant(asset, VIDEO_LOW_PREFERENCE) : null;
  const poster =
    asset.kind === 'video' ? findVariant(asset, POSTER_PREFERENCE) : null;
  const thumb =
    asset.kind === 'video' ? null : findVariant(asset, THUMB_PREFERENCE);
  // Sans variante (image sans worker, vidéo non transcodée) : l'original.
  const mainKey = main ? variantKey(main, resolver) : asset.storageKey;
  const lowKey = low ? variantKey(low, resolver) : null;
  const posterKey = poster ? variantKey(poster, resolver) : null;
  const thumbKey = thumb ? variantKey(thumb, resolver) : null;
  const ready = asset.status === 'ready';

  if (access === 'public') {
    return {
      url: ready && mainKey ? resolver.publicUrl(mainKey) : null,
      lowUrl: ready && lowKey ? resolver.publicUrl(lowKey) : null,
      posterUrl: posterKey ? resolver.publicUrl(posterKey) : null,
      thumbUrl: ready && thumbKey ? resolver.publicUrl(thumbKey) : null,
    };
  }

  const [url, lowUrl, posterUrl, thumbUrl] = await Promise.all([
    ready && mainKey ? resolver.presignGet(mainKey) : Promise.resolve(null),
    ready && lowKey ? resolver.presignGet(lowKey) : Promise.resolve(null),
    posterKey ? resolver.presignGet(posterKey) : Promise.resolve(null),
    ready && thumbKey ? resolver.presignGet(thumbKey) : Promise.resolve(null),
  ]);
  return { url, lowUrl, posterUrl, thumbUrl };
}

/**
 * Charge les médias d'un lot de publications, en une requête par table.
 * Utilisé par le détail et par le fil pour éviter une requête par publication.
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
      textAlign: publicationMedia.textAlign,
      textX: publicationMedia.textX,
      textY: publicationMedia.textY,
      textRotation: publicationMedia.textRotation,
      crop: publicationMedia.crop,
      rotation: publicationMedia.rotation,
      adjustments: publicationMedia.adjustments,
      mirrored: publicationMedia.mirrored,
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

  for (const row of rows) {
    const access = resolver ? accessFor(row.publicationId) : 'signed';
    const urls =
      row.asset && resolver
        ? await resolveUrls(row.asset, resolver, access)
        : { url: null, lowUrl: null, posterUrl: null, thumbUrl: null };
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
      posterUrl: urls.posterUrl,
      thumbUrl: urls.thumbUrl,
      altText: row.altText,
      text: row.text ?? null,
      textScale: row.textScale ?? null,
      textFont: row.textFont ?? null,
      textColor: row.textColor ?? null,
      textStyle: row.textStyle ?? null,
      textAlign: row.textAlign ?? null,
      textX: row.textX ?? null,
      textY: row.textY ?? null,
      textRotation: row.textRotation ?? null,
      crop: row.crop ?? null,
      rotation: row.rotation ?? 0,
      adjustments: row.adjustments ?? null,
      mirrored: row.mirrored ?? false,
      slideKind: row.slideKind,
      textSlide: row.textSlide ?? null,
    });
    result.set(row.publicationId, list);
  }
  return result;
}
