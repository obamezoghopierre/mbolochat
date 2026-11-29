/**
 * Joignabilité réelle de l'API, alimentée par les réponses de `request()`.
 *
 * `expo-network` seul ne suffit pas : sur certains appareils (VPN, réseaux
 * privés, portail captif, validation « internet » d'Android), le système
 * annonce « hors ligne » alors que l'API répond — et inversement un réseau
 * « connecté » peut ne pas joindre le serveur. La bannière du fil suit donc
 * les requêtes : `false` = dernier appel réseau en échec, `true` = réponse
 * reçue, `null` = aucune requête tentée pour l'instant.
 */

type Listener = (reachable: boolean) => void;

let reachable: boolean | null = null;
const listeners = new Set<Listener>();

export function reportApiReachable(value: boolean): void {
  if (reachable === value) {
    return;
  }
  reachable = value;
  for (const listener of listeners) {
    listener(value);
  }
}

export function apiReachable(): boolean | null {
  return reachable;
}

export function subscribeApiHealth(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
