/**
 * Tokens de design MboloChat.
 *
 * Un seul endroit pour les couleurs, l'échelle typographique, les rayons et les
 * durées d'animation. Les écrans ne doivent plus écrire de valeur en dur.
 */

import "@/global.css";

import { Platform, type TextStyle } from "react-native";

const ACCENT = "#3C87F7";

export const Colors = {
  light: {
    text: "#0B0F14",
    textSecondary: "#5B6672",
    background: "#F5F7FA",
    backgroundElement: "#FFFFFF",
    backgroundElevated: "#FFFFFF",
    backgroundSelected: "#E9EEF5",
    border: "#DFE5EC",
    accent: "#2F6FDB",
    /**
     * Accent de **surface** : fond des boutons et pastilles qui portent du texte
     * (blanc sur cette teinte = 4,75:1). Distinct de `accent`, réservé au texte,
     * aux icônes et aux indicateurs, qui doit rester plus lumineux sur le fond.
     */
    accentSolid: "#2F6FDB",
    /**
     * Accent de **texte et d'icône** : assombri pour rester lisible sur les
     * surfaces teintées (`accentSoft` 5,87:1, `backgroundSelected` 5,93:1,
     * `background` 6,44:1). `accent` seul tombait à 4,03–4,43:1 sur ces fonds.
     */
    accentStrong: "#1A54BC",
    accentSoft: "#E3EDFF",
    onAccent: "#FFFFFF",
    /**
     * Rouge d'action destructive : assombri pour rester lisible sur les surfaces
     * teintées (`backgroundSelected` 4,94:1, `backgroundElement` 5,76:1).
     * Toujours utilisé en texte, jamais en fond.
     */
    danger: "#C22A1F",
    error: "#C22A1F",
    buttonGlass: "rgba(255,255,255,0.38)",
    buttonGlassBorder: "rgba(11,15,20,0.14)",
    buttonGlassHighlight: "rgba(255,255,255,0.90)",
    /** Balayage lumineux des squelettes de chargement (sur `backgroundSelected`). */
    skeletonShimmer: "rgba(255,255,255,0.6)",
  },
  dark: {
    text: "#F2F5F8",
    textSecondary: "#8A97A8",
    /**
     * Noir pur, comme le fil (`FeedSurface.background`) : une seule teinte pour
     * tout l'arrière-plan, sinon la barre d'onglets, le profil et le fil se
     * distinguaient par des gris légèrement différents.
     */
    background: "#000000",
    backgroundElement: "#121820",
    backgroundElevated: "#1A222D",
    backgroundSelected: "#1F2936",
    border: "#1E2833",
    accent: ACCENT,
    /**
     * Accent de surface assombri : blanc dessus = 5,43:1 (l'accent clair #3C87F7
     * ne donne que 3,50:1, sous le seuil AA). Reste à 3,54:1 sur `background`,
     * donc le bouton se distingue toujours du fond.
     */
    accentSolid: "#2563D9",
    /**
     * Accent de texte et d'icône éclairci : `accentSoft` 6,47:1,
     * `backgroundSelected` 6,10:1, `background` 7,98:1. Même valeur que
     * `AuthSurface.accent`, pour que les écrans d'auth et le reste de l'app
     * soient d'accord.
     */
    accentStrong: "#6FA8FF",
    accentSoft: "#13243D",
    onAccent: "#FFFFFF",
    danger: "#FF5A5F",
    error: "#FF5A5F",
    buttonGlass: "rgba(255,255,255,0.10)",
    buttonGlassBorder: "rgba(255,255,255,0.20)",
    buttonGlassHighlight: "rgba(255,255,255,0.26)",
    /** Balayage lumineux des squelettes de chargement (sur `backgroundSelected`). */
    skeletonShimmer: "rgba(255,255,255,0.08)",
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Palette élargie : mêmes clés pour les deux thèmes, valeurs libres. */
export type ThemePalette = { readonly [K in ThemeColor]: string };

export type ThemeScheme = keyof typeof Colors;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: "system-ui",
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: "ui-serif",
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: "ui-rounded",
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
  web: {
    sans: "var(--font-display)",
    serif: "var(--font-serif)",
    rounded: "var(--font-rounded)",
    mono: "var(--font-mono)",
  },
});

/** Grille de 4 px. */
export const Spacing = {
  /** Optical padding of micro-badges (LIVE, duration): 1 px vertical. */
  micro: 1,
  half: 2,
  one: 4,
  two: 8,
  threeHalf: 12,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
  /** Taille des points de pagination d'un post texte multi-cartes. */
  pageDot: 6,
  /** Toucher des boutons «‹›» du lecteur de posts texte multi-cartes. */
  pageNav: 44,
  /** Hauteur de la piste du sélecteur d'extrait d'un son (zone de glissement). */
  soundTrimTrack: 48,
  /** Largeur de la poignée de départ de l'extrait d'un son. */
  soundTrimHandle: 4,
  /** Débord de la poignée au-dessus et au-dessous de la piste du sélecteur. */
  soundTrimHandleOverhang: 4,
} as const;

/** Marges latérales d'écran. */
export const Gutter = Spacing.three;

/**
 * Échelle unique de rayons : des coins nets et sobres.
 * `button` est le plus sobre (CTA) ; `full` est réservé aux cercles (avatars,
 * pastilles, boutons d'appel).
 */
export const Radii = {
  xs: 4,
  sm: 8,
  button: 8,
  md: 12,
  lg: 16,
  sheet: 16,
  full: 999,
  /** Rayon minuscule des points de pagination d'un post texte multi-cartes. */
  dot: 3,
} as const;

/** Échelle typographique unique. */
export const Type = {
  /** Titre d'écran majeur (« MboloChat ») : réservé aux écrans d'accueil. */
  display: { fontSize: 48, lineHeight: 52, fontWeight: "600" },
  /** Sous-titre d'écran d'accueil. */
  displaySmall: { fontSize: 32, lineHeight: 44, fontWeight: "600" },
  screenTitle: { fontSize: 22, lineHeight: 28, fontWeight: "600" },
  sectionTitle: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  /** Texte courant par défaut (`ThemedText` sans `type`). */
  text: { fontSize: 16, lineHeight: 24, fontWeight: "500" },
  message: { fontSize: 16, lineHeight: 21 },
  /** Corps secondaire, un cran sous le texte courant. */
  small: { fontSize: 14, lineHeight: 20, fontWeight: "500" },
  /** Même corps que `small`, en gras : libellés d'action. */
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 21 },
  caption: { fontSize: 13, lineHeight: 18 },
  sender: { fontSize: 12, lineHeight: 16 },
  micro: { fontSize: 11, lineHeight: 15 },
  meta: { fontSize: 10, lineHeight: 12 },
  /** Lien textuel : interligne large, pour rester cliquable au pouce. */
  link: { fontSize: 14, lineHeight: 30 },
  /** En-tête des boutons «‹›» du lecteur de posts texte multi-cartes. */
  pageNavLabel: { fontSize: 32, lineHeight: 36, fontWeight: "600" },
} satisfies Record<string, TextStyle>;

