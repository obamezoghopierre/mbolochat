import { useCallback, useEffect, useRef, useState } from "react";
import type { SetStateAction } from "react";

import { api } from "@/lib/api";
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

/** Données exposées aux écrans qui montent la grille et sa visionneuse. */
export interface ProfileGridPages {
  pageOf(kind: GridTabKey): TabPageState;
  /** Appelé par un onglet à son premier affichage. */
  needLoad(kind: GridTabKey): void;
  /** Appelé par un onglet quand il approche du bas. */
  requestLoadMore(kind: GridTabKey): void;
  /** Recharge la première page (aussi utilisé comme refresh de la visionneuse). */
  loadTab(kind: GridTabKey): Promise<void>;
  /** Page suivante, dédupliquée (scroll de la grille et de la visionneuse). */
  loadMoreTab(kind: GridTabKey): Promise<void>;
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
  const [pages, setPages] = useState<Partial<Record<GridTabKey, TabPageState>>>(
    {},
  );

  // Copie synchrone des pages pour les guards de pagination (loadMoreTab
  // lit curseur/loadingMore hors rendu).
  const pagesRef = useRef(pages);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  const pageOf = useCallback(
    (kind: GridTabKey): TabPageState => pages[kind] ?? EMPTY_PAGE,
    [pages],
  );

  const patchPage = useCallback(
    (kind: GridTabKey, patch: Partial<TabPageState>) => {
      setPages((current) => ({
        ...current,
        [kind]: { ...(current[kind] ?? EMPTY_PAGE), ...patch },
      }));
    },
    [],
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
    async (kind: GridTabKey) => {
      try {
        const page = await fetchPageFor(kind);
        patchPage(kind, {
          items: page.items,
          cursor: page.nextCursor,
          loadingMore: false,
        });
      } catch {
        patchPage(kind, { items: [], cursor: null, loadingMore: false });
      }
    },
    [fetchPageFor, patchPage],
  );

  const loadMoreTab = useCallback(
    async (kind: GridTabKey) => {
      const current = pagesRef.current[kind] ?? EMPTY_PAGE;
      if (!current.cursor || current.loadingMore) {
        return;
      }
      patchPage(kind, { loadingMore: true });
      try {
        const page = await fetchPageFor(kind, current.cursor);
        setPages((state) => {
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
        patchPage(kind, { loadingMore: false });
      }
    },
    [fetchPageFor, patchPage],
  );

  const needLoad = useCallback(
    (kind: GridTabKey) => {
      void loadTab(kind);
    },
    [loadTab],
  );
  const requestLoadMore = useCallback(
    (kind: GridTabKey) => {
      void loadMoreTab(kind);
    },
    [loadMoreTab],
  );

  const setTabItems = useCallback(
    (kind: GridTabKey, updater: SetStateAction<FeedPost[]>) => {
      setPages((state) => {
        const prev = state[kind] ?? EMPTY_PAGE;
        const items =
          typeof updater === "function" ? updater(prev.items ?? []) : updater;
        return { ...state, [kind]: { ...prev, items } };
      });
    },
    [],
  );

  return {
    pageOf,
    needLoad,
    requestLoadMore,
    loadTab,
    loadMoreTab,
    setTabItems,
  };
}
