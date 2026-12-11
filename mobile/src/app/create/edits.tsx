import { Stack, useLocalSearchParams } from 'expo-router';

import { VideoEditorScreen } from '@/features/social/create/video-editor/editor-screen';

/**
 * Éditeur vidéo (façon « Edits » d'Instagram). Le mode démonstration
 * (`/create/edits?demo=1`) joue un rush embarqué : il sert à juger l'écran sur
 * l'émulateur sans passer par la galerie du téléphone.
 */
export default function CreateEditsScreen() {
  const { demo } = useLocalSearchParams<{ demo?: string }>();
  return (
    <>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />
      <VideoEditorScreen demo={demo === '1'} />
    </>
  );
}