/** Graisses de texte : semi-gras pour les libellés d'action et les titres courts. */
export const FontWeight = {
  /** Texte courant (corps de commentaire, paragraphes de document). */
  regular: "400",
  /** Libellé secondaire, un cran au-dessus du texte courant. */
  medium: "500",
  semibold: "600",
  /** Chiffres de pastille et compteurs courts. */
  bold: "700",
} as const;

/** Opacité d'un contrôle pendant l'appui (retour tactile, jamais un état permanent). */
export const PressOpacity = 0.7;

/**
 * Opacité d'un contrôle indisponible. Plancher choisi pour que le libellé reste
 * à 3:1 minimum sur son fond (0,6 tombait à 2,72:1 sur `accentSolid`).
 */
export const DisabledOpacity = 0.75;

/** Durées courtes : jamais d'animation linéaire. */
export const Motion = {
  fast: 150,
  base: 200,
  screen: 300,
  spring: { damping: 22, stiffness: 220, mass: 0.9 },
  /**
   * Ressort de pagination (glissement d'onglets) : plus raide que `spring`,
   * il s'arrête net sur la page sans rebond mou. Un ressort trop souple donne
   * l'impression que le pager « a du mal » à suivre le doigt.
   */
  pageSpring: { damping: 30, stiffness: 320, mass: 0.85 },
  /** Seuil de glissement qui ferme une feuille. */
  sheetDismissDistance: 120,
} as const;

/** Voile sombre derrière les feuilles et modales. */
export const Scrim = "rgba(0, 0, 0, 0.45)";

/** Voile plus dense des modales posées sur un média (recadrage, aperçu). */
export const ScrimStrong = "rgba(0, 0, 0, 0.55)";

/** Fond blanc fixe des QR codes : indispensable à la lecture par une caméra. */
export const QrSurface = "#FFFFFF";

/** Bouton : réduction d'échelle à l'appui. */
export const PressScale = 0.97;

/**
 * Surface « verre » (Liquid Glass iOS 26 / Material 3 Expressive Android).
 *
 * `tint` est la teinte de flou système ; `fallback` est la couleur opaque
 * utilisée quand le flou n'est pas disponible (Android sans cible de flou,
 * appareil ancien). Un voile translucide sans flou superposerait le contenu du
 * dessous au texte : on ne le fait jamais.
 */
export const GlassColors = {
  light: {
    tint: "light",
    fallback: Colors.light.background,
    border: "rgba(11,15,20,0.08)",
  },
  dark: {
    tint: "dark",
    fallback: Colors.dark.background,
    border: "rgba(255,255,255,0.14)",
  },
} as const;

/** Intensité de flou Android, sur l'échelle `expo-blur` (1 à 100). */
export const BlurIntensity = 72;

/**
 * Feed plein écran : couleurs indépendantes du thème clair/sombre.
 *
 * Le média occupe tout l'écran ; le texte est toujours blanc, la lisibilité
 * venant du dégradé et des ombres, jamais d'un fond opaque qui masquerait la
 * vidéo. Les rouges d'interaction sont distincts du rouge d'erreur.
 */
