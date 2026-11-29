import { Redirect } from 'expo-router';
import { useEffect } from 'react';

import { FeedScreen as SocialFeedScreen } from '@/features/social/feed/feed-screen';
import { prefetchNotifications } from '@/features/social/notifications/notifications-cache';
import { useAuth } from '@/lib/auth-context';
import { markLaunchReady } from '@/lib/launch-gate';

/**
 * Délai avant de précharger les onglets voisins.
 *
 * Le fil d'accueil part seul, comme chez Facebook : les pages à côté se
 * préparent une fois que la première requête est lancée, jamais devant elle.
 */
const NEIGHBOR_PREFETCH_DELAY_MS = 1500;

/**
 * Onglet d'accueil : le fil social. Le garde d'authentification reste ici, à
 * l'entrée de l'application ; le fil gère lui-même ses états.
 *
 * Le fil se monte même pendant la restauration de session : sans jeton il
 * affiche son squelette dans tout le chrome (barre d'onglets comprise),
 * comme Facebook et Instagram — un seul état de chargement, jamais d'écran
 * noir ni de double squelette entre la session et le fil.
 */
export default function FeedScreen() {
  const { token, loading } = useAuth();

  useEffect(() => {
    if (!token) {
      return;
    }
    const timer = setTimeout(() => prefetchNotifications(token), NEIGHBOR_PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [token]);

  // Pas de session une fois la restauration terminée : la connexion est le
  // premier écran, on la montre. (La session en cours d'examen laisse le
  // squelette du fil à l'écran.)
  useEffect(() => {
    if (!loading && !token) {
      markLaunchReady();
    }
  }, [loading, token]);

  if (!loading && !token) {
    return <Redirect href="/login" />;
  }

  return <SocialFeedScreen />;
}
