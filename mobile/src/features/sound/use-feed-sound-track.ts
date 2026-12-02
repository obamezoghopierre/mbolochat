import { useEventListener } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';

import { resolveMediaUrl } from '@/lib/media-url';
import type { FeedPost } from '@/lib/types';

import { FeedSoundTrack } from './feed-sound-track';
import { needsSeek, trackPositionAt } from './sound-track-position';

/**
 * Lit la piste d'une publication à la place du son de sa vidéo.
 *
 * Retourne `null` sans piste ou tant qu'elle charge : l'appelant laisse alors
 * le son de la vidéo. Dès qu'une piste est prête, la vidéo doit être mise en
 * sourdine par l'appelant (`track !== null`).
 *
 * La boucle de synchronisation suit la position de la vidéo : à chaque
 * événement `timeUpdate`, la piste est replacée si elle s'en est écartée. La
 * piste est libérée au démontage et quand la piste de la publication change.
 */
export function useFeedSoundTrack(
  post: FeedPost,
  player: VideoPlayer,
  /** La page joue réellement : visible, au premier plan, ni en pause ni couverte. */
  playing: boolean,
  /** Son global du fil, coupé par l'utilisateur. */
  muted: boolean,
): FeedSoundTrack | null {
  // Le son original de la vidéo est déjà dans son flux : seule une piste
  // reprise doit être lue par-dessus une vidéo mise en sourdine.
  const uri = post.sound?.isOriginal ? null : resolveMediaUrl(post.sound?.audioUrl ?? null);
  const startMs = post.soundStartMs ?? 0;
  const durationHintMs = post.sound?.durationMs ?? 0;
  const [track, setTrack] = useState<FeedSoundTrack | null>(null);

  // Charge la piste et libère la précédente quand l'URL change ou au démontage.
  useEffect(() => {
    if (!uri) {
      return;
    }
    let cancelled = false;
    let created: FeedSoundTrack | null = null;
    void FeedSoundTrack.create(uri, durationHintMs).then((next) => {
      if (cancelled) {
        next?.release();
        return;
      }
      created = next;
      setTrack(next);
    });
    return () => {
      cancelled = true;
      created?.release();
      setTrack(null);
    };
  }, [uri, durationHintMs]);

  // La piste suit la vidéo : seules les pages qui jouent émettent du son.
  useEffect(() => {
    if (!track) {
      return;
    }
    if (playing) {
      track.play();
    } else {
      track.pause();
    }
    return () => track.pause();
  }, [track, playing]);

  // Le son global du fil coupe aussi la piste.
  useEffect(() => {
    if (track) {
      track.setMuted(muted);
    }
  }, [track, muted]);

  // La vidéo fait autorité : à chaque position, la piste se replace si elle
  // s'en est écartée (démarrage, seek, boucle).
  useEventListener(player, 'timeUpdate', () => {
    if (!track || !playing) {
      return;
    }
    // La vidéo a bouclé : sa tête est revenue au début alors que la piste est
    // encore en fin de course. L'écart dépasse alors la tolérance, et la piste
    // est replacée d'après la nouvelle position de la vidéo.
    const target = trackPositionAt(player.currentTime, startMs, track.duration);
    if (needsSeek(track.currentTime, target)) {
      track.seekToPosition(target);
    }
  });
  return track;
}
