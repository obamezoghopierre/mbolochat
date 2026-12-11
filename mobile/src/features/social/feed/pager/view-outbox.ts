import { api } from '@/lib/api';
import { getStoredAccessToken } from '@/lib/token-storage';

const OUTBOX_KEY = 'feed:view-outbox:v1';
const MAX_QUEUED_VIEWS = 200;

type PendingView = {
  id: string;
  publicationId: string;
  watchedMs: number;
  completed: boolean;
};

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

/**
 * AsyncStorage chargé paresseusement, comme dans `feed-snapshot.ts` : le
 * module natif n'existe pas sur web ni dans les tests node.
 */
let storage: Storage | null | undefined;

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

async function readOutbox(): Promise<PendingView[]> {
  const store = getStorage();
  if (!store) {
    return [];
  }
  try {
    const raw = await store.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as PendingView[]) : [];
  } catch {
    return [];
  }
}

async function writeOutbox(items: PendingView[]): Promise<void> {
  const store = getStorage();
  if (!store) {
    return;
  }
  try {
    await store.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // best-effort; rien de plus à faire si l'écriture échoue
  }
}

async function removeFromOutbox(id: string): Promise<void> {
  const items = await readOutbox();
  await writeOutbox(items.filter((item) => item.id !== id));
}

/**
 * Remplaçant direct de api.recordView : persiste la vue avant l'envoi et ne
 * la retire de la file qu'après succès — un kill, un crash ou une coupure
 * réseau ne perd plus la donnée.
 */
export async function recordView(
  token: string,
  publicationId: string,
  input: { watchedMs: number; completed?: boolean },
): Promise<void> {
  const items = await readOutbox();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  items.push({
    id,
    publicationId,
    watchedMs: input.watchedMs,
    completed: input.completed ?? false,
  });
  await writeOutbox(items.slice(-MAX_QUEUED_VIEWS));
  try {
    await api.recordView(token, publicationId, input);
    await removeFromOutbox(id);
  } catch {
    // reste en file ; flushViewOutbox réessaiera plus tard
  }
}

let flushing = false;

/** Réessaie les vues en file (appeler au démarrage et au retour au premier plan). */
export async function flushViewOutbox(): Promise<void> {
  if (flushing) {
    return;
  }
  flushing = true;
  try {
    const items = await readOutbox();
    if (items.length === 0) {
      return;
    }
    const token = await getStoredAccessToken();
    if (!token) {
      return; // pas de session active ; on retentera au prochain flush
    }
    for (const item of items) {
      try {
        await api.recordView(token, item.publicationId, {
          watchedMs: item.watchedMs,
          completed: item.completed,
        });
        await removeFromOutbox(item.id);
      } catch {
        // garde en file, prochaine tentative au prochain flush
      }
    }
  } finally {
    flushing = false;
  }
}
