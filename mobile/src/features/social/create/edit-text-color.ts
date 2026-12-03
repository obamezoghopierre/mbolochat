import { fr } from '@/i18n/fr';

/**
 * Couleur du texte incrusté sur un média : conversions et couleurs prêtes à
 * l'emploi, sans React ni React Native — donc testables sous Node.
 *
 * La couleur est stockée en **hexadécimal `#rrggbb`** (ce que la base vérifie :
 * `^#[0-9a-f]{6}$`), mais l'éditeur la manipule en **HSL** : c'est le seul
 * espace où « plus vif » et « plus clair » se règlent indépendamment, comme les
 * trois curseurs d'Instagram.
 */

/** Couleur d'un média en HSL : teinte 0–360, saturation et luminosité 0–100. */
export interface TextHsl {
  h: number;
  s: number;
  l: number;
}

/** Couleur par défaut du texte : blanc, le rendu d'avant le sélecteur. */
export const DEFAULT_TEXT_COLOR = '#ffffff';

/** Couleur prête à l'emploi du sélecteur (hors pipette). */
export interface TextColorPreset {
  id: string;
  label: string;
  hex: string;
}

/**
 * Les neuf couleurs de la rangée, dans l'ordre d'Instagram : du neutre vers le
 * chromatique. Les libellés viennent de `fr.social.editColor*`.
 */
export const TEXT_COLOR_PRESETS: readonly TextColorPreset[] = [
  { id: 'white', label: fr.social.editColorWhite, hex: '#ffffff' },
  { id: 'black', label: fr.social.editColorBlack, hex: '#000000' },
  { id: 'sky', label: fr.social.editColorSky, hex: '#4fc3f7' },
  { id: 'green', label: fr.social.editColorGreen, hex: '#3fe0a0' },
  { id: 'yellow', label: fr.social.editColorYellow, hex: '#ffd54f' },
  { id: 'orange', label: fr.social.editColorOrange, hex: '#ff8a3d' },
  { id: 'red', label: fr.social.editColorRed, hex: '#ff3b5c' },
  { id: 'pink', label: fr.social.editColorPink, hex: '#ff7ab8' },
  { id: 'purple', label: fr.social.editColorPurple, hex: '#a855f7' },
];

const HEX_PATTERN = /^#[0-9a-f]{6}$/;

/**
 * Normalise une couleur reçue (client ou base) : minuscules, `#rrggbb`.
 * `null` si la forme n'est pas celle d'une couleur — une couleur invalide doit
 * laisser le texte blanc, pas casser son rendu.
 */
export function normalizeTextColor(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const hex = value.trim().toLowerCase();
  return HEX_PATTERN.test(hex) ? hex : null;
}

/** La couleur est-elle celle du texte par défaut (blanc) ? */
export function isDefaultTextColor(value: string | null | undefined): boolean {
  const hex = normalizeTextColor(value);
  return hex === null || hex === DEFAULT_TEXT_COLOR;
}

/**
 * HSL → hexadécimal. Entrées bornées : une teinte hors [0, 360) revient dans le
 * cercle, saturation et luminosité sont ramenées dans [0, 100].
 */
export function hslToHex({ h, s, l }: TextHsl): string {
  const hue = ((h % 360) + 360) % 360;
  const saturation = clamp01(s / 100);
  const lightness = clamp01(l / 100);

  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const second = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const match = lightness - chroma / 2;

  let rgb: [number, number, number];
  if (hue < 60) {
    rgb = [chroma, second, 0];
  } else if (hue < 120) {
    rgb = [second, chroma, 0];
  } else if (hue < 180) {
    rgb = [0, chroma, second];
  } else if (hue < 240) {
    rgb = [0, second, chroma];
  } else if (hue < 300) {
    rgb = [second, 0, chroma];
  } else {
    rgb = [chroma, 0, second];
  }

  return `#${rgb
    .map((channel) => {
      const value = Math.round((channel + match) * 255);
      return Math.min(255, Math.max(0, value)).toString(16).padStart(2, '0');
    })
    .join('')}`;
}

/**
 * Hexadécimal → HSL. `null` si la chaîne n'est pas une couleur : l'appelant
 * garde alors sa teinte courante plutôt que d'en inventer une.
 */
export function hexToHsl(value: string | null | undefined): TextHsl | null {
  const hex = normalizeTextColor(value);
  if (hex === null) {
    return null;
  }
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;

  if (delta === 0) {
    // Gris : la teinte n'a pas de sens, on renvoie 0 plutôt que NaN.
    return { h: 0, s: 0, l: Math.round(lightness * 100) };
  }

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) {
    hue = 60 * (((g - b) / delta) % 6);
  } else if (max === g) {
    hue = 60 * ((b - r) / delta + 2);
  } else {
    hue = 60 * ((r - g) / delta + 4);
  }
  return {
    h: Math.round(((hue % 360) + 360) % 360),
    s: Math.round(clamp01(saturation) * 100),
    l: Math.round(lightness * 100),
  };
}

/**
 * Couleur à afficher pour un texte : celle enregistrée, sinon le blanc par
 * défaut. Passer par ici évite qu'une valeur douteuse arrive au rendu.
 */
export function textColorHex(value: string | null | undefined): string {
  return normalizeTextColor(value) ?? DEFAULT_TEXT_COLOR;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}
