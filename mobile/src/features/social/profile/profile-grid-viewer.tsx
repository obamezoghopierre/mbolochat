import { useCallback, useEffect, useRef } from "react";
import type { Dispatch, SetStateAction } from "react";

import { DiscoverViewer } from "@/features/social/discover/discover-viewer";
import { usePostListActions } from "@/features/social/discover/use-post-list-actions";
import type { FeedPost } from "@/lib/types";

import type { GridTabKey, TabPageState } from "./use-profile-grid-pages";

/**
 * Visionneuse plein écran d'un onglet de grille : même liste que la grille
 * (`page`), actions partagées via `usePostListActions` — une interaction
 * dedans met à jour les vignettes derrière, comme la visionneuse de
 * Découvrir. Montée par l'écran en calque `absoluteFill` (pas de Modal :
 * sa fenêtre Android ne couvre pas la zone de la barre de navigation et
 * laissait un vide sous le média).
 */
export function ProfileGridViewer({
  token,
  kind,
  index,
  page,
  setTabItems,
  onLoadMore,
  onRefresh,
  onClose,
}: {
  token: string;
  kind: GridTabKey;
  index: number;
  page: TabPageState;
  setTabItems: (kind: GridTabKey, updater: SetStateAction<FeedPost[]>) => void;
  onLoadMore: () => void;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const itemsRef = useRef<FeedPost[]>([]);
  useEffect(() => {
    itemsRef.current = page.items ?? [];
  }, [page.items]);

  const setItems = useCallback<Dispatch<SetStateAction<FeedPost[]>>>(
    (updater) => setTabItems(kind, updater),
    [kind, setTabItems],
  );
  const actions = usePostListActions({ token, itemsRef, setItems });

  const items = page.items ?? [];
  return (
    <DiscoverViewer
      items={items}
      initialIndex={Math.min(index, Math.max(0, items.length - 1))}
      // La grille continue de charger pendant la lecture.
      hasMore={page.cursor !== null}
      onLoadMore={onLoadMore}
      onRefresh={onRefresh}
      actions={actions}
      onClose={onClose}
    />
  );
}
