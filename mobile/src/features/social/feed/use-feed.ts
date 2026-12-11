import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';

import { applyReaction, mergeFeedPage, toggleRepost, toggleSave } from './feed-model';
import { ApiError, api } from '@/lib/api';
import { markSocialChanged } from '@/lib/social-refresh';
import { connectSocket } from '@/lib/socket';
import { fr } from '@/i18n/fr';
import type { FeedFreshPage, FeedPost, FeedTab, SocialReaction } from '@/lib/types';
import { useAuth } from '@/lib/auth-context';
import {
  loadFeedSnapshot,
  prependFeedSnapshot,
  readFeedSnapshot,
  saveFeedPosition,
  saveFeedSnapshot,
} from './feed-snapshot';

export type FeedStatus = 'loading' | 'ready' | 'error';

/** Message court affiché en haut du fil (erreur d'action, retour de geste). */
export interface FeedNotice {
  message: string;
  tone: 'error' | 'info';
}

/**
 * Mémoire des fils chargés, clé par (session, onglet).
 *
 * Le feed ne recharge pas un onglet déjà visité : il garde sa liste et son
 * curseur en mémoire et ne rajoute que de nouveaux éléments. On reproduit ce
 * comportement ici — sinon changer d'onglet repart d'un écran de chargement et
 * referme le fil courant.
 */
interface CachedFeed {
  items: FeedPost[];
  cursor: string | null;
  status: FeedStatus;
  loadedAt: number;
}

/** Vignettes chauffées par onglet voisin préchargé. */
const PREFETCH_IMAGES_PER_TAB = 6;
/**
 * Publications demandées pour la première page. Deux fois moins que la suite :
 * le premier écran est prêt deux fois plus vite, et le fil continue de se
 * remplir au défilement avec le curseur du serveur.
 */
const FIRST_PAGE_LIMIT = 10;

const feedCache = new Map<string, CachedFeed>();
type FeedChange = (items: FeedPost[]) => FeedPost[];

/**
 * Préchargement des onglets voisins : deux requêtes à la fois au maximum.
 * Sans plafond, les cinq onglets du fil partaient ensemble dès que l'accueil
 * était prêt et se disputaient la bande passante du premier écran.
 */
const PREFETCH_CONCURRENCY = 2;
let prefetchesRunning = 0;
const prefetchQueue: (() => void)[] = [];

function runPrefetch<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      prefetchesRunning += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          prefetchesRunning -= 1;
          prefetchQueue.shift()?.();
        });
    };
    if (prefetchesRunning < PREFETCH_CONCURRENCY) {
      start();
    } else {
      prefetchQueue.push(start);
    }
  });
}

/** Vignettes déjà chauffées : un `prefetch` par URL et par session. */
const prefetchedImages = new Set<string>();

/** Chauffe les images des premières publications d'un onglet voisin. */
function prefetchFirstImages(posts: FeedPost[]): void {
  const uris: string[] = [];
  for (const post of posts.slice(0, PREFETCH_IMAGES_PER_TAB)) {
    for (const media of post.media ?? []) {
      const uri = media.posterUrl ?? media.url;
      if (uri && !prefetchedImages.has(uri)) {
        prefetchedImages.add(uri);
        uris.push(uri);
      }
    }
  }
  if (uris.length > 0) {
    void Image.prefetch(uris).catch(() => undefined);
  }
}
const feedChangeListeners = new Set<
  (token: string, tab: FeedTab | null, change: FeedChange) => void
>();
const feedInvalidationListeners = new Set<(token: string) => void>();
const feedOperationVersions = new Map<string, number>();
const feedRooms = new Map<
  string,
  { socket: ReturnType<typeof connectSocket>; subscribers: number }
>();

function retainFeedRoom(token: string, publicationId: string): () => void {
  const key = `${token}:${publicationId}`;
  const existing = feedRooms.get(key);
  if (existing) {
    existing.subscribers += 1;
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      existing.subscribers -= 1;
      if (existing.subscribers === 0) {
        feedRooms.delete(key);
      }
    };
  }

  const socket = connectSocket(token);
  const join = () => {
    if (socket.connected) {
      socket.emit('feed:join', { publicationId });
    }
  };
  feedRooms.set(key, { socket, subscribers: 1 });
  socket.on('connect', join);
  join();

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    feedRooms.delete(key);
    socket.off('connect', join);
    if (socket.connected) {
      socket.emit('feed:leave', { publicationId });
    }
  };
}

