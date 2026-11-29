import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { FeedSurface } from '@/constants/theme';
import { ReelsScreen } from '@/features/social/feed/reels-view';
import { useAuth } from '@/lib/auth-context';
import { markLaunchReady } from '@/lib/launch-gate';

/**
 * Onglet « Réels » de la barre du bas : le fil vidéo dédié en plein écran,
 * comme l'onglet Reels d'Instagram. La barre du bas s'y masque — voir
 * `ReelsScreen`.
 */
export default function ReelsTab() {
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

  return <ReelsScreen />;
}