export const FeedSurface = {
  background: "#000000",
  /** Liseré des éléments d'identité posés sur le média (avatar de l'auteur). */
  accent: ACCENT,
  onMedia: "#FFFFFF",
  onMediaSoft: "rgba(255,255,255,0.86)",
  onMediaFaint: "rgba(255,255,255,0.62)",
  scrimTop: "rgba(0,0,0,0.38)",
  /**
   * Noir des dégradés de lisibilité (dégradé haut du fil) : la couleur de
   * base du `stopColor`, l'opacité étant réglée par le dégradé lui-même.
   */
  scrimBase: "#000000",
  /** Pastilles posées sur les vignettes (LIVE, lecture, durée) du sélecteur. */
  thumbBadge: "rgba(0,0,0,0.55)",
  /** Pastille de durée, un cran plus dense (texte micro par-dessus). */
  thumbBadgeStrong: "rgba(0,0,0,0.6)",
  /** Cellule vidéo dont la vignette n'est pas encore générée. */
  thumbPending: "#1A1A20",
  /** Piste du sélecteur d'extrait d'un son : le morceau entier, en retrait. */
  soundTrimTrack: "rgba(255,255,255,0.22)",
  /** Partie du morceau déjà derrière le point de départ de l'extrait. */
  soundTrimPlayed: "rgba(255,255,255,0.62)",
  /** Poignée du point de départ de l'extrait d'un son. */
  soundTrimHandle: "#FFFFFF",
  /** Disque de la page d'une piste : cercle sombre derrière la pochette, comme un vinyle. */
  soundDisc: "rgba(0,0,0,0.55)",
  glass: "rgba(255,255,255,0.16)",
  glassStrong: "rgba(255,255,255,0.26)",
  glassPressed: "rgba(255,255,255,0.32)",
  /** Fond de l'éditeur : noir franc, pour que le média soit seul en lumière. */
  editorBackground: "#000000",
  /** Barre d'onglets basse de l'éditeur (Éditer / Filtrer). */
  editorTabBar: "rgba(18,18,20,0.96)",
  /** Onglet actif de l'éditeur : le texte passe en clair, les autres en retrait. */
  editorTabActive: "#FFFFFF",
  /** Onglet inactif : assez lisible pour être choisi, assez discret pour ne pas dominer. */
  editorTabIdle: "rgba(255,255,255,0.66)",
  /**
   * Masque des bandes autour de la zone de recadrage : c'est ce qui montre
   * ce qui sera coupé. Assez dense pour être lu, assez transparent pour
   * laisser deviner le média hors cadre.
   */
  editorCropShade: "rgba(0,0,0,0.62)",
  /** Grille de tiers de la zone de recadrage. */
  editorCropGrid: "rgba(255,255,255,0.34)",
  /** Poignées d'angle de la zone de recadrage. */
  editorCropHandle: "#FFFFFF",
  /** Ombre portée sous la bandelette de vignettes, pour la détacher du média. */
  editorStripShadow: "rgba(0,0,0,0.5)",
  /** Éditeur vidéo : piste au repos. */
  videoEditorTrack: "rgba(255,255,255,0.10)",
  /** Règle du temps : graduations et libellés. */
  videoEditorTick: "rgba(255,255,255,0.34)",
  videoEditorTickLabel: "rgba(255,255,255,0.62)",
  /** Tête de lecture : trait et poignée, blanc franc comme Instagram. */
  videoEditorPlayhead: "#FFFFFF",
  /** Bouton d'ajout d'un extrait, à droite des rushes. */
  videoEditorAdd: "rgba(255,255,255,0.22)",
  /** Outil du dock : fond de la pastille et libellé. */
  videoEditorTool: "rgba(28,28,32,0.96)",
  videoEditorToolLabel: "rgba(255,255,255,0.86)",
  /** Pastille « NOUVEAU » d'un outil (bleu de la marque). */
  videoEditorNew: ACCENT,
  /** Réaction et abonnement : jaune clair, cohérent sur le média sombre. */
  /** Cœur rempli : le jaune de la marque, partout dans le fil. */
  like: "#FFFC00",
  follow: "#FFFC00",
  /** Texte noir sur les boutons jaunes du feed. */
  onFollow: "#000000",
  /** Fond des notifications temporaires posées sur le feed. */
  noticeInfo: "rgba(20,22,26,0.92)",
  noticeError: "rgba(180,28,40,0.94)",
  /** Blocs du squelette de chargement du fil (surface sombre, thème indépendant). */
  skeleton: "#232B36",
  /**
   * Place d'un média pas encore décodé (photo ou poster vidéo).
   * Surtout pas le fond du fil : un bloc noir plein écran se lit comme un bug
   * pendant la transition squelette → publication.
   */
  mediaLoading: "#161D26",
  /** Balayage lumineux du squelette du fil et des Reels. */
  skeletonShimmer: "rgba(255,255,255,0.16)",
  /** Égaliseur de la ligne « son » : même vert que la validation d'appel. */
  eqGreen: "#0BC167",
  /** Piste du tirer-pour-actualiser sur le média sombre. */
  refreshTrack: "rgba(0,0,0,0.6)",
  /** Badge de compte vérifié, lisible sur le média sombre. */
  verified: "#5AA9FF",
  /** Enregistrement actif : même jaune que le cœur et « Suivre ». */
  save: "#FFFC00",
  /** Republication active : même jaune que le cœur, le suivi et l'enregistrement. */
  reposted: "#FFFC00",
  /** Dégradé bas du média : transparent → noir, pour la lisibilité du texte. */
  gradientBottom: [
    "transparent",
    "rgba(0,0,0,0.55)",
    "rgba(0,0,0,0.82)",
  ] as const,
  /** Dégradé haut du média, sous les onglets. */
  gradientTop: ["rgba(0,0,0,0.55)", "transparent"] as const,
} as const;

/** Mesures du feed plein écran : rail d'actions, avatar, pastille. */
export const FeedMetrics = {
  /** Zone tactile minimale recommandée pour les contrôles du feed. */
  touchTarget: 44,
  /** Avatar de l'auteur dans le bloc infos Reels. */
  authorAvatar: 32,
  /** Carte de suggestion dans le fil libre. */
  suggestedCardWidth: 190,
  /** Visage d'un ami en commun dans la carte de suggestion (3 max, qui se chevauchent). */
  mutualAvatar: 26,
  /** Icônes du rail d'action : taille généreuse (assez grandes pour être tactiles). */
  actionIcon: 30,
  actionGap: Spacing.threeHalf,
  /** Largeur réservée à droite pour ne pas passer sous le rail. */
  railWidth: 64,
  /** Photo de profil de l'auteur, en carré arrondi. */
  avatar: 42,
  gradientHeight: 280,
  topGradientHeight: 150,
  /** Hauteur de la barre de progression de la vidéo, au repos. */
  progressHeight: 2,
  /** Zone tactile de la barre de progression (plus haute que le trait visible). */
  progressTrackHeight: 24,
  /** Cœur du double-tap. */
  heart: 110,
  /** Pastille du compteur carrousel / son. */
  pill: 26,
} as const;

/** Mesures de la barre de filtres (`components/filter-tabs.tsx`). */
export const FilterTabMetrics = {
  /**
   * Hauteur minimale d'une puce : convention tactile du projet. Le libellé
   * (`Type.small`, interligne 20) donne 32 px sans elle, sous la cible de 44.
   */
  minHeight: FeedMetrics.touchTarget,
  /** Côté de la pastille de comptage. */
  badgeSize: 20,
  badgePaddingX: Spacing.one + Spacing.half,
  /** Diamètre du point d'alerte des non-lus. */
  dotSize: Spacing.two,
  /** Décalage du point, pour l'aligner optiquement sur le libellé. */
  dotOffset: Spacing.half,
} as const;

/**
 * Mesures de la page d'une piste, calquées sur la page « son » de TikTok :
 * pochette carrée à gauche, titre et auteur alignés à sa droite, puis grille
 * pleine largeur des vidéos qui l'utilisent.
 */
