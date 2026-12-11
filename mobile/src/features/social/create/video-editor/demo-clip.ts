import { Asset } from 'expo-asset';

/**
 * Rush de démonstration de l'éditeur vidéo.
 *
 * L'écran doit pouvoir être jugé sur l'émulateur sans passer par la galerie du
 * téléphone : un petit MP4 embarqué remplit la scène et la timeline, comme le
 * ferait une vidéo choisie. Il n'est utilisé que par le mode démo
 * (`/create/edits?demo=1`), jamais dans le flux de publication.
 */
const SAMPLE = require('../../../../../assets/video/sample-10s.mp4') as number;

/** URI locale du rush embarqué, ou `null` si l'asset n'a pas pu être chargé. */
export async function loadDemoClipUri(): Promise<string | null> {
  try {
    const asset = Asset.fromModule(SAMPLE);
    await asset.downloadAsync();
    return asset.localUri ?? asset.uri;
  } catch {
    return null;
  }
}