export function emitFeedChange(
  token: string,
  change: FeedChange,
  tab: FeedTab | null = null,
): void {
  for (const [key, entry] of feedCache) {
    const matches =
      tab === null ? key.startsWith(`${token}:`) : key === cacheKey(token, tab);
    if (matches) {
      feedCache.set(key, { ...entry, items: change(entry.items) });
    }
  }
  for (const listener of feedChangeListeners) {
    listener(token, tab, change);
  }
}

/**
 * Publication fraîchement créée : elle prend la tête du fil « Abonnements »
 * de son auteur, comme Instagram qui montre d'abord ce que tu viens de
 * publier dans ton fil principal — jamais dans la découverte. Le serveur
 * n'expose pas ses propres posts dans « Pour toi » (fil de découverte) :
 * l'insertion est donc locale — fil monté (mise à jour live), cache, et
 * snapshot (survit à la fermeture de l'app).
 */
export function insertOwnPublication(post: FeedPost, token: string): void {
  prependFeedSnapshot(post, 'following');
  emitFeedChange(
    token,
    (items) =>
      items.some((item) => item.id === post.id) ? items : [post, ...items],
    'following',
  );
}

function beginFeedOperation(key: string): number {
  const version = (feedOperationVersions.get(key) ?? 0) + 1;
  feedOperationVersions.set(key, version);
  return version;
}

function isCurrentFeedOperation(key: string, version: number): boolean {
  return feedOperationVersions.get(key) === version;
}

function finishFeedOperation(key: string, version: number): void {
  if (isCurrentFeedOperation(key, version)) {
    feedOperationVersions.delete(key);
  }
}

/**
 * Oublie les fils mis en cache d'une session et demande leur rechargement aux
 * onglets encore montés (création, édition ou citation).
 */
export function invalidateFeedCache(token: string): void {
  for (const key of [...feedCache.keys()]) {
    if (key.startsWith(`${token}:`)) {
      feedCache.delete(key);
    }
  }
  for (const listener of feedInvalidationListeners) {
    listener(token);
  }
}

/** Au-delà, le fil est requêté à nouveau (le classement a pu bouger). */
const FEED_CACHE_TTL_MS = 5 * 60 * 1000;

function cacheKey(token: string, tab: FeedTab, format?: 'video'): string {
  return format ? `${token}:${tab}:${format}` : `${token}:${tab}`;
}

/**
 * État du fil : chargement initial, pagination par curseur, rafraîchissement et
 * actions optimistes avec retour arrière en cas d'échec réseau.
 *
 * Chaque action renvoie l'état attendu pour que l'écran puisse afficher un
 * retour immédiat (toast, pastille) sans relire la liste.
 */
