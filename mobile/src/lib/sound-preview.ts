import { useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * Aperçu sonore de la bibliothèque musicale et de la création.
 *
 * Un seul lecteur natif partagé, comme les notes vocales : jamais deux pistes
 * en même temps, et la mémoire reste stable dans une longue liste. L'aperçu
 * de la bibliothèque dure au plus quelques secondes puis s'arrête de
 * lui-même — il ne s'agit pas de lire le morceau, seulement d'en juger
 * l'intro. L'aperçu de publication, lui, joue en continu (voir
 * `playSoundContinuously`).
 */

/** Durée maximale d'un aperçu, en millisecondes. */
export const PREVIEW_LENGTH_MS = 15_000;

type PreviewState = {
  /** Piste en cours d'aperçu, `null` si rien ne joue. */
  id: string | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
};

const IDLE: PreviewState = { id: null, playing: false, positionMs: 0, durationMs: 0 };

let state: PreviewState = IDLE;
let player: AudioPlayer | null = null;
let subscription: { remove: () => void } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function setState(patch: Partial<PreviewState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function release() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  subscription?.remove();
  subscription = null;
  try {
    player?.pause();
    player?.remove();
  } catch {
    // Lecteur déjà libéré côté natif : rien à faire.
  }
  player = null;
}

/** Arrête l'aperçu en cours (fermeture d'écran, changement de piste). */
export function stopSoundPreview() {
  release();
  setState(IDLE);
}

/**
 * Lance l'aperçu d'une piste, ou l'arrête si c'est déjà celle qui joue.
 * Une erreur réseau ou un fichier illisible laisse simplement l'état au repos.
 *
 * `startMs` fait démarrer l'écoute à un point donné du morceau : c'est ce
 * qu'entend l'auteur quand il choisit le début de son extrait.
 */
export async function toggleSoundPreview(
  id: string,
  uri: string | null,
  durationHintMs: number,
  startMs = 0,
): Promise<void> {
  if (state.id === id && player) {
    stopSoundPreview();
    return;
  }
  await previewSoundFrom(id, uri, durationHintMs, startMs);
}

/**
 * Écoute une piste depuis un point donné, sans bascule : chaque appel repart
 * du nouveau point. Sert à choisir le début d'un extrait — on doit entendre
 * le résultat pendant qu'on déplace la poignée. L'écoute reste courte, comme
 * celle de la bibliothèque.
 */
export async function previewSoundFrom(
  id: string,
  uri: string | null,
  durationHintMs: number,
  startMs: number,
): Promise<void> {
  await startPreview(id, uri, durationHintMs, startMs, false);
}

/**
 * Écoute continue, en boucle et sans limite de durée : l'aperçu de
 * publication, où la piste tient lieu de bande-son tant que l'écran est ouvert.
 */
export async function playSoundContinuously(
  id: string,
  uri: string | null,
  durationHintMs: number,
  startMs: number,
): Promise<void> {
  await startPreview(id, uri, durationHintMs, startMs, true);
}

/** Unique chemin de création d'un lecteur d'aperçu. */
async function startPreview(
  id: string,
  uri: string | null,
  durationHintMs: number,
  startMs: number,
  continuous: boolean,
): Promise<void> {
  release();
  if (!uri) {
    setState(IDLE);
    return;
  }
  try {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    const next = createAudioPlayer({ uri }, { updateInterval: 250 });
    player = next;
    next.loop = continuous;
    setState({ id, playing: false, positionMs: Math.max(0, startMs), durationMs: durationHintMs });

    subscription = next.addListener('playbackStatusUpdate', (status) => {
      if (player !== next) {
        return; // événement d'un lecteur remplacé
      }
      if (status.didJustFinish && !continuous) {
        stopSoundPreview();
        return;
      }
      setState({
        playing: status.playing,
        positionMs: Math.round((status.currentTime ?? 0) * 1000),
        durationMs:
          status.duration && status.duration > 0
            ? Math.round(status.duration * 1000)
            : durationHintMs,
      });
    });

    next.play();
    if (startMs > 0) {
      // La tête est placée après le lancement : un `seekTo` avant `play()`
      // est parfois ignoré par un lecteur pas encore prêt.
      void next.seekTo(startMs / 1000).catch(() => undefined);
    }
    if (!continuous) {
      // L'aperçu s'arrête tout seul : on ne laisse pas un lecteur tourner.
      timer = setTimeout(() => stopSoundPreview(), PREVIEW_LENGTH_MS);
    }
  } catch {
    release();
    setState(IDLE);
  }
}

/** Part de la piste déjà écoutée (0..1), pour la barre de progression. */
export function previewRatio(current: PreviewState): number {
  const total = current.durationMs > 0 ? current.durationMs : PREVIEW_LENGTH_MS;
  return Math.min(1, Math.max(0, current.positionMs / Math.min(total, PREVIEW_LENGTH_MS)));
}

/**
 * État d'aperçu pour une piste donnée. Les lignes inactives reçoivent toujours
 * le même objet : elles ne se re-rendent pas pendant qu'une autre joue.
 */
export function useSoundPreview(id: string): PreviewState {
  return useSyncExternalStore(
    subscribe,
    () => (state.id === id ? state : IDLE),
    () => IDLE,
  );
}
