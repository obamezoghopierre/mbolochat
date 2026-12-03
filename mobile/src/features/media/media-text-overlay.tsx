import { useMemo, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import type { GestureResponderHandlers, LayoutChangeEvent } from 'react-native';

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
import { textCenter, textOffset, textRotation, textTrashDragScale } from '@/features/social/create/edit-text-transform';
import { textFontById } from '@/features/social/create/text-fonts';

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
  x,
  y,
  rotation,
  selected = false,
  gestureHandlers,
  overTrash = false,
  animatedOffset = null,
  animatedScale = null,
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
   * L'élément chevauche la corbeille : il rétrécit sous le doigt, signe qu'il
   * est prêt à être supprimé si l'auteur relâche ici.
   */
  overTrash?: boolean;
  /**
   * Dimensions mesurées du bloc de texte, en points. L'éditeur s'en sert pour la
   * détection de collision : c'est la **vue** du texte qui entre dans la
   * corbeille, pas son seul centre. Absent = surface purement décorative.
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
   * Échelle animée du bloc pendant le geste (1 = taille posée) : il rétrécit sur
   * la corbeille et finit avalé au relâchement. L'opacité en découle, donc
   * l'effacement et l'amaigrissement ne peuvent pas diverger.
   */
  animatedScale?: Animated.Value | null;
  /**
   * Ouvre l'édition du texte quand on le touche. Absent = texte purement
   * décoratif (fil, aperçu) ; l'éditeur s'en sert pour rappeler la barre de
   * taille sans rouvrir le clavier.
   */
  onPress?: () => void;
}) {
  /**
   * Opacité déduite de l'échelle animée : le bloc s'efface à mesure qu'il entre
   * dans la corbeille et disparaît quand il est avalé. Une seule valeur pilote
   * les deux, donc l'effet se lit d'un seul geste. Sans geste animé (fil,
   * aperçu), on retombe sur l'opacité fixe du thème.
   */
  const animatedOpacity = useMemo(() => {
    if (!animatedScale) {
      return null;
    }
    const shrink = textTrashDragScale(EditorMetrics);
    return animatedScale.interpolate({
      inputRange: [0, shrink, 1],
      outputRange: [0, EditorMetrics.textTrashDragOpacity, 1],
      extrapolate: 'clamp',
    });
  }, [animatedScale]);

  // Dimensions de la zone média : la position du texte est une fraction de ce
  // cadre, donc le rendu doit le mesurer pour la traduire en points. Mesuré ici
  // plutôt que reçu en props : chaque surface (aperçu, fil, vignette) obtient
  // ainsi le même cadrage sans rien passer de plus.
  const [box, setBox] = useState({ width: 0, height: 0 });
  const measure = (event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    setBox((previous) =>
      previous.width === nextWidth && previous.height === nextHeight
        ? previous
        : { width: nextWidth, height: nextHeight },
    );
  };
  const value = normalizeOverlayText(text, EditorMetrics.textOverlayMaxLines);
  if (!value) {
    return null;
  }
  const size = overlayTextSize(width, EditorMetrics, scale);
  const typeface = textFontById(font);
  const fill = textColorHex(color);
  const styleKey = isKnownTextStyle(textStyle) ? textStyle : null;

  const background =
    styleKey === "background"
      ? fill
      : styleKey === "background-soft"
        ? softBackgroundColor(fill, EditorMetrics.textStyleSoftAlpha)
        : null;
  // Le contour prend la couleur choisie ; l'épaisseur suit la taille du texte.
  const outlineWidth =
    styleKey === "outline"
      ? Math.max(1, Math.round(size * EditorMetrics.textStyleOutlineRatio))
      : 0;
  // Sur un fond ou un contour uni, les lettres prennent la couleur qui s'en
  // détache : un bloc rouge porte du blanc, un bloc jaune du noir.
  const textColor =
    background !== null || outlineWidth > 0 ? contrastingTextColor(fill) : fill;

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
  const shadowed = styleKey === "shadow";

  // Le texte bouge et tourne autour du centre de son cadre : `textOffset`
  // traduit la position en fraction en points du média mesuré.
  const center = textCenter(x, y);
  const offset = textOffset(center, box.width, box.height);
  const angle = textRotation(rotation);
  // Sans geste ni `onPress`, le texte est purement décoratif : il ne doit pas
  // intercepter le doigt du fil ou de l'aperçu.
  const interactive = gestureHandlers !== undefined || onPress !== undefined;
  // Sur la corbeille, le bloc rétrécit : le geste se lit avant le relâchement.
  const dragScale = overTrash ? textTrashDragScale(EditorMetrics) : 1;
  // L'échelle animée du geste prime sur le saut d'état : celui-ci ne sert plus
  // qu'aux surfaces sans doigt.
  const blockScale = animatedScale ?? dragScale;
  const translate = animatedOffset
    ? [{ translateX: animatedOffset.x }, { translateY: animatedOffset.y }]
    : [{ translateX: offset.x }, { translateY: offset.y }];

  /**
   * Dimensions du bloc de texte : mesurées au rendu, remontées au parent. C'est
   * cette boîte réelle qui sert à la détection de collision avec la corbeille.
   */
  const measureText = (event: LayoutChangeEvent) => {
    const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
    onTextLayout?.({ width: nextWidth, height: nextHeight });
  };

  return (
    <View
      style={styles.root}
      pointerEvents={interactive ? 'box-none' : 'none'}
      onLayout={measure}
    >
      <Animated.View
        {...(gestureHandlers ?? {})}
        onLayout={measureText}
        style={[
          background !== null
            ? [styles.block, { backgroundColor: background }]
            : styles.blockPlain,
          // Le liseré de sélection entoure le bloc, pas chaque glyphe : le texte
          // reste lisible pendant qu'on le déplace.
          selected && styles.selection,
          {
            opacity:
              animatedOpacity ?? (overTrash ? EditorMetrics.textTrashDragOpacity : 1),
            transform: [...translate, { rotate: `${angle}deg` }, { scale: blockScale }],
          },
        ]}
      >
        {/* Le contour vit dans le même cadre que le texte : même largeur, donc
            même retour à la ligne, et les copies se posent sur les mêmes glyphes. */}
        <View style={styles.stack}>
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
                      transform: [
                        { translateX: dx * outlineWidth },
                        { translateY: dy * outlineWidth },
                      ],
                    },
                  ]}
                >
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
                      transform: [{ translateY: offset }],
                    },
                  ]}
                >
                  {value}
                </Text>
              ))
            : null}

          <Text
            onPress={onPress}
            suppressHighlighting
            numberOfLines={EditorMetrics.textOverlayMaxLines}
            style={[
              styles.text,
              typeStyle,
              {
                color: textColor,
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
            ]}
          >
            {value}
          </Text>
        </View>
      </Animated.View>
    </View>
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
