import { fr } from '@/i18n/fr';

/**
 * Style du texte incrusté : texte nu, fond uni, fond translucide, contour,
 * ombre. C'est un **cycle**, pas un menu : le bouton « A » fait avancer d'un
 * cran et revient au début après le dernier.
 *
 * Règles pures (aucun React, aucune couleur de thème en dur) : testables sous
 * Node, et c'est le même ordre que celui annoncé par le bouton.
 */

/** Style de texte. `null` = texte nu, le rendu d'origine. */
export type TextStyleKey = 'background' | 'background-soft' | 'outline' | 'shadow';

/**
 * Ordre du cycle, celui du bouton « A » : nu → fond opaque → fond translucide →
 * contour → ombre → retour à nu.
 */
export const TEXT_STYLE_CYCLE: readonly TextStyleKey[] = [
  'background',
  'background-soft',
  'outline',
  'shadow',
];

/**
 * Alignements du texte incrusté, dans l'ordre du cycle du bouton dédié :
 * gauche → centre → droite → gauche.
 */
const TEXT_ALIGN_CYCLE = ['left', 'center', 'right'] as const;

export type TextAlignKey = (typeof TEXT_ALIGN_CYCLE)[number];

/** Alignement effectif d'un texte : toute valeur inconnue vaut `center`. */
export function effectiveTextAlign(
  current: string | null | undefined,
): TextAlignKey {
  return current === 'left' || current === 'right' ? current : 'center';
}

/**
 * Alignement suivant dans le cycle. `center` vaut `null` : c'est le rendu
 * d'origine, que l'API et le modèle `EditedMedia` traitent comme l'absence
 * de choix — le cycle ne stocke jamais `'center'` explicitement.
 */
export function nextTextAlign(current: string | null | undefined): string | null {
  const index = TEXT_ALIGN_CYCLE.indexOf(effectiveTextAlign(current));
  const next = TEXT_ALIGN_CYCLE[(index + 1) % TEXT_ALIGN_CYCLE.length];
  return next === 'center' ? null : next;
}


/** Le style reçu est-il un style connu ? */
export function isKnownTextStyle(value: string | null | undefined): value is TextStyleKey {
  return typeof value === 'string' && (TEXT_STYLE_CYCLE as readonly string[]).includes(value);
}

/** Libellé français d'un style, pour le bouton « A » et les lecteurs d'écran. */
export function textStyleLabel(style: string | null | undefined): string {
  switch (style) {
    case 'background':
      return fr.social.editStyleBackground;
    case 'background-soft':
      return fr.social.editStyleBackgroundSoft;
    case 'outline':
      return fr.social.editStyleOutline;
    case 'shadow':
      return fr.social.editStyleShadow;
    default:
      return fr.social.editStyleNone;
  }
}

/**
 * Style suivant dans le cycle. `null` (texte nu) mène au premier style, et le
 * dernier ramène à `null` : c'est ce qui fait « appuyer une cinquième fois
 * revient au style par défaut ».
 */
export function nextTextStyle(current: string | null | undefined): TextStyleKey | null {
  if (!isKnownTextStyle(current)) {
    return TEXT_STYLE_CYCLE[0] ?? null;
  }
  const index = TEXT_STYLE_CYCLE.indexOf(current);
  // Après le dernier style, on revient au texte nu : c'est ce cran de plus qui
  // fait « cinq appuis ramènent au style par défaut ».
  if (index === TEXT_STYLE_CYCLE.length - 1) {
    return null;
  }
  return TEXT_STYLE_CYCLE[index + 1] ?? null;
}

/** Le style comporte-t-il un fond ? */
export function hasTextBackground(style: string | null | undefined): boolean {
  return style === 'background' || style === 'background-soft';
}

/**
 * Couleur d'un fond translucide : la couleur du texte, avec l'opacité passée.
 * On laisse deviner l'image derrière, sans rendre le texte illisible.
 */
export function softBackgroundColor(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const opacity = Math.min(1, Math.max(0, alpha));
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/**
 * Couleur de texte qui se détache d'un fond : sombre sur fond clair, blanche
 * sur fond sombre. C'est ce qui fait qu'un fond rouge porte du blanc et un fond
 * jaune du noir, sans que l'auteur ait à y penser.
 */
export function contrastingTextColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  // Luminance relative (sRGB), seuil au milieu : au-delà, le fond est clair.
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.55 ? '#101010' : '#ffffff';
}

/** Composantes 0–255 d'une couleur `#rrggbb` ; noir si la valeur est douteuse. */
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [0, 0, 0];
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