export const SoundPageMetrics = {
  /** Côté de la pochette, en tête de la page (TikTok : 80 px). */
  coverSize: 80,
  /** Colonnes de la grille des vidéos : les vignettes se touchent, sans texte. */
  gridColumns: 3,
  /**
   * Gouttière entre deux vignettes de la grille. Même valeur que la mosaïque
   * Découvrir (`DiscoverMetrics.tileGutter`) : les deux grilles se lisent pareil.
   */
  tileGutter: 2,
  /** Ratio d'une vignette de la grille (hauteur / largeur), proche de 3:4. */
  tileAspect: 4 / 3,
  /** Rapport de la largeur du disque qui tourne avec celle de la pochette. */
  spinningDiscRatio: 0.56,
  /** Durée d'un tour complet du disque, en millisecondes. */
  spinDurationMs: 6000,
  /** Coefficient d'agrandissement de la pochette à la lecture. */
  playingScale: 1.04,
  /** Écart entre la pochette et le bloc de texte à sa droite. */
  coverGap: 12,
  /** Hauteur minimale des onglets de tri (cible tactile). */
  sortTabHeight: 44,
  /** Largeur minimale d'un onglet de tri, pour rester tactile. */
  sortTabMinWidth: 80,
  /** Côté des icônes des boutons d'action de la page d'une piste. */
  actionIconSize: 18,
  /** Pochette d'une rangée de la bibliothèque. */
  rowCoverSize: 48,
  /** Écart entre la pochette et le texte d'une rangée de la bibliothèque. */
  rowCoverGap: 12,
  /** Icône « lecture » du compteur de vidéos d'une rangée. */
  rowPlayIconSize: 12,
  /** Zone tactile minimale du bouton d'écoute d'une rangée (couvre la pochette). */
  rowPreviewTarget: 44,
  /** Côté du cœur de favori d'une rangée. */
  rowHeartSize: 20,
  /** Largeur d'une barre de l'indicateur de lecture d'une rangée. */
  rowBarWidth: 2,
  /** Hauteur maximale d'une barre de l'indicateur de lecture d'une rangée. */
  rowBarMaxHeight: 12,
  /** Durée d'un aller-retour d'une barre de l'indicateur de lecture. */
  rowBarDurationMs: 520,
} as const;

/**
 * Mesures de l'éditeur de publication, calqué sur l'étape « Éditer » des
 * carrousels Instagram : le média occupe l'écran, les outils tiennent dans
 * une barre basse atteignable au pouce, et les vignettes du carrousel
 * s'égrènent sous le média.
 */
export const EditorMetrics = {
  /** Hauteur de la barre de navigation haute de l'éditeur. */
  topBarHeight: 48,
  /** Côté d'une vignette du carrousel, sous le média. */
  stripThumbSize: 64,
  /** Écart entre deux vignettes du carrousel. */
  stripGap: 6,
  /** Marge verticale de la bandelette de vignettes. */
  stripPadding: 8,
  /**
   * Part de la hauteur libre réservée au média. Le reste accueille la
   * bandelette et la barre d'onglets ; 0.84 laisse toujours voir le média
   * entier sans qu'il touche les contrôles.
   */
  mediaAreaRatio: 0.84,
  /** Hauteur de la barre d'onglets basse (Éditer / Filtrer). */
  tabBarHeight: 52,
  /** Hauteur d'un onglet, pour rester une cible tactile. */
  tabHeight: 48,
  /** Largeur minimale d'un onglet (deux onglets partagent la largeur). */
  tabMinWidth: 96,
  /** Côté des icônes de la barre d'outils supérieure. */
  iconSize: 22,
  /** Zone tactile minimale d'un bouton de l'éditeur. */
  touchTarget: 44,
  /** Épaisseur du trait de la grille des tiers et des poignées de recadrage. */
  cropBorderWidth: 2,
  /** Longueur d'un segment de poignée d'angle. */
  cropHandleLength: 18,
  /** Marge intérieure de la zone de recadrage par rapport au média. */
  cropInset: 0,
  /** Ratio minimal et maximal proposés par le choix de format, comme Instagram. */
  minAspect: 4 / 5,
  maxAspect: 1.91,
  /** Zoom maximal du cadrage : au-delà, le média devient illisible. */
  maxZoom: 4,
  /** Durée de l'animation de retour au cadrage par défaut. */
  resetDurationMs: 220,
  /**
   * Sortie de l'éditeur : distance verticale à parcourir pour annuler, et
   * vitesse au-delà de laquelle un geste court suffit. Aligné sur le geste
   * « descendre pour fermer » d'iOS.
   */
  dismissDistance: 120,
  dismissVelocity: 800,
  /** Opacité de l'aperçu d'un média non sélectionné dans la bandelette. */
  stripThumbIdleOpacity: 0.55,
  /** Taille de l'indicateur « X / N » posé sur le média. */
  counterBadgeMinWidth: 44,
  counterBadgeHeight: 24,
  /** Curseur de réglage : piste fine, poignée ronde, cible tactile généreuse. */
  sliderTrackHeight: 3,
  sliderKnob: 18,
  sliderTouchHeight: 40,
  /** Sélecteur de filtres : pastille carrée, anneau de sélection, libellé. */
  filterChipWidth: 58,
  filterSwatch: 46,
  filterLabelSize: 11,
} as const;

/**
 * Mesures de l'éditeur vidéo (façon « Edits » d'Instagram) : barre haute
 * compacte, scène au ratio du rush, transport, timeline (règle, rushes,
 * pistes) et dock d'outils. Les valeurs sont celles du plan
 * `docs/PLAN-EDITEUR-VIDEO.md`.
 */
export const VideoEditorMetrics = {
  /** Barre haute : pastille de titre, boutons ronds, bouton bleu « Suivant ». */
  topBarHeight: 48,
  topButton: 38,
  topIcon: 20,
  titlePillHeight: 40,
  titlePillMaxWidth: 200,
  titleIcon: 18,
  nextButton: 40,
  /** Scène : marge latérale, coins arrondis. Les bornes de ratio vivent dans
   * `features/social/create/video-editor/montage.ts` (module pur, testé). */
  stageGutter: 24,
  stageRadius: 20,
  /** Transport : lecture, effet, timecode, annuler/rétablir. */
  transportHeight: 52,
  transportButton: 44,
  transportIcon: 20,
  effectRing: 2,
  timecodeMinWidth: 104,
  /** Timeline : en-tête, règle, rushes, pistes. */
  summaryHeight: 18,
  rulerHeight: 20,
  rulerLabelSize: 10,
  /** Écart minimal entre deux libellés de la règle. */
  rulerLabelGap: 64,
  clipHeight: 46,
  trimHandleWidth: 6,
  addButton: 34,
  trackHeight: 30,
  trackGap: 5,
  trackIcon: 15,
  trackLabelSize: 11,
  timelinePaddingH: 12,
  playheadWidth: 2,
  playheadHandleWidth: 10,
  playheadHandleHeight: 18,
  /** Dock d'outils : pastille carrée, libellé dessous, badge « NOUVEAU ». */
  toolSize: 62,
  toolRadius: 16,
  toolIcon: 22,
  toolLabelSize: 11,
  toolGap: 8,
  toolBadgeHeight: 16,
} as const;

