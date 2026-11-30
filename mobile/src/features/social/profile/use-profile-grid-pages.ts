import { useCallback, useEffect, useRef, useState } from "react";
import type { SetStateAction } from "react";

import { api } from "@/lib/api";
import { connectSocket } from "@/lib/socket";
import type { FeedPost } from "@/lib/types";

/** Onglets de la grille de profil. */
export type GridTabKey = "posts" | "videos" | "photos" | "saved" | "liked";

/**
 * État de pagination d'un onglet. Il vit dans ce hook (et non dans la
 * grille) pour que la grille et la visionneuse plein écran partagent la
 * même liste : un like/save pris dans la visionneuse met à jour la vignette
 * au retour, comme sur Instagram.
 */
export interface TabPageState {
  items: FeedPost[] | null;
  cursor: string | null;
  loadingMore: boolean;
}

const EMPTY_PAGE: TabPageState = {
  items: null,
  cursor: null,
  loadingMore: false,
};

type GridPages = Partial<Record<GridTabKey, TabPageState>>;
const EMPTY_PAGES: GridPages = {};

/** Données exposées aux écrans qui montent la grille et sa visionneuse. */
export interface ProfileGridPages {
  pageOf(kind: GridTabKey): TabPageState;
  /** Appelé par un onglet à son premier affichage. */
  needLoad(kind: GridTabKey): void;
  /** Appelé par un onglet quand il approche du bas. */
  requestLoadMore(kind: GridTabKey): void;
  /** Recharge la première page (aussi utilisé comme refresh de la visionneuse). */
  loadTab(kind: GridTabKey, requestScope?: string): Promise<void>;
  /**
   * Recharge d'un coup les onglets déjà chargés — après une publication ou
   * une suppression. Ceux qui n'ont jamais été ouverts restent à charger au
   * premier affichage, comme avant.
   */
  refreshLoaded(): Promise<void>;
  /** Page suivante, dédupliquée (scroll de la grille et de la visionneuse). */
  loadMoreTab(kind: GridTabKey, requestScope?: string): Promise<void>;
  /** Écrit dans la liste d'un onglet (actions de la visionneuse). */
  setTabItems(kind: GridTabKey, updater: SetStateAction<FeedPost[]>): void;
}

/**
 * Pagination des onglets de la grille de profil : chaque onglet charge sa
 * première page à son premier affichage et les suivantes à l'approche du
 * bas. Publications = tout, Photos/Vidéos filtrés sur le type de média,
 * Enregistrés/Aimés via leurs endpoints dédiés.
 */
