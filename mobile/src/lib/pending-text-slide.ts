import type { TextSlideContent } from '@/lib/types';

/**
 * Transfert ponctuel d'une carte texte vers l'éditeur de carrousel :
 * - création : `text-slide` pose `{id: null, content}` à la validation,
 *   `edit.tsx` l'insère dans `slideOrder` au retour du focus ;
 * - édition : `edit.tsx` pré-remplit l'écran avec `{id, content}` de la
 *   diapositive tapée, `text-slide` le repose à la validation et `edit.tsx`
 *   remplace l'entrée existante.
 */
export interface PendingTextSlide {
  /** Id de la diapositive éditée, `null` pour une création. */
  id: string | null;
  content: TextSlideContent;
}

let pending: PendingTextSlide | null = null;

export function setPendingTextSlide(slide: PendingTextSlide | null): void {
  pending = slide;
}

export function consumePendingTextSlide(): PendingTextSlide | null {
  const value = pending;
  pending = null;
  return value;
}
