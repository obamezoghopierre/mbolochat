import { fr } from '@/i18n/fr';

/**
 * Catalogue des polices de l'outil « Texte », sur le modèle d'Instagram : une
 * poignée de styles très différents plutôt que trente variantes de la même
 * sans-serif.
 *
 * Chaque entrée porte :
 *
 * - `id` : **ce qui est stocké en base** (`publication_media.text_font`). Il est
 *   stable et ne doit jamais être renommé : une publication publiée garde son
 *   identifiant, et le client retombe sur la police par défaut s'il ne le
 *   connaît plus.
 * - `family` : la famille effectivement chargée par `expo-font` (voir
 *   `text-font-assets.ts`). `null` = police système, le rendu d'avant le
 *   catalogue.
 * - `weight` : la graisse à demander. Les familles à un seul fichier veulent
 *   `normal` — demander `bold` les ferait graisser synthétiquement, ce qui
 *   déforme les manuscrites.
 *
 * Les libellés viennent de `fr.social.editFonts`, jamais d'ici.
 */
export interface TextFont {
  id: string;
  label: string;
  family: string | null;
  weight: '400' | '700';
}

/** Identifiant de la police par défaut (aucune famille chargée). */
export const DEFAULT_TEXT_FONT_ID = 'default';

/** Catalogue complet, dans l'ordre d'affichage de la grille. */
export const TEXT_FONTS: readonly TextFont[] = [
  { id: DEFAULT_TEXT_FONT_ID, label: fr.social.editFonts.default, family: null, weight: '700' },
  { id: 'classic', label: fr.social.editFonts.classic, family: 'PoppinsRegular', weight: '400' },
  { id: 'classic-light', label: fr.social.editFonts.classicLight, family: 'PoppinsLight', weight: '400' },
  { id: 'modern', label: fr.social.editFonts.modern, family: 'Questrial', weight: '400' },
  { id: 'modern-bold', label: fr.social.editFonts.modernBold, family: 'PoppinsBold', weight: '400' },
  { id: 'signature', label: fr.social.editFonts.signature, family: 'GreatVibes', weight: '400' },
  { id: 'editor', label: fr.social.editFonts.editor, family: 'CourierPrime', weight: '400' },
  { id: 'poster', label: fr.social.editFonts.poster, family: 'Anton', weight: '400' },
  { id: 'bubble', label: fr.social.editFonts.bubble, family: 'VarelaRound', weight: '400' },
  { id: 'neon', label: fr.social.editFonts.neon, family: 'Audiowide', weight: '400' },
  { id: 'typewriter', label: fr.social.editFonts.typewriter, family: 'SpecialElite', weight: '400' },
  { id: 'serif', label: fr.social.editFonts.serif, family: 'CrimsonText', weight: '400' },
  { id: 'strong', label: fr.social.editFonts.strong, family: 'ArchivoBlack', weight: '400' },
  { id: 'meme', label: fr.social.editFonts.meme, family: 'Bangers', weight: '400' },
  { id: 'condensed', label: fr.social.editFonts.condensed, family: 'BebasNeue', weight: '400' },
  { id: 'script', label: fr.social.editFonts.script, family: 'Pacifico', weight: '400' },
  { id: 'marker', label: fr.social.editFonts.marker, family: 'PermanentMarker', weight: '400' },
  { id: 'pixel', label: fr.social.editFonts.pixel, family: 'PressStart2P', weight: '400' },
  { id: 'terminal', label: fr.social.editFonts.terminal, family: 'VT323', weight: '400' },
  { id: 'deco', label: fr.social.editFonts.deco, family: 'CinzelDecorative', weight: '400' },
  { id: 'retro', label: fr.social.editFonts.retro, family: 'Monoton', weight: '400' },
  { id: 'hand', label: fr.social.editFonts.hand, family: 'IndieFlower', weight: '400' },
  { id: 'display', label: fr.social.editFonts.display, family: 'AbrilFatface', weight: '400' },
];

const BY_ID = new Map(TEXT_FONTS.map((font) => [font.id, font]));

/**
 * Police d'un identifiant stocké. `null`, inconnu ou vide : la police par
 * défaut — une publication ancienne, ou un identifiant retiré du catalogue,
 * doit s'afficher normalement plutôt que de casser le rendu.
 */
export function textFontById(id: string | null | undefined): TextFont {
  const fallback = BY_ID.get(DEFAULT_TEXT_FONT_ID) as TextFont;
  if (!id) {
    return fallback;
  }
  return BY_ID.get(id) ?? fallback;
}

/** L'identifiant est-il un identifiant valide du catalogue ? */
export function isKnownTextFont(id: string | null | undefined): boolean {
  return typeof id === 'string' && BY_ID.has(id);
}

/**
 * L'identifiant est-il celui de la police par défaut ? Dans ce cas rien n'est
 * stocké : c'est le rendu d'origine, pas un choix.
 */
export function isDefaultTextFont(id: string | null | undefined): boolean {
  return !id || id === DEFAULT_TEXT_FONT_ID;
}
