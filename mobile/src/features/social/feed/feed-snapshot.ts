import { Image } from 'expo-image';

import type { FeedPost, FeedTab } from '@/lib/types';

/**
 * Fil de la dernière visite, gardé sur l'appareil (par compte et par onglet),
 * comme Instagram et TikTok : au démarrage, l'accueil affiche tout de suite
 * les premiers posts déjà vus, puis le réseau les remplace en arrière-plan.
 *
 * Lecture synchrone après `hydrateFeedSnapshots` (appelé pendant la
 * restauration de session, avant le premier rendu du fil). Module natif
 * AsyncStorage optionnel, chargé comme dans `cache.ts` : sans lui, le fil
 * repart du réseau comme avant.
 */

interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

interface Snapshot {
  items: FeedPost[];
  cursor: string | null;
  savedAt: number;
  /** Publication à l'écran au moment de la fermeture : la réouverture y revient. */
  lastId?: string | null;
}

/**
 * Posts gardés par onglet : de quoi remplir l'écran et précharger la suite.
 * Une vingtaine, comme une première page : au démarrage, l'accueil a de quoi
 * défiler avant que le réseau ne réponde.
 */
const SNAPSHOT_SIZE = 20;
/**
 * Au-delà, l'instantané est trop vieux pour être montré (posts supprimés…).
 * Un mois : un compte peu actif retrouve quand même son fil au démarrage, comme
 * sur Instagram, plutôt que de repartir sur un squelette.
 */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const PREFIX = 'mbolo:feed:v1:';
const TABS: readonly FeedTab[] = ['for-you', 'following', 'local'];

let storage: Storage | null | undefined;
const memory = new Map<string, Snapshot>();
let ownerId: string | null = null;

function getStorage(): Storage | null {
  if (storage === undefined) {
    try {
      const loader = (globalThis as { require?: (id: string) => unknown }).require;
      const mod = (loader
        ? loader('@react-native-async-storage/async-storage')
        : // eslint-disable-next-line @typescript-eslint/no-require-imports
          require('@react-native-async-storage/async-storage')) as { default?: Storage } & Storage;
      storage = mod.default ?? mod;
    } catch {
      storage = null;
    }
  }
  return storage;
}

function keyFor(userId: string, tab: FeedTab): string {
  return `${PREFIX}${userId}:${tab}`;
}

/**
 * Médias des toutes premières publications, chauffés pendant que l'écran de
 * lancement est encore affiché : quand le splash se retire, la photo de la
 * première publication est déjà dans le cache d'images et s'affiche sans
 * délai. Deux posts, un média chacun : volontairement minuscule.
 */
function warmFirstMedia(items: FeedPost[]): void {
  const uris: string[] = [];
  for (const post of items.slice(0, 2)) {
    const media = post.media?.[0];
    const uri = media?.posterUrl ?? media?.url;
    if (uri) {
      uris.push(uri);
    }
  }
  if (uris.length > 0) {
    void Image.prefetch(uris).catch(() => undefined);
  }
}

function parse(raw: string | null): Snapshot | null {
  if (!raw) {
    return null;
  }
  try {
    const value = JSON.parse(raw) as Snapshot;
    if (
      !Array.isArray(value?.items) ||
      !Number.isFinite(value.savedAt) ||
      (value.cursor !== null && typeof value.cursor !== 'string') ||
      (value.lastId !== undefined && value.lastId !== null && typeof value.lastId !== 'string')
    ) {
      return null;
    }
    return Date.now() - value.savedAt < MAX_AGE_MS ? value : null;
  } catch {
    return null;
  }
}

/** Charge en mémoire les fils enregistrés du compte (à appeler au démarrage). */
export async function hydrateFeedSnapshots(userId: string): Promise<void> {
  ownerId = userId;
  memory.clear();
  const store = getStorage();
  if (!store) {
    return;
  }
  await Promise.all(
    TABS.map(async (tab) => {
      try {
        const snapshot = parse(await store.getItem(keyFor(userId, tab)));
        if (snapshot && snapshot.items.length > 0) {
          memory.set(tab, snapshot);
          // Le splash est encore à l'écran : c'est maintenant qu'il faut
          // télécharger la photo du premier post, pas au premier rendu.
          if (tab === 'for-you') {
            warmFirstMedia(snapshot.items);
          }
        }
      } catch {
        // Lecture impossible : le fil repart du réseau.
      }
    }),
  );
}

/** Fil enregistré de l'onglet pour le compte courant, ou `null`. */
export function readFeedSnapshot(userId: string | null, tab: FeedTab): Snapshot | null {
  if (!userId || userId !== ownerId) {
    return null;
  }
  return memory.get(tab) ?? null;
}

/**
 * Fil de la dernière visite, lu sur l'appareil si la mémoire du démarrage est
 * vide. Sert au premier rendu du fil : cache d'abord, réseau ensuite.
 */