/** Mesures des rails de l'écran Découvrir. */
export const DiscoverMetrics = {
  accountCardWidth: 188,
  accountAvatar: 48,
  searchHeight: 44,
  /** Tuile-sujet de la section Tendances (badge + libellé + volume). */
  topicTileWidth: 76,
  topicBadgeSize: 56,
  /** Gouttière entre deux vignettes de la mosaïque Découvrir (bord à bord). */
  tileGutter: 2,
  /** Épaisseur de l'indicateur de l'onglet actif des filtres de recherche. */
  filterIndicator: 2,
  /** Fenêtre de rendu de la mosaïque : rangées montées d'emblée, écrans autour, lot de rendu. */
  initialRows: 6,
  windowSize: 7,
  renderBatch: 4,
  /** « Charger plus » quand il reste moins de N écrans de contenu. */
  endReachScreens: 1.5,
} as const;

/**
 * Échelle du lecteur de documents (`app/document-viewer.tsx`).
 *
 * Contenu dense : les interlignes y sont plus serrés que dans `Type` (un
 * fichier se lit en continu, pas en cartes). Cette famille existe pour que le
 * lecteur n'écrive aucune taille en dur, pas pour créer un deuxième système.
 */
export const DocText = {
  /** « A− / A+ » de la barre du haut. */
  sizeLabel: { fontSize: 14, lineHeight: 18, fontWeight: FontWeight.semibold },
  /** Nom du fichier. */
  fileName: { fontSize: 15, lineHeight: 19, fontWeight: FontWeight.semibold },
  /** Poids et type sous le nom. */
  fileMeta: { fontSize: 11, lineHeight: 14 },
  /** Pourcentage de téléchargement, chiffres tabulaires. */
  progressPercent: { fontSize: 20, lineHeight: 26, fontWeight: FontWeight.semibold },
  progressName: { fontSize: 15, lineHeight: 20, fontWeight: FontWeight.medium },
  progressBytes: { fontSize: 12, lineHeight: 16 },
  /** Action d'annulation sous la barre. */
  cancel: { fontSize: 14, lineHeight: 20 },
  /** Titre de la carte d'erreur ou d'indisponibilité. */
  cardTitle: { fontSize: 17, lineHeight: 22, fontWeight: FontWeight.semibold },
  cardBody: { fontSize: 14, lineHeight: 20 },
  /** Bouton principal de la carte. */
  button: { fontSize: 15, lineHeight: 20, fontWeight: FontWeight.semibold },
  /** Bouton secondaire de la carte. */
  buttonSecondary: { fontSize: 15, lineHeight: 20, fontWeight: FontWeight.medium },
  /** Numéro de page de la pastille posée sur le PDF. */
  page: { fontSize: 12, lineHeight: 16 },
} as const;

/** Surfaces et mesures du lecteur de documents. */
export const DocMetrics = {
  /** Voile sombre de la pastille de numéro de page, posé sur une page blanche. */
  pagePillSurface: "rgba(0,0,0,0.55)",
  /** Texte de la pastille : blanc pur, indépendant du thème (la page est blanche). */
  pagePillText: "#FFFFFF",
  /** Cible tactile des boutons « A− / A+ ». */
  textSizeButtonWidth: 30,
  toolButton: 42,
  /** Carré de l'icône de la carte d'erreur. */
  infoIcon: 76,
  /** Hauteur des boutons de la carte : au-dessus de la cible tactile de 44. */
  buttonHeight: 46,
  cardMaxWidth: 420,
  pagePillPaddingX: 10,
  pagePillPaddingY: Spacing.one,
  /** Opacité d'un bouton indisponible (même plancher que `DisabledOpacity`). */
  disabledOpacity: 0.45,
} as const;

/**
 * Mesures de la ligne de commentaire (`social/publication/comment-row.tsx`).
 *
 * Quelques tailles s'écartent volontairement de `Type` (14,5 et 13,5) : le
 * commentaire doit rester compact deux fois plus dense que le corps du fil.
 * Elles vivent ici plutôt que dans la feuille de styles.
 */
export const CommentMetrics = {
  /** Corps du commentaire. */
  textSize: 14.5,
  textLineHeight: 20,
  /** Nom de l'auteur, une ligne au-dessus du texte. */
  authorSize: 13.5,
  /** Émoji d'une pastille de réaction. */
  reactionSize: 13,
  /** Émoji du sélecteur de réaction. */
  reactionPickerSize: 26,
  /** Décalage d'une réponse sous l'avatar du parent (avatar 34 + gouttière). */
  indentLeft: 34,
  /** Vignette d'un commentaire photo. */
  imageWidth: 200,
  imageMaxHeight: 280,
  /** Largeur maximale d'une bulle vocale. */
  audioMaxWidth: 260,
  /** Colonne d'actions (cœur + compteur). */
  actionsMinWidth: 28,
  /** Écart minimal entre deux blocs serrés (nom / texte). */
  tightGap: Spacing.half,
  /** Marge interne verticale d'une pastille d'auteur. */
  badgeInset: 1,
} as const;

/**
 * Mesures des panneaux de médias posés au-dessus du compositeur : stickers et
 * GIF partagent la même charpente (barre de recherche, grille, pile d'actions),
 * donc les mêmes jetons.
 */
export const PanelMetrics = {
  /** Barre de recherche des deux panneaux. */
  searchBarHeight: 40,
  searchInputHeight: 38,
  searchPaddingX: Spacing.two + Spacing.half,
  /** Gouttière entre deux éléments de la même ligne. */
  inlineGap: Spacing.one + Spacing.half,
  /** Écart minimal d'une pastille (icône ↔ libellé). */
  pillGap: 3,
  pillHeight: 40,
  pillPaddingX: 9,
  chipHeight: 30,
  chipPaddingX: Spacing.threeHalf,
  chipRowPaddingY: Spacing.one + Spacing.half,
  gridPaddingX: 6,
  gridPaddingBottom: Spacing.two,
  /** Cellule de la grille GIF : marge interne autour de l'image. */
  gifCellPadding: 3,
  /** Damier de transparence d'un sticker : deux teintes fixes, hors thème. */
  checkerLight: "#E8E4EE",
  checkerDark: "#F8F5FA",
  /** Écran de recadrage d'un sticker. */
  badgeSize: 18,
  badgeRight: Spacing.two,
  badgeBottom: 7,
  /** Pastille « GIF » posée sur une vignette : voile sombre et texte blanc. */
  badgeSurface: "rgba(0,0,0,0.62)",
  badgeText: "#FFFFFF",
  badgePaddingX: 5,
  badgePaddingY: 1,
  badgeLeft: Spacing.two,
  badgeInsetBottom: Spacing.two,
  /** Fond neutre pendant le chargement d'un GIF. */
  mediaPlaceholder: "rgba(127,127,127,0.12)",
  /** Carte vide d'un panneau. */
  emptyGap: Spacing.two,
  modalCardMaxWidth: 380,
  modalCardPadding: Spacing.three + Spacing.half,
  modalButtonHeight: 42,
} as const;

