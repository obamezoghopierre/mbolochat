/**
 * Polices de l'outil « Texte » : la table des fichiers réellement embarqués.
 *
 * Le catalogue (`text-fonts.ts`) ne connaît que des identifiants et des noms de
 * famille ; c'est ici que chaque fichier est requis, et seulement ici — un
 * module qui importe `require('...ttf')` n'est pas testable sous Node, alors que
 * le catalogue doit l'être.
 *
 * Ajouter une police = déposer le `.ttf` dans `assets/fonts/`, l'ajouter à cette
 * table et au catalogue. `expo-font` la charge au démarrage de l'application.
 */
export const TEXT_FONT_ASSETS = {
  PoppinsRegular: require('../../../../assets/fonts/Poppins-Regular.ttf'),
  PoppinsLight: require('../../../../assets/fonts/Poppins-Light.ttf'),
  PoppinsBold: require('../../../../assets/fonts/Poppins-Bold.ttf'),
  Questrial: require('../../../../assets/fonts/Questrial-Regular.ttf'),
  GreatVibes: require('../../../../assets/fonts/GreatVibes-Regular.ttf'),
  CourierPrime: require('../../../../assets/fonts/CourierPrime-Regular.ttf'),
  Anton: require('../../../../assets/fonts/Anton-Regular.ttf'),
  VarelaRound: require('../../../../assets/fonts/VarelaRound-Regular.ttf'),
  Audiowide: require('../../../../assets/fonts/Audiowide-Regular.ttf'),
  SpecialElite: require('../../../../assets/fonts/SpecialElite-Regular.ttf'),
  CrimsonText: require('../../../../assets/fonts/CrimsonText-Regular.ttf'),
  ArchivoBlack: require('../../../../assets/fonts/ArchivoBlack-Regular.ttf'),
  Bangers: require('../../../../assets/fonts/Bangers-Regular.ttf'),
  BebasNeue: require('../../../../assets/fonts/BebasNeue-Regular.ttf'),
  Pacifico: require('../../../../assets/fonts/Pacifico-Regular.ttf'),
  PermanentMarker: require('../../../../assets/fonts/PermanentMarker-Regular.ttf'),
  PressStart2P: require('../../../../assets/fonts/PressStart2P-Regular.ttf'),
  VT323: require('../../../../assets/fonts/VT323-Regular.ttf'),
  CinzelDecorative: require('../../../../assets/fonts/CinzelDecorative-Regular.ttf'),
  Monoton: require('../../../../assets/fonts/Monoton-Regular.ttf'),
  IndieFlower: require('../../../../assets/fonts/IndieFlower-Regular.ttf'),
  AbrilFatface: require('../../../../assets/fonts/AbrilFatface-Regular.ttf'),
} as const;
