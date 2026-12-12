import { useCallback, useState } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  type GestureResponderHandlers,
  type LayoutChangeEvent,
  type TextLayoutEvent,
  type TextStyle,
} from 'react-native';
import AnimatedReanimated, { type SharedValue } from 'react-native-reanimated';

import { EditorMetrics, FeedSurface, Radii, Spacing } from '@/constants/theme';
import {
  normalizeOverlayText,
  overlayTextSize,
} from '@/features/social/create/edit-text';
import { textColorHex } from '@/features/social/create/edit-text-color';
import {
  contrastingTextColor,
  isKnownTextStyle,
  softBackgroundColor,
} from '@/features/social/create/edit-text-style';
import { textCenter, textOffset, textRotation } from '@/features/social/create/edit-text-transform';
import { textFontById } from '@/features/social/create/text-fonts';
import {
  textEffectRecipe,
  type TextEffectCopyRole,
} from '@/features/social/create/edit-text-effect';

import {
  AnimatedText,
  EffectSparkle,
  TypewriterLayer,
  useTextEffectMotion,
  useTextMotion,
} from './media-text-animation';

/**
 * Les huit directions du contour, en multiples de son épaisseur.
 */
/** Couches de l'ombre portée : décalage vers le bas (en points) et opacité. */
const TEXT_SHADOW_LAYERS: readonly (readonly [number, number])[] = [
  [2, 0.6],
  [3, 0.45],
  [5, 0.25],
];

const OUTLINE_OFFSETS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** Ce que le style « A » change dans le rendu du texte incrusté. */
export interface ResolvedTextStyle {
  /** Couleur du fond à poser derrière le texte ; `null` = texte nu. */
  background: string | null;
  /** Épaisseur du contour en points ; `0` = pas de contour. */
  outlineWidth: number;
  /** Couleur des glyphes : contrastée dès qu'il y a fond ou contour. */
  textColor: string;
  /** `true` pour le style « ombre » (couche d'ombre marquée). */
  shadowed: boolean;
}

/**
 * Résout tout ce que `textStyle` change visuellement, à partir de la couleur
 * du texte (`fill`, `#rrggbb`) et de sa taille en points. Partagé entre cet
 * aperçu et le champ de saisie de l'éditeur, qui doit rendre exactement les
 * mêmes couleurs pendant la frappe. Vit ici et non dans
 * `edit-text-style.ts` : ce module-ci importe le thème, contrairement au
 * fichier de règles pures testées sous Node.
 */
export function resolveTextStyle(
  style: string | null | undefined,
  fill: string,
  size: number,
): ResolvedTextStyle {
  const styleKey = isKnownTextStyle(style) ? style : null;
  const background =
    styleKey === 'background'
      ? fill
      : styleKey === 'background-soft'
        ? softBackgroundColor(fill, EditorMetrics.textStyleSoftAlpha)
        : null;
  // Le contour prend la couleur choisie ; l'épaisseur suit la taille du texte.
  const outlineWidth =
    styleKey === 'outline'
      ? Math.max(1, Math.round(size * EditorMetrics.textStyleOutlineRatio))
      : 0;
  // Sur un fond ou un contour uni, les lettres prennent la couleur qui s'en
  // détache : un bloc rouge porte du blanc, un bloc jaune du noir.
  const textColor =
    background !== null || outlineWidth > 0 ? contrastingTextColor(fill) : fill;
  return {
    background,
    outlineWidth,
    textColor,
    shadowed: styleKey === 'shadow',
  };
}

/**
 * Texte incrusté sur un média, partagé par tous les endroits qui l'affichent :
 * aperçu de création, fil, page de détail, grille de profil.
 *
 * Il n'est jamais gravé dans le fichier : le serveur garde le texte à côté du
 * média (`publication_media.text`) et chaque surface le redessine ici. Deux
 * conséquences voulues :
 *
 * - le texte reste modifiable et retirable sans retraiter l'image ;
 * - la taille est **relative à la largeur du média**, donc une vignette et un
 *   plein écran montrent la même composition, à l'échelle près. C'est le même
 *   rapport que dans l'éditeur, qui mesure la largeur de sa zone média.
 *
 * Le style vient du bouton « A » : fond opaque, fond translucide, contour ou
 * ombre. Le fond et le contour prennent la couleur du texte, et les lettres
 * basculent sur la couleur qui s'en détache — un fond rouge porte donc du blanc,
 * un fond jaune du noir.
 */