/**
 * Échelle typographique des panneaux de médias (`StickerPanel`, `GifPanel`).
 * Les libellés y sont plus petits que dans `Type` : ce sont des commandes
 * d'outil, pas du contenu. Seuls les interlignes déjà présents sont conservés.
 */
export const PanelText = {
  /** Champ de recherche. */
  input: { fontSize: 15 },
  /** Pastille d'action (« Créer »). */
  pill: { fontSize: 12, fontWeight: FontWeight.bold },
  /** Puce de catégorie. */
  chip: { fontSize: 12.5 },
  chipActive: { fontWeight: FontWeight.bold },
  /** Message d'un panneau vide. */
  empty: { fontSize: 13 },
  /** Titre de la modale de recadrage. */
  modalTitle: { fontSize: 17, fontWeight: FontWeight.bold },
  /** Explication sous le titre de la modale. */
  hint: { fontSize: 12.5, lineHeight: 18 },
  /** Pastille « GIF » sur une vignette. */
  badge: { fontSize: 9, fontWeight: FontWeight.bold, letterSpacing: 0.3 },
  /** Titre d'un panneau vide. */
  emptyTitle: { fontSize: 14, fontWeight: FontWeight.bold },
  /** Mention de source (Tenor). */
  attribution: { fontSize: 10.5, letterSpacing: 0.3 },
} as const;

/**
 * Bouton compact : un petit rectangle horizontal, pas une pastille haute.
 *
 * La hauteur de 30 px est celle du **fond peint** ; la zone tactile est portée
 * à 44 px par `hitSlop`, comme le veut la convention du projet — le dessin
 * rétrécit, la cible non. À utiliser pour les actions posées à côté d'un
 * contenu (Suivre, Modifier, Répondre), jamais pour un CTA pleine largeur.
 */
export const CompactButton = {
  height: 30,
  paddingHorizontal: Spacing.threeHalf,
  /** Coins nets : un rectangle, lisible comme une action et non comme un badge. */
  radius: Radii.sm,
  /** Complément de cible tactile : 30 + 2 × 7 = 44. */
  hitSlop: 7,
} as const;

/** Mesures de la feuille de partage (rangée « Envoyer à »). */export const ShareSheetMetrics = {
  /** Largeur maximale du champ de filtrage des discussions. */
  filterWidth: 160,
} as const;

/**
 * Menu contextuel ancré à un bouton (les « ⋯ » d'un profil, par exemple).
 * Il s'ouvre à côté du bouton qui le déclenche, pas depuis le bas de l'écran :
 * le lien entre le bouton et ses options reste visible.
 */
export const PopoverMetrics = {
  /** Largeur minimale du menu : assez pour un libellé long, une seule ligne. */
  minWidth: 208,
  /** Hauteur d'une ligne, donc cible tactile suffisante sans `hitSlop`. */
  itemHeight: 44,
  iconSize: 18,
  /** Espace entre le bouton et le menu. */
  offset: Spacing.one,
  /** Marge minimale avec les bords de l'écran. */
  screenInset: Spacing.two,
} as const;

/** Mesures de l'en-tête de profil : couverture façon Facebook, avatar qui la chevauche. */
export const ProfileMetrics = {
  /**
   * Hauteur totale de la photo de couverture : bande panoramique ~2,8:1,
   * le ratio de la couverture Facebook. Identique sur le profil onglet et
   * sur le profil d'un autre utilisateur — c'est le cadre exact de
   * l'ajusteur avant import.
   */
  coverHeight: 140,
  /** Part de l'écran occupée par la grille de profil (onglets + contenu). */
  gridHeightRatio: 0.6,
  /** Largeur du voyant sous l'onglet actif de la grille de profil. */
  gridTabIndicatorWidth: 18,
  /** Hauteur du voyant sous l'onglet actif de la grille de profil. */
  gridTabIndicatorHeight: 2,
  /**
   * Ratio largeur/hauteur des vignettes de la grille de profil : 3:4
   * portrait, le format qu'Instagram applique depuis janvier 2025.
   */
  gridCellAspectRatio: 0.75,
  /**
   * Hauteur de la bande de compteurs au bas d'une vignette (j'aime,
   * commentaires, vues) : assez pour des chiffres lisibles, pas assez pour
   * manger la photo.
   */
  gridStatHeight: 20,
  /** Côté de l'avatar de l'en-tête de profil. */
  avatarSize: 86,
  /**
   * Part de l'avatar au-dessus du bord bas de la couverture : ~65 % de
   * l'avatar repose sur l'image, le reste descend sur le fond de l'écran.
   */
  avatarOverlap: 56,
  /** Zoom maximal dans l'ajusteur de couverture. */
  coverMaxZoom: 3,
  /**
   * Hauteur du contenu de la barre du haut de profil (hors statut bar) :
   * réduite à 48 px pour laisser la couverture panoramique respirer.
   */
  headerBarHeight: 48,
  /** Pastille caméra d'édition de la couverture, en haut à gauche de l'image. */
  coverBadgeSize: 36,
  /** Visage d'un ami en commun dans la colonne d'infos du profil. */
  mutualAvatar: 22,
  /** Avatar de l'aperçu contextuel de la page « Photo de couverture ». */
  coverPreviewAvatar: 56,
  /**
   * Facteur d'export de la couverture : le recadré est ré-échantillonné à
   * `largeur d'écran × coverExportScale` pour les écrans denses, sans jamais
   * dépasser le plafond de 2 Mo de l'API.
   */
  coverExportScale: 3,
  /** Rapport largeur/hauteur du bandeau : recadrage de la page « Photos ». */
  coverRatio: 3,
  /** Vignette carrée de la photo de profil dans une liste ou une ligne. */
  avatarThumb: 36,
  /** Côté de l'icône dans une ligne d'accès (notice, formulaire). */
  rowIcon: 20,
  /** Largeur du libellé dans une ligne de formulaire d'édition. */
  editLabelWidth: 116,
  /** Largeur minimale d'une action d'en-tête (« Enregistrer »), zone tactile 44. */
  headerAction: 44,
} as const;