export function useFeed(
  tab: FeedTab,
  options: {
    deferNetwork?: boolean;
    /** Onglet voisin : première page chargée en arrière-plan, plafonnée. */
    prefetch?: boolean;
    /** `video` : fil dédié des Reels (vidéos seules), sans copie sur l'appareil. */
    format?: 'video';
  } = {},
) {
  const { token, user } = useAuth();
  const userId = user?.id ?? null;
  const format = options.format;
  // Onglet voisin préparé en arrière-plan (déclaré avant `load`, qui le lit).
  const prefetch = options.prefetch === true;
  const key = token ? cacheKey(token, tab, format) : '';
  const cached = key ? feedCache.get(key) : undefined;
  // Démarrage à froid : sans fil en mémoire, on montre celui de la dernière
  // visite (gardé sur l'appareil) le temps que le réseau réponde.
  const snapshot = cached || format ? null : readFeedSnapshot(userId, tab);

  const [items, setItems] = useState<FeedPost[]>(cached?.items ?? snapshot?.items ?? []);
  const [cursor, setCursor] = useState<string | null>(cached?.cursor ?? snapshot?.cursor ?? null);
  const [status, setStatus] = useState<FeedStatus>(cached || snapshot ? 'ready' : 'loading');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notice, setNotice] = useState<FeedNotice | null>(null);
  const [cacheVersion, setCacheVersion] = useState(0);
  // `createdAt` (horloge serveur) de la plus récente publication chargée au
  // dernier rechargement : la pastille « nouvelles publications » ne compte
  // que ce qui la dépasse. Sans cette base, un ancien post qui remonte dans
  // le classement serait pris pour une nouveauté.
  const [freshBaseline, setFreshBaseline] = useState<string | null>(null);
  const [freshPosts, setFreshPosts] = useState<FeedFreshPage | null>(null);
  // Dernière publication à l'écran lors de la fermeture : la réouverture
  // reprend là, au lieu de remonter en tête du fil.
  const [lastId, setLastId] = useState<string | null>(snapshot?.lastId ?? null);
  const markPosition = useCallback(
    (postId: string | null) => {
      if (!postId) {
        return;
      }
      setLastId(postId);
      saveFeedPosition(userId, tab, postId);
    },
    [tab, userId],
  );

  const inFlight = useRef(false);
  const reloadRequested = useRef(false);
  const loadRef = useRef<((options: { reset: boolean }) => Promise<void>) | null>(null);
  const itemsRef = useRef(items);
  const roomReleases = useRef(new Map<string, () => void>());
  const loadedAtRef = useRef(cached?.loadedAt ?? snapshot?.savedAt ?? 0);

  // Aucun fil en mémoire au montage : on relit l'appareil avant de laisser le
  // squelette s'installer. Couvre le cas où la restauration de session n'a pas
  // encore rempli la mémoire au premier rendu — sinon le démarrage à froid
  // montrait le squelette alors qu'un fil était enregistré.
  const probedSnapshot = useRef(cached !== undefined || format !== undefined);
  useEffect(() => {
    if (probedSnapshot.current || !userId) {
      return;
    }
    probedSnapshot.current = true;
    let cancelled = false;
    void loadFeedSnapshot(userId, tab).then((stored) => {
      if (cancelled || !stored) {
        return;
      }
      // Le réseau a pu répondre entre-temps : on ne remplace jamais du contenu.
      setItems((current) => (current.length > 0 ? current : stored.items));
      setCursor((current) => current ?? stored.cursor);
      setStatus((current) => (current === 'loading' ? 'ready' : current));
      loadedAtRef.current = Math.max(loadedAtRef.current, stored.savedAt);
    });
    return () => {
      cancelled = true;
    };
  }, [tab, userId]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    const handleInvalidation = (invalidatedToken: string) => {
      if (invalidatedToken === token) {
        setCacheVersion((version) => version + 1);
      }
    };
    const handleChange = (
      changedToken: string,
      changedTab: FeedTab | null,
      change: FeedChange,
    ) => {
      if (changedToken === token && (changedTab === null || changedTab === tab)) {
        setItems((current) => change(current));
      }
    };
    feedInvalidationListeners.add(handleInvalidation);
    feedChangeListeners.add(handleChange);
    return () => {
      feedInvalidationListeners.delete(handleInvalidation);
      feedChangeListeners.delete(handleChange);
    };
  }, [tab, token]);

  useEffect(() => {
    const releases = roomReleases.current;
    return () => {
      for (const release of releases.values()) {
        release();
      }
      releases.clear();
    };
  }, []);

  useEffect(() => {
    if (!token) {
      for (const release of roomReleases.current.values()) {
        release();
      }
      roomReleases.current.clear();
      return;
    }
    const wanted = new Set(items.map((post) => `${token}:${post.id}`));
    for (const [key, release] of roomReleases.current) {
      if (!wanted.has(key)) {
        release();
        roomReleases.current.delete(key);
      }
    }
    for (const post of items) {
      const key = `${token}:${post.id}`;
      if (!roomReleases.current.has(key)) {
        roomReleases.current.set(key, retainFeedRoom(token, post.id));
      }
    }
  }, [items, token]);

  // Toute mutation (chargement, pagination, action optimiste) est conservée
  // pour que le retour sur l'onglet soit immédiat, sans requête réseau.
  useEffect(() => {
    if (key && status === 'ready') {
      feedCache.set(key, { items, cursor, status, loadedAt: loadedAtRef.current });
    }
  }, [cursor, items, key, status]);

  const notifyError = useCallback((message: string) => {
    setNotice({ message, tone: 'error' });
  }, []);

  const load = useCallback(
    async (options: { reset: boolean; merge?: boolean }) => {
      if (!token) {
        return;
      }
      if (inFlight.current) {
        if (options.reset) {
          reloadRequested.current = true;
        }
        return;
      }
      inFlight.current = true;
      if (!options.reset) {
        setLoadingMore(true);
      }
      try {
        const page = await api.feed(
          token,
          tab,
          options.reset ? undefined : (cursor ?? undefined),
          format,
          // Première page plus courte : premières publications à l'écran plus
          // vite, le reste au défilement (le curseur du serveur reste maître).
          options.reset ? FIRST_PAGE_LIMIT : undefined,
        );
        loadedAtRef.current = Date.now();
        // Fil restauré du cache : fusion au lieu de remplacement. Les posts
        // déjà à l'écran restent à leur place (compteurs et textes mis à jour
        // sur place), les nouveaux s'ajoutent en dessous — ils apparaissent
        // pendant le défilement, sans fermeture ni saut de liste.
        const mergedFromCache =
          options.reset && options.merge && itemsRef.current.length > 0
            ? mergeFeedPage(itemsRef.current, page).items
            : null;
        setItems((current) => {
          if (mergedFromCache && current.length > 0) {
            return mergedFromCache;
          }
          if (!options.reset) {
            return mergeFeedPage(current, page).items;
          }
          // Tirer-pour-actualiser : le classement à jour prime, mais le post
          // à l'écran reste en tête s'il est toujours dans la nouvelle page,
          // pour ne jamais sauter sous les yeux de la personne.
          const head = current[0];
          if (head && page.items.some((post) => post.id === head.id)) {
            const fresh = page.items.find((post) => post.id === head.id)!;
            return [fresh, ...page.items.filter((post) => post.id !== head.id)];
          }
          return page.items;
        });
        if (options.reset && !format) {
          // L'instantané garde ce que la personne a réellement vu : le fil
          // fusionné, pas la page réseau seule — sinon la réouverture
          // montrerait un autre ordre que celui laissé à la fermeture.
          saveFeedSnapshot(
            userId,
            tab,
            mergedFromCache ?? page.items,
            page.nextCursor,
          );
        }
        setCursor(page.nextCursor);
        setNotice(null);
        setStatus('ready');
        // Onglet voisin préparé en arrière-plan : ses premières images sont
        // chauffées tout de suite, une seule fois, pour que le clic n'attende
        // pas le décodage des vignettes.
        if (prefetch && options.reset) {
          prefetchFirstImages(page.items);
        }
        if (options.reset) {
          const newest = newestPostDate(page.items);
          if (newest) {
            setFreshBaseline(newest);
          }
        }
      } catch (cause) {
        setNotice({
          message:
            cause instanceof ApiError
              ? cause.message
              : 'Impossible de charger le fil. Vérifie ta connexion.',
          tone: 'error',
        });
        setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      } finally {
        inFlight.current = false;
        setLoadingMore(false);
        setRefreshing(false);
        if (reloadRequested.current) {
          reloadRequested.current = false;
          queueMicrotask(() => void loadRef.current?.({ reset: true }));
        }
      }
    },
    [cursor, format, prefetch, tab, token, userId],
  );

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  // Un onglet déjà visité garde sa liste : on ne requête que s'il n'y a rien
  // en cache, ou si le cache a périmé. Le pull-to-refresh force le rechargement.
  // `deferNetwork` : les onglets voisins attendent que l'accueil soit affiché,
  // pour que la première requête du démarrage soit celle de « Quoi de neuf ».
  const deferNetwork = options.deferNetwork === true;
  useEffect(() => {
    if (!token || deferNetwork) {
      return;
    }
    const entry = feedCache.get(cacheKey(token, tab, format));
    if (!entry || Date.now() - entry.loadedAt >= FEED_CACHE_TTL_MS) {
      // Les états sont posés après l'appel réseau, pas pendant le montage.
      // `merge` : le fil venu du cache reste affiché, la réponse réseau le
      // met à jour sur place au lieu de le remplacer d'un coup.
      const request = () => load({ reset: true, merge: true });
      void (prefetch ? runPrefetch(request) : request());
    }
    // `load` change avec le curseur : la relancer à chaque page bouclerait.
  }, [tab, token, deferNetwork, format, cacheVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Compteurs temps réel des publications rejointes après contrôle de
  // visibilité. L'auteur reçoit les valeurs brutes, les autres zéro si le
  // nombre de J'aime est masqué ; la réponse serveur remplace l'estimation.
  useEffect(() => {
    if (!token) {
      return;
    }
    const socket = connectSocket(token);
    const handleStats = (payload: {
      publicationId?: string;
      counters?: FeedPost['counters'];
    }) => {
      if (!payload?.publicationId || !payload.counters) {
        return;
      }
      emitFeedChange(token, (current) =>
        current.map((post) =>
          post.id === payload.publicationId
            ? { ...post, counters: { ...post.counters, ...payload.counters } }
            : post,
        ),
      );
    };
    socket.on('publication:stats', handleStats);
    return () => {
      socket.off('publication:stats', handleStats);
    };
  }, [token]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setFreshPosts(null);
    // Tirer-pour-actualiser : geste explicite, le classement à jour prime
    // (la tête du fil est préservée par la logique de remplacement).
    void load({ reset: true });
  }, [load]);

  /**
   * « Nouvelles publications », comme Instagram : demande au serveur les
   * publications créées depuis la base du dernier chargement — endpoint
   * léger dédié, qui évite de reconstruire une session de fil complète à
   * chaque sonde (toutes les 60 s). Rien n'est inséré sous les yeux de la
   * personne ; le bouton invite à remonter.
   */
  const checkFresh = useCallback(async () => {
    if (!token || format || status !== 'ready' || inFlight.current) {
      return;
    }
    // Fil restauré sans rechargement : la base est la plus récente
    // publication déjà chargée, même règle que après un refresh.
    const baseline = freshBaseline ?? newestPostDate(itemsRef.current);
    if (!baseline) {
      return;
    }
    try {
      const page = await api.feedFresh(token, tab, baseline);
      const known = new Set(itemsRef.current.map((post) => post.id));
      const fresh = page.posts.filter((post) => !known.has(post.id));
      setFreshPosts(fresh.length > 0 ? { count: page.count, posts: fresh } : null);
    } catch {
      // Silencieux : ce n'est qu'une invitation.
    }
  }, [freshBaseline, format, status, tab, token]);

  const loadMore = useCallback(() => {
    if (cursor && status === 'ready' && !loadingMore) {
      void load({ reset: false });
    }
  }, [cursor, load, loadingMore, status]);

  const replacePost = useCallback(
    (post: FeedPost) => {
      if (!token) {
        return;
      }
      emitFeedChange(token, (current) =>
        current.map((entry) => (entry.id === post.id ? post : entry)),
      );
    },
    [token],
  );

  const toggleLike = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const previousReaction = post.viewer.reaction;
      const nextReaction = previousReaction === null ? 'like' : null;
      const operationKey = `${token}:${post.id}:reaction`;
      const version = beginFeedOperation(operationKey);
      emitFeedChange(token, (current) => applyReaction(current, post.id, nextReaction));
      try {
        if (nextReaction === null) {
          await api.removeReaction(token, post.id);
        } else {
          await api.reactToPublication(token, post.id, nextReaction);
        }
      } catch {
        if (isCurrentFeedOperation(operationKey, version)) {
          emitFeedChange(token, (current) =>
            restoreReaction(current, post.id, previousReaction),
          );
        }
        notifyError('Réaction non enregistrée. Vérifie ta connexion.');
      } finally {
        finishFeedOperation(operationKey, version);
      }
    },
    [notifyError, token],
  );

  /**
   * Change la réaction (ou la retire). Un seul type par compte : l'API met à
   * jour la ligne existante, le compteur ne bouge que sur `null` ↔ type.
   */
  const setReaction = useCallback(
    async (post: FeedPost, kind: SocialReaction | null) => {
      if (!token || post.viewer.reaction === kind) {
        return;
      }
      const previousReaction = post.viewer.reaction;
      const operationKey = `${token}:${post.id}:reaction`;
      const version = beginFeedOperation(operationKey);
      emitFeedChange(token, (current) => applyReaction(current, post.id, kind));
      try {
        if (kind === null) {
          await api.removeReaction(token, post.id);
        } else {
          await api.reactToPublication(token, post.id, kind);
        }
      } catch {
        if (isCurrentFeedOperation(operationKey, version)) {
          emitFeedChange(token, (current) =>
            restoreReaction(current, post.id, previousReaction),
          );
        }
        notifyError('Réaction non enregistrée. Vérifie ta connexion.');
      } finally {
        finishFeedOperation(operationKey, version);
      }
    },
    [notifyError, token],
  );

  /** Écarte une publication du fil (« Pas intéressé »), avec retour arrière. */
  const dismiss = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const index = itemsRef.current.findIndex((entry) => entry.id === post.id);
      emitFeedChange(token, (current) => current.filter((entry) => entry.id !== post.id));
      try {
        await api.notInterested(token, post.id);
        setNotice({ message: fr.social.notInterestedDone, tone: 'info' });
      } catch {
        emitFeedChange(token, (current) => restorePublication(current, post, index));
        notifyError('Action impossible. Réessaie.');
      }
    },
    [notifyError, token],
  );

  /** Masque toutes les publications d'un auteur, avec retour arrière. */
  const muteAuthorAction = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const removed = itemsRef.current
        .map((entry, index) => ({ entry, index }))
        .filter(({ entry }) => entry.author.id === post.author.id);
      emitFeedChange(token, (current) =>
        current.filter((entry) => entry.author.id !== post.author.id),
      );
      try {
        await api.muteAuthor(token, post.author.id);
        setNotice({ message: fr.social.muteAuthorDone, tone: 'info' });
      } catch {
        emitFeedChange(token, (current) =>
          removed.reduce(
            (result, { entry, index }) => restorePublication(result, entry, index),
            current,
          ),
        );
        notifyError('Action impossible. Réessaie.');
      }
    },
    [notifyError, token],
  );

  const toggleSaveAction = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const previousSaved = post.viewer.saved === true;
      const saved = !previousSaved;
      const operationKey = `${token}:${post.id}:save`;
      const version = beginFeedOperation(operationKey);
      emitFeedChange(token, (current) => toggleSave(current, post.id).items);
      try {
        if (saved) {
          await api.savePublication(token, post.id);
        } else {
          await api.unsavePublication(token, post.id);
        }
        if (!saved) {
          setNotice({ message: 'Enregistrement retiré', tone: 'info' });
        }
      } catch {
        if (isCurrentFeedOperation(operationKey, version)) {
          emitFeedChange(token, (current) =>
            restoreViewerFlag(current, post.id, 'saved', previousSaved, 'saves'),
          );
        }
        notifyError('Enregistrement impossible. Vérifie ta connexion.');
      } finally {
        finishFeedOperation(operationKey, version);
      }
    },
    [notifyError, token],
  );

  const toggleRepostAction = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const previousReposted = post.viewer.reposted === true;
      const reposted = !previousReposted;
      const operationKey = `${token}:${post.id}:repost`;
      const version = beginFeedOperation(operationKey);
      emitFeedChange(token, (current) => toggleRepost(current, post.id).items);
      try {
        if (reposted) {
          await api.repostPublication(token, post.id);
        } else {
          await api.unrepostPublication(token, post.id);
        }
        setNotice({
          message: reposted ? fr.social.repostDone : fr.social.unrepostDone,
          tone: 'info',
        });
      } catch {
        if (isCurrentFeedOperation(operationKey, version)) {
          emitFeedChange(token, (current) =>
            restoreViewerFlag(current, post.id, 'reposted', previousReposted, 'reposts'),
          );
        }
        notifyError('Republication impossible. Vérifie ta connexion.');
      } finally {
        finishFeedOperation(operationKey, version);
      }
    },
    [notifyError, token],
  );

  const follow = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const previous = {
        following: post.viewer.followingAuthor,
        pending: post.viewer.followRequestPending === true,
      };
      const operationKey = `${token}:${post.author.id}:follow`;
      const version = beginFeedOperation(operationKey);
      emitFeedChange(token, (current) => markFollowState(current, post.author.id, true, false));
      try {
        const result = await api.followUser(token, post.author.id);
        const accepted = result.status === 'accepted';
        const pending = result.status === 'pending';
        emitFeedChange(token, (current) =>
          markFollowState(current, post.author.id, accepted, pending),
        );
        if (pending) {
          setNotice({ message: 'Demande d’abonnement envoyée', tone: 'info' });
        }
      } catch {
        if (isCurrentFeedOperation(operationKey, version)) {
          emitFeedChange(token, (current) =>
            markFollowState(current, post.author.id, previous.following, previous.pending),
          );
        }
        notifyError('Abonnement impossible. Réessaie.');
      } finally {
        finishFeedOperation(operationKey, version);
      }
    },
    [notifyError, token],
  );

  const unfollow = useCallback(
    async (post: FeedPost): Promise<boolean> => {
      if (!token) {
        return false;
      }
      const previous = {
        following: post.viewer.followingAuthor,
        pending: post.viewer.followRequestPending === true,
      };
      const operationKey = `${token}:${post.author.id}:follow`;
      const version = beginFeedOperation(operationKey);
      emitFeedChange(token, (current) => markFollowState(current, post.author.id, false, false));
      try {
        await api.unfollowUser(token, post.author.id);
        return true;
      } catch {
        if (isCurrentFeedOperation(operationKey, version)) {
          emitFeedChange(token, (current) =>
            markFollowState(current, post.author.id, previous.following, previous.pending),
          );
        }
        notifyError('Abonnement impossible. Réessaie.');
        return false;
      } finally {
        finishFeedOperation(operationKey, version);
      }
    },
    [notifyError, token],
  );

  const remove = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      const index = itemsRef.current.findIndex((entry) => entry.id === post.id);
      emitFeedChange(token, (current) => current.filter((entry) => entry.id !== post.id));
      try {
        await api.deletePublication(token, post.id);
        markSocialChanged();
        setNotice({ message: 'Publication supprimée', tone: 'info' });
      } catch {
        emitFeedChange(token, (current) => restorePublication(current, post, index));
        notifyError('Suppression impossible.');
      }
    },
    [notifyError, token],
  );

  return {
    items,
    status,
    lastId,
    markPosition,
    notice,
    refreshing,
    loadingMore,
    hasMore: cursor !== null,
    refresh,
    loadMore,
    freshPosts,
    checkFresh,
    toggleLike,
    setReaction,
    dismiss,
    muteAuthor: muteAuthorAction,
    toggleSave: toggleSaveAction,
    toggleRepost: toggleRepostAction,
    follow,
    unfollow,
    remove,
    replacePost,
    notifyError,
    dismissNotice: () => setNotice(null),
    retry: () => void load({ reset: true }),
  };
}

