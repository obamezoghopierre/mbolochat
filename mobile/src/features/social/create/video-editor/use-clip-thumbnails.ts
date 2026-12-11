import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useState } from 'react';

/**
 * Vignettes de la bande de rushes.
 *
 * `expo-video-thumbnails` décode une image par appel : on les demande une par
 * une, en s'arrêtant dès que la timeline est démontée ou que l'échelle change.
 * Le cache est un module (comme celui du sélecteur « Créer ») : revenir sur
 * l'éditeur ne redécode pas le même rush.
 */
const CACHE_LIMIT = 32;
const cache = new Map<string, string>();

export function useClipThumbnails(
  uri: string | null,
  durationMs: number,
  count: number,
): string[] {
  const [thumbs, setThumbs] = useState<string[]>([]);

  useEffect(() => {
    if (!uri || durationMs <= 0 || count <= 0) {
      return;
    }
    let cancelled = false;
    // Une vignette par case, réparties sur tout le rush : la première vient du
    // début, la dernière de la fin.
    const times = Array.from({ length: count }, (_, index) =>
      Math.round((durationMs * index) / Math.max(1, count)),
    );

    void (async () => {
      const next: string[] = [];
      for (const time of times) {
        if (cancelled) {
          return;
        }
        const key = `${uri}#${time}`;
        const cached = cache.get(key);
        if (cached) {
          next.push(cached);
        } else {
          try {
            const result = await VideoThumbnails.getThumbnailAsync(uri, { time });
            if (cache.size >= CACHE_LIMIT) {
              const oldest = cache.keys().next().value;
              if (oldest) {
                cache.delete(oldest);
              }
            }
            cache.set(key, result.uri);
            next.push(result.uri);
          } catch {
            // Rush illisible ou codec absent : la case reste vide, la timeline
            // garde sa largeur et la lecture reste la seule source de vérité.
          }
        }
        if (!cancelled) {
          setThumbs([...next]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [count, durationMs, uri]);

  return thumbs;
}