export function MediaTextOverlay({
  text,
  width,
  scale,
  font,
  color,
  textStyle,
  textAlign,
  x,
  y,
  rotation,
  textAnimation,
  textEffect,
  textStartMs,
  textEndMs,
  textAnimationDurationMs,
  textAnimationLoop,
  playheadMs = null,
  animationReplayKey,
  loopAnimations = false,
  selected = false,
  gestureHandlers,
  animatedOffset = null,
  onTextLayout,
  onPress,
}: {
  text: string | null | undefined;
  /** Largeur du média à l'écran, en points. `0` = pas encore mesuré. */
  width: number;
  /**
   * Taille choisie avec la barre de redimensionnement, en fraction de la
   * largeur du média. Absente = taille par défaut de l'éditeur.
   */
  scale?: number | null;
  /**
   * Police du texte : identifiant du catalogue. Absente ou `null` = police par
   * défaut (le texte gras du système, rendu d'avant le catalogue).
   */
  font?: string | null;
  /**
   * Couleur du texte, en `#rrggbb`. Absente ou `null` = blanc, le rendu
   * d'avant le sélecteur de couleur.
   */
  color?: string | null;
  /**
   * Style choisi avec le bouton « A ». Absent ou `null` = texte nu.
   */
  textStyle?: string | null;
  /**
   * Alignement du texte : `left`, `center` ou `right`. Absent ou `null` =
   * centré, le rendu d'avant ce champ.
   */
  textAlign?: string | null;
  /**
   * Centre du texte sur le média, en fractions (0–1, `0.5` = centré). Absent =
   * texte posé au centre par l'éditeur.
   */
  x?: number | null;
  /** Axe vertical du centre, en fraction de la hauteur du média. */
  y?: number | null;
  /**
   * Rotation du texte, en degrés (−180 à 180). Absente ou `null` = droit.
   */
  rotation?: number | null;
  /**
   * Animation du texte (panneau Animation de l'éditeur vidéo) : identifiant
   * du catalogue (`pop`, `typewriter`…). Absente = immobile.
   */
  textAnimation?: string | null;
  /** Effet du texte (panneau Effets) : identifiant du catalogue. Absent = aucun effet. */
  textEffect?: string | null;
  /** Début de la fenêtre du texte, en ms. Absent = début du média. */
  textStartMs?: number | null;
  /** Fin de la fenêtre du texte, en ms. Absente = fin du média. */
  textEndMs?: number | null;
  /** Durée de l'animation, en ms. Absente = durée naturelle du preset. */
  textAnimationDurationMs?: number | null;
  /** Animation jouée en boucle pendant la fenêtre du texte. */
  textAnimationLoop?: boolean;
  /**
   * Position de lecture de la vidéo, en millisecondes. Fournie, l'animation
   * suit la vidéo et respecte la fenêtre du texte. Absente, elle garde son
   * horloge locale (vignettes, surfaces sans lecteur).
   */
  playheadMs?: SharedValue<number> | null;
  /**
   * Incrémenté pour rejouer l'animation (choix d'un preset dans l'éditeur) ;
   * absent = jouée au montage seulement.
   */
  animationReplayKey?: number;
  /** Boucle permanente (aperçus de tuiles) ; les animations d'ambiance bouclent toujours. */
  loopAnimations?: boolean;
  /**
   * Texte sélectionné dans l'éditeur : il porte alors son liseré blanc, comme le
   * cadre d'Instagram. Les guides et la corbeille, eux, vivent dans l'éditeur :
   * ils traversent toute la zone média, pas seulement le bloc de texte.
   */
  selected?: boolean;
  /**
   * Geste du texte (déplacement, pincement, rotation). Absent = texte inerte,
   * purement décoratif : fil, aperçu, vignettes.
   */
  gestureHandlers?: GestureResponderHandlers;
  /**
   * Dimensions mesurées du bloc de texte, en points. L'éditeur s'en sert pour
   * borner le déplacement : le bloc entier reste dans le cadre du média.
   * Absent = surface purement décorative.
   */
  onTextLayout?: (size: { width: number; height: number }) => void;
  /**
   * Position animée du bloc, en points d'écran, quand un doigt le déplace.
   *
   * Fournie, elle **remplace** le décalage calculé depuis `x`/`y` : le geste
   * écrit alors directement sur le fil natif, donc le bloc suit la main à la
   * fréquence de l'écran au lieu d'attendre un rendu React par image. La position
   * persistée (`x`/`y`) ne rattrape l'animé qu'au relâchement, où les deux valent
   * exactement la même chose : le bloc ne bouge jamais d'un pixel à cet instant.
   */
  animatedOffset?: { x: Animated.Value; y: Animated.Value } | null;
  /**
   * Ouvre l'édition du texte quand on le touche. Absent = texte purement
   * décoratif (fil, aperçu) ; l'éditeur s'en sert pour rappeler la barre de
   * taille sans rouvrir le clavier.
   */
  onPress?: () => void;
}) {
  // Dimensions de la zone média : la position du texte est une fraction de ce
  // cadre, donc le rendu doit le mesurer pour la traduire en points. Mesuré ici
  // plutôt que reçu en props : chaque surface (aperçu, fil, vignette) obtient
  // ainsi le même cadrage sans rien passer de plus.
  const [box, setBox] = useState({ width: 0, height: 0 });
  /**
   * Lignes réellement rendues, mesurées par le `Text` principal : le fond d'un
   * style « fond » se dessine alors en une pastille **par ligne**, ajustée à sa
   * largeur — comme Instagram — au lieu d'un seul rectangle englobant.
   */
  const [lines, setLines] = useState<TextLayoutEvent['nativeEvent']['lines']>([]);
  const handleTextLayout = useCallback((event: TextLayoutEvent) => {
    const nextLines = event.nativeEvent.lines;
    // Le texte peut être remesuré sans que la géométrie change (couleur,
    // style, rendu parent) : un `setLines` qui recrée un tableau identique
    // ferait payer un rendu de plus par frappe, pour rien. On ne remonte un
    // nouveau tableau que si une métrique a réellement bougé.
    setLines((previous) => {
      const unchanged =
        previous.length === nextLines.length &&
        previous.every(
          (line, index) =>
            line.x === nextLines[index]?.x &&
            line.y === nextLines[index]?.y &&
            line.width === nextLines[index]?.width &&
            line.height === nextLines[index]?.height,
        );
      return unchanged ? previous : nextLines;
    });
  }, []);
  const measure = (event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setBox((previous) =>
      previous.width === nextWidth && previous.height === nextHeight
        ? previous
        : { width: nextWidth, height: nextHeight },
    );
  };
  const value = normalizeOverlayText(text, EditorMetrics.textOverlayMaxLines);
  const size = overlayTextSize(width, EditorMetrics, scale);
  // Animation et effet du texte : calculés avant le retour anticipé (hooks
  // inconditionnels), appliqués seulement si le texte existe.
  const effectRecipe = textEffectRecipe(textEffect);
  const fill = textColorHex(color);
  const textAnim = useTextMotion({
    animation: textAnimation,
    text: value ?? '',
    fontSize: size,
    fill,
    highlightColor: contrastingTextColor(fill),
    replayKey: animationReplayKey,
    loop: loopAnimations,
    playhead: playheadMs,
    startMs: textStartMs,
    endMs: textEndMs,
    animationDurationMs: textAnimationDurationMs,
    animationLoop: textAnimationLoop,
  });
  const effectMotion = useTextEffectMotion(effectRecipe);
  if (!value) {
    return null;
  }
  const typeface = textFontById(font);
  // Seuls `left`/`right` s'écrivent : tout le reste — `null`, absent, valeur
  // inconnue — vaut `center`, le rendu d'origine.
  const align = textAlign === 'left' || textAlign === 'right' ? textAlign : 'center';
  // Le bloc s'ancre horizontalement selon l'alignement : collé à gauche, au
  // centre ou à droite de la zone. Le `translate` du geste s'ajoute par-dessus
  // — à texte non déplacé il vaut 0, donc l'ancre fait foi.
  const boxAlign =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  // Style « A » résolu par la règle partagée : le champ de saisie de
  // l'éditeur appelle la même fonction pour peindre les mêmes couleurs.
  const { background, outlineWidth, textColor, shadowed } = resolveTextStyle(
    textStyle,
    fill,
    size,
  );
  // Un effet peut creuser le texte (knockout) ou l'incandescir (néon) ; sinon
  // la couleur résolue du style fait foi, comme avant.
  const resolvedTextColor = effectRecipe?.mainTransparent
    ? 'transparent'
    : effectRecipe?.coreWhite
      ? FeedSurface.onMedia
      : textColor;

  const typeStyle = {
    fontSize: size,
    lineHeight: Math.round(size * EditorMetrics.textOverlayLineHeightRatio),
    // Une famille chargée impose sa graisse : demander `bold` à une
    // manuscrite la ferait graisser synthétiquement, donc la déformer.
    fontWeight: typeface.weight,
    ...(typeface.family ? { fontFamily: typeface.family } : {}),
  };

  // React Native ne trace pas le contour d'un glyphe : on empile des copies
  // décalées de la couleur choisie, le texte les recouvre ensuite.
  //
  // L'ombre des glyphes (`textShadow*`) n'est pas rendue par l'architecture
  // Fabric d'Android : elle est donc dessinée de la même façon, par des copies
  // de plus en plus basses et de plus en plus pâles, qui se lisent comme une
  // ombre portée sur toutes les plateformes.

  // Le texte bouge et tourne autour du centre de son cadre : `textOffset`
  // traduit la position en fraction en points du média mesuré.
  const center = textCenter(x, y);
  const offset = textOffset(center, box.width, box.height);
  const angle = textRotation(rotation);
  // Sans geste ni `onPress`, le texte est purement décoratif : il ne doit pas
  // intercepter le doigt du fil ou de l'aperçu.
  const interactive = gestureHandlers !== undefined || onPress !== undefined;
  const translate = animatedOffset
    ? [{ translateX: animatedOffset.x }, { translateY: animatedOffset.y }]
    : [{ translateX: offset.x }, { translateY: offset.y }];

  /**
   * Dimensions du bloc de texte : mesurées au rendu, remontées au parent. C'est
   * cette boîte réelle qui borne le déplacement dans le cadre du média.
   */
  const measureText = (event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    onTextLayout?.({ width: nextWidth, height: nextHeight });
  };

  return (
    <View
      style={[styles.root, { alignItems: boxAlign }]}
      pointerEvents={interactive ? 'box-none' : 'none'}
      onLayout={measure}
    >
      <Animated.View
        {...(gestureHandlers ?? {})}
        onLayout={measureText}
        style={[
          // Le padding du bloc fait partie de la géométrie (liseré, taille
          // mesurée) : il reste, seul le fond migre en pastilles par ligne.
          background !== null ? styles.block : styles.blockPlain,
          // Repli le temps que les lignes soient mesurées : le fond englobe
          // encore tout le bloc, puis chaque ligne prend son propre fond.
          background !== null && lines.length === 0
            ? { backgroundColor: background }
            : null,
          // Le liseré de sélection entoure le bloc, pas chaque glyphe : le texte
          // reste lisible pendant qu'on le déplace.
          selected && styles.selection,
          {
            transform: [...translate, { rotate: `${angle}deg` }],
          },
        ]}
      >
        {/* Le contour vit dans le même cadre que le texte : même largeur, donc
            même retour à la ligne, et les copies se posent sur les mêmes glyphes. */}
        <AnimatedReanimated.View style={textAnim.poseStyle}>
          <AnimatedReanimated.View style={effectMotion.blockStyle}>
            <View style={styles.stack}>
              {/* Fond par ligne : une pastille par ligne mesurée, ajustée à sa
                  largeur — le rendu d'Instagram. Dessinée avant les glyphes pour
                  rester derrière eux. */}
              {background !== null && lines.length > 0
                ? lines.map((line, index) => (
                    <View
                      key={index}
                      style={{
                        position: 'absolute',
                        left: line.x - EditorMetrics.textStyleBlockPaddingH,
                        top: line.y,
                        width: line.width + EditorMetrics.textStyleBlockPaddingH * 2,
                        height: line.height,
                        backgroundColor: background,
                        borderRadius: Radii.sm,
                      }}
                    />
                  ))
                : null}
              {effectRecipe ? (
                <AnimatedReanimated.View
                  pointerEvents="none"
                  renderToHardwareTextureAndroid
                  shouldRasterizeIOS
                  style={[styles.copiesLayer, effectMotion.copiesStyle]}>
                  {effectRecipe.copies.map((copy, index) => (
                    <Text
                      key={index}
                      numberOfLines={EditorMetrics.textOverlayMaxLines}
                      style={[
                        styles.text,
                        styles.outlineCopy,
                        typeStyle,
                        {
                          color: effectCopyColor(copy.role, fill),
                          opacity: copy.alpha,
                          textAlign: align,
                          transform: [
                            { translateX: copy.dx * size },
                            { translateY: copy.dy * size },
                          ],
                        },
                      ]}>
                      {value}
                    </Text>
                  ))}
                </AnimatedReanimated.View>
              ) : (
                <>
                  {outlineWidth > 0
                    ? OUTLINE_OFFSETS.map(([dx, dy]) => (
                        <Text
                          key={`${dx}:${dy}`}
                          numberOfLines={EditorMetrics.textOverlayMaxLines}
                          style={[
                            styles.text,
                            styles.outlineCopy,
                            typeStyle,
                            {
                              color: fill,
                              textAlign: align,
                              transform: [
                                { translateX: dx * outlineWidth },
                                { translateY: dy * outlineWidth },
                              ],
                            },
                          ]}>
                          {value}
                        </Text>
                      ))
                    : null}
                  {shadowed
                    ? TEXT_SHADOW_LAYERS.map(([offset, alpha]) => (
                        <Text
                          key={`ombre:${offset}`}
                          numberOfLines={EditorMetrics.textOverlayMaxLines}
                          style={[
                            styles.text,
                            styles.outlineCopy,
                            typeStyle,
                            {
                              color: `rgba(0,0,0,${alpha})`,
                              textAlign: align,
                              transform: [{ translateY: offset }],
                            },
                          ]}>
                          {value}
                        </Text>
                      ))
                    : null}
                </>
              )}

              <AnimatedText
                onPress={onPress}
                onTextLayout={handleTextLayout}
                suppressHighlighting
                numberOfLines={EditorMetrics.textOverlayMaxLines}
                style={[
                  styles.text,
                  typeStyle,
                  {
                    color: textAnim.typewriter ? 'transparent' : resolvedTextColor,
                    textAlign: align,
                    // Le style « ombre » marque davantage : ombre plus large et plus
                    // sombre ; les autres gardent la petite ombre de lisibilité.
                    textShadowOffset: {
                      width: 0,
                      height: shadowed
                        ? EditorMetrics.textStyleShadowOffset
                        : EditorMetrics.textOverlayShadowOffset,
                    },
                    textShadowRadius: shadowed
                      ? EditorMetrics.textStyleShadowRadius
                      : EditorMetrics.textOverlayShadowRadius,
                    ...(shadowed
                      ? { textShadowColor: FeedSurface.mediaTextShadowStrong }
                      : {}),
                  },
                ]}>
                {textAnim.content}
              </AnimatedText>

              {textAnim.typewriter ? (
                <TypewriterLayer
                  animatedProps={textAnim.typewriter.animatedProps}
                  style={[styles.text, typeStyle, { color: resolvedTextColor, textAlign: align }]}
                />
              ) : null}

              {effectRecipe?.sparkles ? (
                <>
                  <EffectSparkle size={size * 0.28} delayMs={0} style={[styles.sparkle, styles.sparkleTopLeft]} />
                  <EffectSparkle size={size * 0.22} delayMs={300} style={[styles.sparkle, styles.sparkleTopRight]} />
                  <EffectSparkle size={size * 0.2} delayMs={600} style={[styles.sparkle, styles.sparkleBottomRight]} />
                </>
              ) : null}
            </View>
          </AnimatedReanimated.View>
        </AnimatedReanimated.View>
      </Animated.View>
    </View>
  );
}