/**
 * Publication texte présentée comme une vidéo : fond dégradé animé façon
 * « text post ». Le feed reste sombre ; ces teintes donnent au post une présence
 * visuelle sans image distante.
 */
export const FeedTextPost = {
  /**
   * Dégradé de fond par défaut, par thème : `dark` = le rendu historique,
   * `light` = pastels doux pour le thème clair (text posts IG).
   */
  backdrop: {
    dark: ["#1B1B24", "#101018", "#07070B"],
    light: ["#E9EAF3", "#D8DAE8", "#C6C9DE"],
  } as const,
  /**
   * Fonds personnalisables du post texte, par clé persistée en
   * `publications.text_background` — mêmes clés que `TEXT_BACKGROUNDS`
   * côté API. Chaque fond a un rendu `dark` et un rendu `light`.
   */
  backgrounds: {
    dark: {
      dark: ["#1B1B24", "#101018", "#07070B"],
      light: ["#E9EAF3", "#D8DAE8", "#C6C9DE"],
    },
    violet: {
      dark: ["#241059", "#3B1B6E", "#101A3C"],
      light: ["#E2D4F7", "#CFAEF0", "#B98AE2"],
    },
    sunset: {
      dark: ["#3D1230", "#7A2E5C", "#2B1055"],
      light: ["#F6D3DF", "#F0AEC6", "#E48BAE"],
    },
    ocean: {
      dark: ["#0B2545", "#134074", "#081C33"],
      light: ["#C9DFF6", "#A2C6EC", "#7FA9DC"],
    },
    forest: {
      dark: ["#0E2B1F", "#1D5C40", "#0A1F2E"],
      light: ["#CBE5D4", "#A0D1B0", "#7CB98F"],
    },
    sand: {
      dark: ["#3A2A14", "#8A5A24", "#241A3D"],
      light: ["#F2DFB9", "#E2C58E", "#CBAF6C"],
    },
    rose: {
      dark: ["#33101F", "#6E1E3F", "#1E0B26"],
      light: ["#F7D3DE", "#F0AEC4", "#E08CA8"],
    },
    mint: {
      dark: ["#0B2B22", "#1E5C46", "#0A1F2E"],
      light: ["#C8ECD9", "#9BD9B8", "#74C39B"],
    },
    sky: {
      dark: ["#0A2240", "#155A8A", "#081A30"],
      light: ["#C4E2F8", "#93C8F0", "#63A8DE"],
    },
    lime: {
      dark: ["#1E2B0B", "#4C6B1E", "#141F0A"],
      light: ["#E4F0B9", "#D2E68C", "#B8D465"],
    },
    peach: {
      dark: ["#33180E", "#7A3B1E", "#241019"],
      light: ["#F9DCC3", "#F2BE97", "#E8A06E"],
    },
    orchid: {
      dark: ["#241040", "#4E2A78", "#140B26"],
      light: ["#E4D3F8", "#CBAEEC", "#AC84DC"],
    },
    coral: {
      dark: ["#33120E", "#8A3A24", "#241021"],
      light: ["#F8D9CE", "#F2B49B", "#E08E6E"],
    },
    aqua: {
      dark: ["#0A2E33", "#14606B", "#081F2E"],
      light: ["#C4ECEC", "#93DCDC", "#63C2C4"],
    },
    butter: {
      dark: ["#33270B", "#7A5E1E", "#241A0B"],
      light: ["#F7EDB9", "#F0DC85", "#E2C65E"],
    },
    lilac: {
      dark: ["#241040", "#5C3A86", "#160B2B"],
      light: ["#E7D9F9", "#D3B9F0", "#B795E0"],
    },
    wine: {
      dark: ["#2E0B1E", "#6B1E3E", "#1A0B24"],
      light: ["#F3D3DF", "#E5AEC4", "#CE84A4"],
    },
    slate: {
      dark: ["#101820", "#2A3A4C", "#0B1018"],
      light: ["#D4DEE9", "#B3C2D4", "#93A9C0"],
    },
    sage: {
      dark: ["#14251B", "#3D5C42", "#0F1B2E"],
      light: ["#D9E8D5", "#B9D6B4", "#95C08D"],
    },
    cocoa: {
      dark: ["#241610", "#5C3B24", "#170F14"],
      light: ["#E8D9C8", "#D4B894", "#B89468"],
    },
    yellow: {
      dark: ["#4A3408", "#8F6B12", "#2E2006"],
      light: ["#FFF3B0", "#FFE066", "#F5C518"],
    },
    gold: {
      dark: ["#3D2408", "#7A5216", "#241505"],
      light: ["#F7E7B8", "#EFCF7E", "#D9A94E"],
    },
    orange: {
      dark: ["#3D1E08", "#8A4216", "#241004"],
      light: ["#FFD9B8", "#FFB877", "#F08A3C"],
    },
    red: {
      dark: ["#3D0B0B", "#8A1E1E", "#260707"],
      light: ["#FFD0D0", "#FF9E9E", "#F07070"],
    },
    magenta: {
      dark: ["#33082E", "#7A1E6B", "#20071C"],
      light: ["#F5C8F0", "#EE9FE0", "#D96BC8"],
    },
    teal: {
      dark: ["#0B2B2B", "#14605A", "#081F1F"],
      light: ["#C2ECEA", "#8FD8D4", "#5CC2BE"],
    },
  } as const satisfies Record<
    string,
    {
      dark: readonly [string, string, string];
      light: readonly [string, string, string];
    }
  >,
  /** Teinte pleine d'un fond (variante sombre), pour les pastilles du compositeur. */
  backgroundSwatch: (key: string) =>
    FeedTextPost.backgrounds[key as keyof typeof FeedTextPost.backgrounds]
      ?.dark[1] ?? FeedTextPost.backdrop.dark[1],
  /**
   * Teintes de la carte texte par thème : texte, carte translucide, accent,
   * actions. Le compositeur reste sombre — ces tons ne servent qu'au fil.
   */
  tones: {
    dark: {
      text: "#FFFFFF",
      textSoft: "rgba(255,255,255,0.86)",
      textFaint: "rgba(255,255,255,0.62)",
      card: "rgba(10,10,14,0.45)",
      cardBorder: "rgba(255,255,255,0.18)",
      badge: "rgba(255,255,255,0.16)",
      accent: "#3C87F7",
      action: "#FFFC00",
      glass: "rgba(255,255,255,0.16)",
      verified: "#5AA9FF",
      follow: "#FFFC00",
      onFollow: "#000000",
      surface: "#000000",
    },
    light: {
      text: "#0B0F14",
      textSoft: "#3D4756",
      textFaint: "#6B7684",
      card: "rgba(255,255,255,0.6)",
      cardBorder: "rgba(11,15,20,0.10)",
      badge: "rgba(11,15,20,0.08)",
      accent: "#2F6FDB",
      action: "#EAB308",
      glass: "rgba(11,15,20,0.07)",
      verified: "#2563EB",
      follow: "#FFFC00",
      onFollow: "#000000",
      surface: "#FFFFFF",
    },
  } as const,
  /** Carte de texte translucide sombre (utilisée par le compositeur, toujours sombre). */
  card: "rgba(10, 10, 14, 0.45)",
  cardBorder: "rgba(255, 255, 255, 0.18)",
  /** Vignette de la carte d'aperçu de lien dans le fil. */
  linkThumb: 72,
  /** Fond du bouton retour du lecteur plein écran. */
  badge: "rgba(255, 255, 255, 0.16)",
} as const;

