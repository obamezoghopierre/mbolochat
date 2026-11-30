import type {
  PresencePermissions,
  PresenceRelation,
  PresenceUser,
} from './presence.types.js';

/** Ce qu'un compte accepte de montrer à cette relation-là. */
function sharesLastSeen(user: PresenceUser, relation: PresenceRelation): boolean {
  return (
    user.lastSeenVisibility === 'everyone' ||
    (user.lastSeenVisibility === 'contacts' && relation.isContact)
  );
}

/**
 * Même question pour l'état « en ligne » : soit il suit la dernière connexion
 * (« comme la dernière connexion »), soit il est ouvert à tout le monde.
 */
function sharesOnline(user: PresenceUser, relation: PresenceRelation): boolean {
  return (
    user.onlineVisibility === 'everyone' ||
    (user.onlineVisibility === 'same_as_last_seen' && sharesLastSeen(user, relation))
  );
}

/**
 * Seule autorité de visibilité de la présence. Le serveur ne doit jamais
 * retourner au client un champ que cette fonction n'autorise pas.
 *
 * - soi-même : tout est visible ;
 * - blocage dans un sens ou l'autre : rien ;
 * - « contacts » se lit sur la cible comme sur le demandeur : le lien est une
 *   conversation partagée, donc symétrique ;
 * - **réciprocité, comme WhatsApp** : cacher sa dernière connexion ou son
 *   statut en ligne prive aussi de celui des autres. On ne voit que ce qu'on
 *   accepte de montrer — sans quoi le réglage ne protège rien : il suffirait
 *   de garder le sien fermé pour lire celui de tout le monde.
 */
export function canSeePresence(
  viewer: PresenceUser,
  target: PresenceUser,
  relation: PresenceRelation,
): PresencePermissions {
  if (viewer.id === target.id) {
    return { canSeeOnline: true, canSeeLastSeen: true };
  }
  if (relation.blocked) {
    return { canSeeOnline: false, canSeeLastSeen: false };
  }

  const canSeeLastSeen = sharesLastSeen(target, relation) && sharesLastSeen(viewer, relation);
  const canSeeOnline = sharesOnline(target, relation) && sharesOnline(viewer, relation);

  return { canSeeOnline, canSeeLastSeen };
}