/** Couleur d'une copie d'effet selon son rôle (voir `edit-text-effect.ts`). */
function effectCopyColor(role: TextEffectCopyRole, fill: string): string {
  switch (role) {
    case 'contrast':
      return contrastingTextColor(fill);
    case 'shadow':
      return FeedSurface.mediaTextShadowStrong;
    case 'white':
      return FeedSurface.onMedia;
    default:
      return fill;
  }
}

/**
 * Texte d'aperçu d'une tuile du panneau Effets : les copies de la recette
 * derrière le libellé, rendues à la couleur d'aperçu du preset — l'effet se
 * choisit en le voyant, comme les tuiles d'Instagram. Même mécanique que
 * l'overlay complet, sans fond ni lignes mesurées.
 */
export function EffectText({
  text: label,
  fontSize,
  color,
  fontFamily,
  fontWeight,
  effect,
}: {
  text: string;
  fontSize: number;
  color: string;
  fontFamily?: string | null;
  fontWeight?: TextStyle['fontWeight'];
  effect: string | null;
}) {
  const recipe = textEffectRecipe(effect);
  const motion = useTextEffectMotion(recipe);
  const typeStyle = {
    fontSize,
    fontWeight,
    ...(fontFamily ? { fontFamily } : {}),
  };
  return (
    <AnimatedReanimated.View style={motion.blockStyle}>
      <View style={styles.stack}>
        {recipe ? (
          <AnimatedReanimated.View
            pointerEvents="none"
            renderToHardwareTextureAndroid
            shouldRasterizeIOS
            style={[styles.copiesLayer, motion.copiesStyle]}>
            {recipe.copies.map((copy, index) => (
              <Text
                key={index}
                numberOfLines={1}
                style={[
                  styles.text,
                  styles.outlineCopy,
                  typeStyle,
                  {
                    color: effectCopyColor(copy.role, color),
                    opacity: copy.alpha,
                    textAlign: 'center',
                    transform: [
                      { translateX: copy.dx * fontSize },
                      { translateY: copy.dy * fontSize },
                    ],
                  },
                ]}>
                {label}
              </Text>
            ))}
          </AnimatedReanimated.View>
        ) : null}
        {recipe?.sparkles ? (
          <>
            <EffectSparkle size={fontSize * 0.28} delayMs={0} style={[styles.sparkle, styles.sparkleTopLeft]} />
            <EffectSparkle size={fontSize * 0.22} delayMs={300} style={[styles.sparkle, styles.sparkleTopRight]} />
            <EffectSparkle size={fontSize * 0.2} delayMs={600} style={[styles.sparkle, styles.sparkleBottomRight]} />
          </>
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.text,
            typeStyle,
            {
              color: recipe?.mainTransparent
                ? 'transparent'
                : recipe?.coreWhite
                  ? FeedSurface.onMedia
                  : color,
              textAlign: 'center',
            },
          ]}>
          {label}
        </Text>
      </View>
    </AnimatedReanimated.View>
  );
}

