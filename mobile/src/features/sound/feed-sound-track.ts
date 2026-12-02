import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * Lecteur de la piste musicale d'une page vidéo du fil.
 *
 * La vidéo garde son propre flux : le serveur ne ré-encode pas la bande-son à
 * la publication. Côté client, la vidéo est mise en sourdine et ce lecteur lit
 * la piste choisie par l'auteur, en suivant la vidéo : même pause, même
 * position (décalée de `soundStartMs`), même boucle.
 *
 * Le calcul de position (`trackPositionAt`, `needsSeek`) vit dans
 * `sound-track-position.ts`, pur et testé sous Node. La synchronisation est
 * unidirectionnelle : la vidéo fait autorité, la piste la suit. On ne règle
 * pas la vitesse de lecture (le rattrapage serait audible) : on replace la tête
 * seulement quand l'écart dépasse la tolérance.
 */
export class FeedSoundTrack {
  private readonly player: AudioPlayer;
  private readonly durationHintS: number;
  private seekInFlight = false;

  private constructor(player: AudioPlayer, durationHintS: number) {
    this.player = player;
    this.durationHintS = durationHintS;
  }

  /**
   * Crée le lecteur. Échoue sans jeter : un fichier illisible ou un module
   * natif absent rend `null`, et la page garde alors le son de sa vidéo.
   */
  static async create(uri: string, durationHintMs: number): Promise<FeedSoundTrack | null> {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const player = createAudioPlayer({ uri }, { updateInterval: 100 });
      return new FeedSoundTrack(player, Math.max(0, durationHintMs) / 1000);
    } catch {
      return null;
    }
  }

  /** Durée de la piste en secondes : la durée réelle dès que le lecteur la connaît. */
  get duration(): number {
    return this.player.duration > 0 ? this.player.duration : this.durationHintS;
  }

  get currentTime(): number {
    return this.player.currentTime;
  }

  play(): void {
    this.player.play();
  }

  pause(): void {
    this.player.pause();
  }

  /** Coupe ou rend le son de la piste, sans interrompre sa lecture. */
  setMuted(muted: boolean): void {
    this.player.muted = muted;
  }

  /** Remplace la position de la piste, sans empiler deux recherches en cours. */
  seekToPosition(positionS: number): void {
    if (this.seekInFlight) {
      return;
    }
    this.seekInFlight = true;
    void this.player
      .seekTo(positionS)
      .catch(() => undefined)
      .finally(() => {
        this.seekInFlight = false;
      });
  }

  release(): void {
    try {
      this.player.remove();
    } catch {
      // Lecteur déjà libéré côté natif : rien à faire.
    }
  }
}
