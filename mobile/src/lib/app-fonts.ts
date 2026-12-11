import { useFonts } from 'expo-font';

import { TEXT_FONT_ASSETS } from '@/features/social/create/text-font-assets';

/**
 * Charge une fois pour toute l'application les polices de l'outil « Texte ».
 *
 * Elles sont chargées à la racine et non dans l'éditeur : le fil, la page de
 * détail et les vignettes dessinent aussi du texte incrusté, et une police
 * chargée seulement à l'édition laisserait les publications publiées dans la
 * police système.
 *
 * Tant que le chargement n'est pas terminé, React Native retombe sur la police
 * du système : aucun écran n'attend, aucun texte ne disparaît.
 */
export function useAppTextFonts(): boolean {
  const [loaded] = useFonts(TEXT_FONT_ASSETS);
  return loaded;
}