/** `createdAt` le plus récent d'une liste, au format ISO comparables. */
function newestPostDate(posts: FeedPost[]): string | null {
  let newest: string | null = null;
  for (const post of posts) {
    if (!newest || post.createdAt > newest) {
      newest = post.createdAt;
    }
  }
  return newest;
}

function restorePublication(items: FeedPost[], post: FeedPost, index: number): FeedPost[] {
  if (items.some((entry) => entry.id === post.id)) {
    return items;
  }
  const result = [...items];
  result.splice(Math.max(0, Math.min(index, result.length)), 0, post);
  return result;
}

function restoreReaction(
  items: FeedPost[],
  publicationId: string,
  previousReaction: SocialReaction | null,
): FeedPost[] {
  return items.map((post) => {
    if (post.id !== publicationId) {
      return post;
    }
    const currentReaction = post.viewer.reaction;
    let likes = post.counters.likes;
    if (currentReaction === null && previousReaction !== null) {
      likes += 1;
    } else if (currentReaction !== null && previousReaction === null) {
      likes = Math.max(0, likes - 1);
    }
    return {
      ...post,
      counters: { ...post.counters, likes },
      viewer: { ...post.viewer, reaction: previousReaction },
    };
  });
}

function restoreViewerFlag(
  items: FeedPost[],
  publicationId: string,
  field: 'saved' | 'reposted',
  previousValue: boolean,
  counter: 'saves' | 'reposts',
): FeedPost[] {
  return items.map((post) => {
    if (post.id !== publicationId) {
      return post;
    }
    const currentValue = post.viewer[field] === true;
    let count = post.counters[counter];
    if (!currentValue && previousValue) {
      count += 1;
    } else if (currentValue && !previousValue) {
      count = Math.max(0, count - 1);
    }
    return {
      ...post,
      counters: { ...post.counters, [counter]: count },
      viewer: { ...post.viewer, [field]: previousValue },
    };
  });
}

/** Applique l'abonnement à toutes les publications du même auteur. */
function markFollowState(
  items: FeedPost[],
  authorId: string,
  following: boolean,
  pending: boolean,
): FeedPost[] {
  return items.map((post) =>
    post.author.id === authorId
      ? {
          ...post,
          viewer: {
            ...post.viewer,
            followingAuthor: following,
            followRequestPending: pending,
          },
        }
      : post,
  );
}
