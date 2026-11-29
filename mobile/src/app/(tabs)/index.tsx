import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { FeedSurface } from '@/constants/theme';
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
 * Pendant la restauration de session, l'écran de lancement natif reste
 * affiché (cf. `launch-gate`) : rien à dessiner ici, sinon un second logo
 * apparaîtrait entre le lancement et le fil.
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

  // Pas de session : la connexion est le premier écran, on la montre.
  useEffect(() => {
    if (!loading && !token) {
      markLaunchReady();
    }
  }, [loading, token]);

  if (loading) {
    return <View style={{ flex: 1, backgroundColor: FeedSurface.background }} />;
  }

  if (!token) {
    return <Redirect href="/login" />;
  }

  return <SocialFeedScreen />;
}