/** Styles du texte incrusté : centré, blanc, ombré pour rester lisible. */
const styles = StyleSheet.create({
  root: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.three,
  },
  /** Bloc d'un fond : il colle au texte, sans déplacer son centrage. */
  block: {
    paddingHorizontal: EditorMetrics.textStyleBlockPaddingH,
    paddingVertical: EditorMetrics.textStyleBlockPaddingV,
    borderRadius: Radii.sm,
  },
  blockPlain: { backgroundColor: "transparent" },
  /**
   * Texte sélectionné : liseré blanc épais d'un pixel, posé à quelques points des
   * glyphes pour ne pas les toucher. C'est le cadre d'Instagram.
   */
  selection: {
    borderWidth: EditorMetrics.textSelectionBorderWidth,
    borderColor: FeedSurface.editorTextSelection,
    borderRadius: Radii.sm,
    paddingHorizontal: EditorMetrics.textSelectionPaddingH,
    paddingVertical: EditorMetrics.textSelectionPaddingV,
  },
  /** Le cadre qui colle au texte : les copies du contour s'y superposent. */
  stack: { alignSelf: "center" },
  /** Calque des copies d'effet : même cadre que le texte, opacité pulsée. */
  copiesLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  /** Étincelle d'effet (sparkle/twinkle) : losange blanc tournant sur place. */
  sparkle: {
    position: 'absolute',
    backgroundColor: FeedSurface.onMedia,
    borderRadius: Radii.xs,
  },
  sparkleTopLeft: { top: '-14%', left: '4%' },
  sparkleTopRight: { top: '8%', right: '2%' },
  sparkleBottomRight: { bottom: '-10%', right: '20%' },
  /** Une copie du contour : même cadre que le texte, donc même retour à la ligne. */
  outlineCopy: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    textAlignVertical: "center",
  },
  text: {
    color: FeedSurface.onMedia,
    fontWeight: "700",
    textAlign: "center",
    textShadowColor: FeedSurface.mediaTextShadow,
    textShadowOffset: {
      width: 0,
      height: EditorMetrics.textOverlayShadowOffset,
    },
    textShadowRadius: EditorMetrics.textOverlayShadowRadius,
  },
});
