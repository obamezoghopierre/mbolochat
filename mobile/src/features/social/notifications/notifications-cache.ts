import { api } from '@/lib/api';
import type { SocialNotificationPage } from '@/lib/types';

/**
 * Dernière page d'activité du compte, gardée en mémoire.
 *
 * L'activité est un onglet voisin de l'accueil : le fil la précharge une fois
 * son propre contenu affiché, comme Facebook prépare les onglets voisins. À
 * l'ouverture, la liste est déjà remplie et le réseau ne fait que la rafraîchir
 * en silence — l'onglet ne montre jamais d'écran de chargement.
 */
const MAX_AGE_MS = 10 * 60 * 1000;

let cached: { token: string; page: SocialNotificationPage; savedAt: number } | null = null;
let pendingToken: string | null = null;

/** Page gardée pour ce compte, ou `null` si elle est absente ou périmée. */
export function readNotificationCache(token: string): SocialNotificationPage | null {
  if (!cached || cached.token !== token) {
    return null;
  }
  return Date.now() - cached.savedAt < MAX_AGE_MS ? cached.page : null;
}

/** Retient la première page d'activité pour la prochaine ouverture de l'onglet. */
export function writeNotificationCache(token: string, page: SocialNotificationPage): void {
  cached = { token, page, savedAt: Date.now() };
}

/**
 * Précharge l'activité en arrière-plan. Silencieux, sans doublon : un onglet
 * ouvert entre-temps lit la page dès qu'elle arrive, ou lance sa propre requête
 * si elle n'est pas encore là.
 */
export function prefetchNotifications(token: string): void {
  if (pendingToken === token || readNotificationCache(token)) {
    return;
  }
  pendingToken = token;
  api
    .notifications(token)
    .then((page) => writeNotificationCache(token, page))
    .catch(() => undefined)
    .finally(() => {
      if (pendingToken === token) {
        pendingToken = null;
      }
    });
}
