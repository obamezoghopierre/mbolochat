import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { socialVersion } from '@/lib/social-refresh';

/**
 * Relit un écran quand il reprend le focus **et** que le contenu social a
 * changé entre-temps.
 *
 * Le fil et le profil restent montés : une publication créée depuis un autre
 * écran ne les touchait pas, il fallait tirer pour rafraîchir. La version
 * évite l'excès inverse — revenir sur le profil sans que rien n'ait bougé ne
 * relance aucune requête.
 */
export function useSocialRefresh(onRefresh: () => void): void {
  const seen = useRef(socialVersion());
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);

  useFocusEffect(
    useCallback(() => {
      if (socialVersion() === seen.current) {
        return;
      }
      seen.current = socialVersion();
      refresh.current();
    }, []),
  );
}
