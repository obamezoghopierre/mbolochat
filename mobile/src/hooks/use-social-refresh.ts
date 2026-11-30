import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { socialVersion, subscribeSocialChanges } from '@/lib/social-refresh';

/**
 * Relit un écran quand le contenu social change.
 *
 * Deux moments : à l'entrée sur l'écran (publication faite depuis un autre
 * onglet) et **pendant** l'affichage, quand le serveur signale une publication
 * créée ou supprimée depuis un autre appareil. Sans ce second cas, il fallait
 * quitter puis revenir pour voir la mise à jour.
 *
 * La version comparée évite l'excès inverse : revenir sur un écran sans que
 * rien n'ait bougé ne relance aucune requête.
 */
export function useSocialRefresh(onRefresh: () => void): void {
  const seen = useRef(socialVersion());
  const focused = useRef(false);
  const refresh = useRef(onRefresh);

  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);

  useEffect(
    () =>
      subscribeSocialChanges(() => {
        // Un écran en arrière-plan n'a rien à relire tout de suite : la
        // comparaison de version fera le travail à son retour.
        if (!focused.current) {
          return;
        }
        seen.current = socialVersion();
        refresh.current();
      }),
    [],
  );

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      if (socialVersion() !== seen.current) {
        seen.current = socialVersion();
        refresh.current();
      }
      return () => {
        focused.current = false;
      };
    }, []),
  );
}
