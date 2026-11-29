import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { FeedSurface } from '@/constants/theme';
import { SearchView } from '@/features/social/discover/search-view';
import { useAuth } from '@/lib/auth-context';
import { markLaunchReady } from '@/lib/launch-gate';

/**
 * Page « Recherche » : ouverte par la loupe du fil et par les liens
 * `/search?q=…` (hashtags). Écran de la pile racine, au-dessus des onglets —
 * la barre du bas n'y apparaît pas.
 */
export default function SearchScreen() {
  const { token, loading } = useAuth();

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

  return <SearchView />;
}