export async function loadFeedSnapshot(
  userId: string | null,
  tab: FeedTab,
): Promise<Snapshot | null> {
  const inMemory = readFeedSnapshot(userId, tab);
  if (inMemory) {
    return inMemory;
  }
  if (!userId) {
    return null;
  }
  // La mémoire du démarrage peut manquer (restauration de session plus lente
  // que le premier rendu du fil) : on relit alors l'appareil directement, pour
  // afficher la dernière visite au lieu du squelette.
  const store = getStorage();
  if (!store) {
    return null;
  }
  try {
    const snapshot = parse(await store.getItem(keyFor(userId, tab)));
    if (snapshot && snapshot.items.length > 0) {
      if (userId === ownerId) {
        memory.set(tab, snapshot);
      }
      return snapshot;
    }
  } catch {
    // Lecture impossible : le fil repart du réseau.
  }
  return null;
} 

/** Décalage avant d'écrire la position sur l'appareil (évite une écriture par swipe). */
const POSITION_FLUSH_MS = 1200;
const positionTimers = new Map<FeedTab, ReturnType<typeof setTimeout>>();

/**
 * Mémorise la publication à l'écran pour la prochaine ouverture : mémoire
 * immédiatement, appareil avec un léger délai — un swipe ne doit pas coûter
 * une écriture disque.
 */
export function saveFeedPosition(
  userId: string | null,
  tab: FeedTab,
  postId: string,
): void {
  if (!userId || userId !== ownerId) {
    return;
  }
  const snapshot = memory.get(tab);
  if (!snapshot || snapshot.lastId === postId) {
    return;
  }
  memory.set(tab, { ...snapshot, lastId: postId });
  const store = getStorage();
  if (!store) {
    return;
  }
  const previous = positionTimers.get(tab);
  if (previous) {
    clearTimeout(previous);
  }
  positionTimers.set(
    tab,
    setTimeout(() => {
      positionTimers.delete(tab);
      const current = memory.get(tab);
      if (current) {
        void store
          .setItem(keyFor(userId, tab), JSON.stringify(current))
          .catch(() => undefined);
      }
    }, POSITION_FLUSH_MS),
  );
}

/**
 * Place une publication tout juste publiée en tête du snapshot « Pour toi » :
 * le fil rouvre sur elle, comme Facebook qui montre la publication fraîche
 * en premier. Mémoire + appareil ; sans effet si l'instantané est vide ou si
 * la publication y figure déjà.
 */
export function prependFeedSnapshot(post: FeedPost): void {
  if (!ownerId) {
    return;
  }
  const snapshot = memory.get('for-you');
  if (!snapshot || snapshot.items.some((item) => item.id === post.id)) {
    return;
  }
  const next: Snapshot = {
    items: [post, ...snapshot.items].slice(0, SNAPSHOT_SIZE),
    // Le curseur reste valable : la fusion côté client dédoublonne.
    cursor: snapshot.cursor,
    savedAt: Date.now(),
    lastId: snapshot.lastId ?? null,
  };
  memory.set('for-you', next);
  const store = getStorage();
  if (store) {
    void store
      .setItem(keyFor(ownerId, 'for-you'), JSON.stringify(next))
      .catch(() => undefined);
  }
}

export function saveFeedSnapshot(
  userId: string | null,
  tab: FeedTab,
  items: FeedPost[],
  cursor: string | null,
): void {
  if (!userId) {
    return;
  }
  if (items.length === 0) {
    if (userId === ownerId) {
      memory.delete(tab);
    }
    const store = getStorage();
    if (store) {
      void store.removeItem(keyFor(userId, tab)).catch(() => undefined);
    }
    return;
  }
  const previous = memory.get(tab);
  const lastId = previous?.lastId ?? null;
  // La personne a pu défiler au-delà de la première page avant de fermer :
  // on garde alors une fenêtre autour de sa position, pas le début du fil —
  // sinon la réouverture la ramènerait en tête. Dans ce cas le curseur de
  // pagination ne correspond plus à l'extrait : on le retire, la pagination
  // repartira du réseau (le merge dédoublonne).
  const lastIdx = lastId ? items.findIndex((post) => post.id === lastId) : -1;
  let kept = items.slice(0, SNAPSHOT_SIZE);
  let keptCursor = items.length <= SNAPSHOT_SIZE ? cursor : null;
  if (lastIdx >= SNAPSHOT_SIZE) {
    kept = items.slice(
      Math.max(0, lastIdx - 4),
      lastIdx + SNAPSHOT_SIZE - 4,
    );
    keptCursor = null;
  }
  const snapshot: Snapshot = {
    items: kept,
    cursor: keptCursor,
    savedAt: Date.now(),
    lastId,
  };
  if (userId === ownerId) {
    memory.set(tab, snapshot);
  }
  const store = getStorage();
  if (store) {
    void store.setItem(keyFor(userId, tab), JSON.stringify(snapshot)).catch(() => undefined);
  }
}

/** Efface les fils enregistrés d'un compte (déconnexion). */
export async function clearFeedSnapshots(userId: string): Promise<void> {
  if (userId === ownerId) {
    memory.clear();
    ownerId = null;
  }
  const store = getStorage();
  if (!store) {
    return;
  }
  await Promise.all(
    TABS.map((tab) => store.removeItem(keyFor(userId, tab)).catch(() => undefined)),
  );
}