export function useProfileGridPages({
  userId,
  token,
}: {
  userId: string;
  token: string;
}): ProfileGridPages {
  // Les pages sont cloisonnées par compte visité + session : une réponse
  // tardive d'un ancien profil ne doit jamais repeindre la grille du nouveau.
  const scope = `${token}\u0000${userId}`;
  const [pagesByScope, setPagesByScope] = useState<Record<string, GridPages>>({});
  const pages = pagesByScope[scope] ?? EMPTY_PAGES;

  // Copie synchrone des pages pour les gardes de pagination (loadMoreTab
  // lit curseur/loadingMore hors rendu).
  const pagesRef = useRef<{ scope: string; pages: GridPages }>({
    scope,
    pages: EMPTY_PAGES,
  });
  useEffect(() => {
    pagesRef.current = { scope, pages };
  }, [scope, pages]);

  // Une seule première page et une seule page suivante par onglet/scope, même
  // si plusieurs onglets ou la visionneuse demandent la même donnée.
  const firstLoads = useRef(new Set<string>());
  const moreLoads = useRef(new Set<string>());

  const updatePages = useCallback(
    (requestScope: string, updater: (current: GridPages) => GridPages) => {
      setPagesByScope((current) => {
        const next: Record<string, GridPages> = {
          ...current,
          [requestScope]: updater(current[requestScope] ?? EMPTY_PAGES),
        };
        // À chaque écriture on ne garde que le scope affiché et celui de la
        // requête en vol : l'historique de navigation ne transforme pas le
        // hook en cache illimité (purge dans l'updater, pas d'effet).
        const keep = new Set([pagesRef.current.scope, requestScope]);
        for (const key of Object.keys(next)) {
          if (!keep.has(key)) {
            delete next[key];
          }
        }
        return next;
      });
    },
    [],
  );

  const pageOf = useCallback(
    (kind: GridTabKey): TabPageState => pages[kind] ?? EMPTY_PAGE,
    [pages],
  );

  /**
   * Compteurs en direct sur les vignettes.
   *
   * Le serveur pousse `publication:stats` à l'auteur (valeurs brutes) et aux
   * lecteurs autorisés. La grille n'écoutait rien : une j'aime ou un
   * commentaire reçu depuis un autre appareil ne bougeait qu'après un
   * rechargement.
   */
  useEffect(() => {
    if (!token) {
      return;
    }
    const socket = connectSocket(token);
    const handleStats = (payload: {
      publicationId?: string;
      counters?: FeedPost["counters"];
    }) => {
      const publicationId = payload?.publicationId;
      const counters = payload?.counters;
      if (!publicationId || !counters) {
        return;
      }
      updatePages(scope, (state) => {
        let changed = false;
        const next: GridPages = { ...state };
        for (const kind of Object.keys(state) as GridTabKey[]) {
          const items = state[kind]?.items;
          if (!items?.some((item) => item.id === publicationId)) {
            continue;
          }
          changed = true;
          next[kind] = {
            ...(state[kind] ?? EMPTY_PAGE),
            items: items.map((item) =>
              item.id === publicationId
                ? { ...item, counters: { ...item.counters, ...counters } }
                : item,
            ),
          };
        }
        return changed ? next : state;
      });
    };
    socket.on("publication:stats", handleStats);
    return () => {
      socket.off("publication:stats", handleStats);
    };
  }, [scope, token, updatePages]);
  const patchPage = useCallback(
    (kind: GridTabKey, patch: Partial<TabPageState>, requestScope = scope) => {
      updatePages(requestScope, (current) => ({
        ...current,
        [kind]: { ...(current[kind] ?? EMPTY_PAGE), ...patch },
      }));
    },
    [scope, updatePages],
  );

  const fetchPageFor = useCallback(
    (kind: GridTabKey, cursor?: string) => {
      switch (kind) {
        case "videos":
          return api.userPublications(token, userId, cursor, "video");
        case "photos":
          return api.userPublications(token, userId, cursor, "image");
        case "saved":
          return api.saved(token, { cursor });
        case "liked":
          return api.liked(token, { cursor });
        default:
          return api.userPublications(token, userId, cursor);
      }
    },
    [token, userId],
  );

  const loadTab = useCallback(
    async (kind: GridTabKey, requestScope = scope) => {
      const loadKey = `${requestScope}\u0000${kind}`;
      if (firstLoads.current.has(loadKey)) {
        return;
      }
      firstLoads.current.add(loadKey);
      try {
        const page = await fetchPageFor(kind);
        patchPage(
          kind,
          {
            items: page.items,
            cursor: page.nextCursor,
            loadingMore: false,
          },
          requestScope,
        );
      } catch {
        patchPage(
          kind,
          { items: [], cursor: null, loadingMore: false },
          requestScope,
        );
      } finally {
        firstLoads.current.delete(loadKey);
      }
    },
    [fetchPageFor, patchPage, scope],
  );

  const loadMoreTab = useCallback(
    async (kind: GridTabKey, requestScope = scope) => {
      const snapshot =
        pagesRef.current.scope === requestScope
          ? pagesRef.current.pages
          : EMPTY_PAGES;
      const current = snapshot[kind] ?? EMPTY_PAGE;
      if (!current.cursor || current.loadingMore) {
        return;
      }
      const loadKey = `${requestScope}\u0000${kind}`;
      if (moreLoads.current.has(loadKey)) {
        return;
      }
      moreLoads.current.add(loadKey);
      patchPage(kind, { loadingMore: true }, requestScope);
      try {
        const page = await fetchPageFor(kind, current.cursor);
        updatePages(requestScope, (state) => {
          const prev = state[kind] ?? EMPTY_PAGE;
          const known = new Set((prev.items ?? []).map((item) => item.id));
          return {
            ...state,
            [kind]: {
              ...prev,
              loadingMore: false,
              cursor: page.nextCursor,
              items: [
                ...(prev.items ?? []),
                ...page.items.filter((item) => !known.has(item.id)),
              ],
            },
          };
        });
      } catch {
        // La page suivante reste disponible via un nouvel essai.
        patchPage(kind, { loadingMore: false }, requestScope);
      } finally {
        moreLoads.current.delete(loadKey);
      }
    },
    [fetchPageFor, patchPage, scope, updatePages],
  );

  const needLoad = useCallback(
    (kind: GridTabKey) => {
      void loadTab(kind);
    },
    [loadTab],
  );

  /**
   * Rafraîchissement global de la grille : on relit les onglets qui ont déjà
   * des données, sans toucher à ceux qui n'ont jamais été affichés.
   */
  const refreshLoaded = useCallback(async () => {
    const current = pagesRef.current.pages;
    const kinds = (Object.keys(current) as GridTabKey[]).filter(
      (kind) => current[kind]?.items != null,
    );
    await Promise.all(kinds.map((kind) => loadTab(kind)));
  }, [loadTab]);
  const requestLoadMore = useCallback(
    (kind: GridTabKey) => {
      void loadMoreTab(kind);
    },
    [loadMoreTab],
  );

  const setTabItems = useCallback(
    (kind: GridTabKey, updater: SetStateAction<FeedPost[]>) => {
      updatePages(scope, (state) => {
        const prev = state[kind] ?? EMPTY_PAGE;
        const items =
          typeof updater === "function" ? updater(prev.items ?? []) : updater;
        return { ...state, [kind]: { ...prev, items } };
      });
    },
    [scope, updatePages],
  );

  return {
    pageOf,
    needLoad,
    requestLoadMore,
    loadTab,
    refreshLoaded,
    loadMoreTab,
    setTabItems,
  };
}