/** Surfaces sombres translucides de la caméra et de l’éditeur média. */
export const MediaSurface = {
  background: "#080A0D",
  onSurface: "#FFFFFF",
  onSurfaceSoft: "rgba(255,255,255,0.76)",
  overlay: "rgba(8,10,13,0.52)",
  glass: "rgba(255,255,255,0.14)",
  glassStrong: "rgba(255,255,255,0.22)",
  border: "rgba(255,255,255,0.22)",
  recording: "#FF453A",
  /** Deux moitiés de la pastille « Normal » du sélecteur de filtres. */
  normalSwatchTop: "#5A6472",
  normalSwatchBottom: "#2A2F3A",
  /** Erreur affichée sur les écrans média (aperçu de publication, caméra). */
  error: "#FF5A5F",
  /**
   * Noir des dégradés de lisibilité posés sur un média (bas de vidéo) :
   * couleur de base du `stopColor`, l'opacité vient des arrêts du dégradé.
   */
  scrimBase: "#000000",
  /** Balayage lumineux du squelette de chargement des grilles de contenu. */
  shimmer: "rgba(255,255,255,0.10)",
} as const;

/**
 * Mesures des squelettes de liste (activité).
 *
 * Les squelettes du fil, des Reels et de la grille Découvrir ont les leurs
 * dans leurs fichiers respectifs, aux mesures réelles du contenu qu'ils
 * remplacent (`FeedMetrics`, `DiscoverMetrics`) ; `SkeletonBox` porte le
 * balayage et prend ses teintes dans le thème.
 */
export const SkeletonMetrics = {
  /** Avatar d'une ligne d'activité, à la taille de celui de la vraie ligne. */
  rowAvatar: 40,
  /** Hauteur des lignes de texte fantômes. */
  lineHeight: 10,
  /** Largeurs relatives des deux lignes d'une ligne (action, horodatage). */
  identityLineWidths: [0.45, 0.25] as const,
  /** Lignes fantômes d'une liste en attente. */
  rows: 9,
  /** Décalage du balayage entre deux blocs voisins : la vague descend la liste. */
  staggerMs: 70,
} as const;

/**
 * Écran d'appel (1:1 et groupe) : surface bleutée sombre, indépendante du thème
 * clair/sombre de l'application.
 */
export const CallSurface = {
  background: "#1E40AF",
  onSurface: "#FFFFFF",
  onSurfaceSoft: "rgba(255,255,255,0.78)",
  onSurfaceFaint: "rgba(255,255,255,0.9)",
  onSurfaceDisabled: "rgba(255,255,255,0.35)",
  glass: "rgba(255,255,255,0.16)",
  glassStrong: "rgba(255,255,255,0.30)",
  card: "rgba(0,0,0,0.32)",
  scrimTop: "rgba(0,0,0,0.22)",
  scrimBottom: "rgba(0,0,0,0.24)",
  toast: "rgba(0,0,0,0.55)",
  ring: "rgba(255,255,255,0.30)",
  hangup: "#FF3B30",
  accept: "#0BC167",
  warn: "#FFD166",
} as const;

/** Mesures propres à l'écran d'appel (boutons ronds, avatar, voiles). */
export const CallMetrics = {
  button: 76,
  buttonSmall: 64,
  buttonMedium: 68,
  hangup: 44,
  cardIcon: 36,
  avatar: 176,
  avatarSmall: 72,
  avatarCard: 40,
  cardHeight: 56,
  scrimTop: 140,
  scrimBottom: 170,
  pip: { width: 108, height: 144 },
  tileGap: Spacing.three,
} as const;

/** Hauteur utile de la barre d'onglets, hors inset système. */
export const TabBarHeight = 48;

/**
 * Couleurs de contenu de la barre d'onglets.
 *
 * Le **fond** ne se définit plus ici : il vient de `theme.background`, pour que
 * la barre ait exactement la teinte de l'écran qu'elle surplombe. Une teinte
 * propre à la barre créait une bande plus claire que le fond de l'app (et que
 * le fil, qui est noir).
 */
export const TabBarSurface = {
  transparent: "rgba(18,18,18,0)",
  /** Icônes et libellés inactifs, en thème sombre. */
  inactive: "rgba(255,255,255,0.6)",
} as const;

/**
 * Ancre basse des contenus plein écran (feed, visionneuses) posés au-dessus de
 * la barre d'onglets.
 *
 * La barre est déjà rendue par le navigateur avec sa propre hauteur : un écran
 * d'onglet ne doit donc réserver que cette hauteur, sans rajouter l'inset
 * système une seconde fois (sinon le contenu flotte au-dessus de la barre).
 */
export const TabBarInset = TabBarHeight;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
