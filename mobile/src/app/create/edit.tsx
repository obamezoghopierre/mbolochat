import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect } from 'expo-router';
import {
  ChevronDown,
  Contrast,
  Crop,
  FlipHorizontal2,
  Keyboard,
  Layers,
  Menu,
  Music2,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Trash2,
  Type as TypeIcon,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Keyboard as KeyboardApi,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextLayoutEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  EditorMetrics,
  FeedSurface,
  PressOpacity,
  Radii,
  Spacing,
  Type,
} from '@/constants/theme';
import {
  ADJUSTMENT_SPECS,
  NEUTRAL_ADJUSTMENTS,
  adjustmentCount,
  type AdjustmentField,
} from '@/features/media/media-adjustments';
import { MediaFilterOverlay } from '@/features/media/media-filter';
import {
  MediaTextOverlay,
  resolveTextStyle,
} from '@/features/media/media-text-overlay';
import { TextCarouselSlide } from '@/features/social/feed/pager/text-carousel-slide';
import { TextColorPanel } from '@/features/social/create/text-color-panel';
import { TextFontGrid } from '@/features/social/create/text-font-grid';
import { TextSizeBar } from '@/features/social/create/text-size-bar';
import { MAX_OVERLAY_TEXT, clampTextScale, normalizeOverlayText, overlayTextSize } from '@/features/social/create/edit-text';
import {
  isDefaultTextColor,
  normalizeTextColor,
  textColorHex,
} from '@/features/social/create/edit-text-color';
import {
  effectiveTextAlign,
  nextTextAlign,
  nextTextStyle,
  textStyleLabel,
} from '@/features/social/create/edit-text-style';
import {
  TEXT_CENTER_DEFAULT,
  rotationFromGesture,
  textCenter,
  textCenterFromDrag,
  textOffset,
  textRotation,
  textScaleFromPinch,
  type TextCenter,
} from '@/features/social/create/edit-text-transform';
import { TextSelectionChrome } from '@/features/social/create/text-selection-chrome';
import { isDefaultTextFont, textFontById } from '@/features/social/create/text-fonts';
import { MAX_PUBLICATION_MEDIA } from '@/features/media/mediaLimits';
import { pickLibraryMedia, type PickedAttachment } from '@/features/media/pickMedia';
import { CropFrame } from '@/features/social/create/crop-frame';
import {
  EDITOR_ASPECTS,
  cropForAspect,
  cropWindowSize,
  mediaAspect,
  rotatedSize,
  type EditorAspectKey,
} from '@/features/social/create/edit-crop';
import {
  hasEdits,
  mirrorMedia,
  patchMedia,
  pristineMedia,
  resetMedia,
  rotateMedia,
  setAdjustment,
  toMediaEdits,
  type EditedMedia,
} from '@/features/social/create/edit-state';
import { FilterStrip } from '@/features/social/create/filter-strip';
import { ValueSlider } from '@/features/social/create/value-slider';
import { fr } from '@/i18n/fr';
import {
  consumePendingCreation,
  peekEditorDraft,
  peekPendingCreation,
  setEditorDraft,
  setPendingCreation,
  type SlideRef,
} from '@/lib/pending-creation';
import {
  consumePendingTextSlide,
  setPendingTextSlide,
} from '@/lib/pending-text-slide';
import type { MediaCrop } from '@/lib/types';

/** Outils de la barre du bas qui déplient un panneau au-dessus d'elle. */
type EditorTool = 'filters' | 'crop' | 'adjust' | 'alt' | 'text';

/**
 * Aperçu d'une carte texte dans la bandelette : le rendu se fait à taille
 * carte réelle (sinon `fitFeedTypography` tombe au plancher 16 pt et le texte
 * est illisible à 44 px) puis `transform: scale` le réduit à la vignette.
 */
const TEXT_SLIDE_PREVIEW_WIDTH = 120;
const TEXT_SLIDE_PREVIEW_HEIGHT = 150;

/** Texte alternatif : même borne que le DTO serveur. */
const MAX_ALT_TEXT = 1000;
/** Titre du panneau de chaque outil, comme l'en-tête de la feuille d'IG. */
const TOOL_TITLES: Record<EditorTool, string> = {
  filters: fr.social.editToolFilter,
  crop: fr.social.editCropTitle,
  adjust: fr.social.adjustTitle,
  alt: fr.social.editAltText,
  text: fr.social.editToolText,
};

/** Libellé FR d'un réglage : `labelKey` pointe une entrée de `fr.social`. */
function adjustmentLabel(labelKey: string): string {
  return fr.social[labelKey as keyof typeof fr.social] as string;
}

/**
 * Éditeur de publication, étape 2 du flux « Créer » façon Instagram.
 *
 * **Un seul écran pour les photos et les vidéos** : le média occupe l'écran,
 * une bandelette de vignettes en bas permet de passer d'un média du carrousel
 * à l'autre, et deux onglets — « Éditer » et « Filtrer » — règlent l'aspect.
 * Les modifications sont conservées par média et rejoignent la publication
 * sous forme de composition (cadrage, rotation, texte alternatif), rejouée à
 * l'identique dans le fil.
 *
 * Ce que montre cet écran est ce qui sera publié : c'est le même cadrage en
 * fractions, la même rotation et le même filtre que ceux envoyés au serveur.
 */
export default function CreateEditScreen() {
  const insets = useSafeAreaInsets();
  /**
   * Point de départ de l'écran, lu **une seule fois** : la création en attente
   * (consommée une fois, slot libéré pour l'écran suivant) et, si ce montage est
   * en fait un remontage, le brouillon laissé par l'instance précédente.
   *
   * Deux sources, deux rôles : la création dit quels médias ont été choisis,
   * le brouillon dit ce que l'auteur en a fait (cadrage, texte, ordre, filtre).
   * Sans lui, un remontage rendait le carrousel mais reperdait les retouches.
   * Lu au rendu, donc un `useState` et non une ref : un ref ne survit pas au
   * remontage qui est justement le cas à couvrir.
   */
  const [start] = useState(() => ({
    creation: consumePendingCreation() ?? peekPendingCreation(),
    // Un brouillon vide ne doit jamais prendre la main sur la création.
    draft: (() => {
      const found = peekEditorDraft();
      return found && found.assets.length > 0 ? found : null;
    })(),
  }));
  // La carte texte sélectionnée n'est pas reprise volontairement : après un
  // remontage l'écran rouvre le média courant. La sélection est un état
  // d'interaction, pas une composition à conserver.
  const creation = start.creation;
  /**
   * Médias du carrousel : un état local, pas la liste figée du lot en attente —
   * l'éditeur y ajoute des photos (tuile « + » de la bandelette), et c'est la
   * liste finale qui doit partir en publication. Le brouillon, lui, est déjà
   * cette liste augmentée.
   */
  const [assets, setAssets] = useState<PickedAttachment[]>(
    () => start.draft?.assets ?? creation?.assets ?? [],
  );
  const [filter, setFilter] = useState<string | null>(() =>
    start.draft ? start.draft.filter : (creation?.filter ?? null),
  );
  const [filterIntensity, setFilterIntensity] = useState(
    () => start.draft?.filterIntensity ?? creation?.filterIntensity ?? 100,
  );
  const [edits, setEdits] = useState<EditedMedia[]>(() => {
    if (start.draft) {
      return start.draft.edits;
    }
    const pristine = assets.map((asset) => pristineMedia(asset.uri));
    // Découpe choisie dans `/create/trim`, avant cet écran : elle ne
    // s'applique qu'au média unique de ce lot (c'est la seule situation où
    // cet écran est atteint).
    if (creation?.videoTrim && pristine.length === 1) {
      return [
        {
          ...pristine[0]!,
          trimStartMs: creation.videoTrim.startMs,
          trimEndMs: creation.videoTrim.endMs,
        },
      ];
    }
    return pristine;
  });
  // Ordre des diapositives (médias + cartes texte) : le média n'est qu'une
  // référence par `uri`, la carte porte son contenu — jamais d'index croisé.
  const [slideOrder, setSlideOrder] = useState<SlideRef[]>(
    () =>
      start.draft?.slideOrder ??
      assets.map((asset) => ({ kind: 'media' as const, uri: asset.uri })),
  );
  /**
   * Carte texte sélectionnée dans la bandelette : `index` reste l'index des
   * MÉDIAS (`assets`/`edits` sont alignés dessus), la sélection texte vit à
   * part — la zone principale bascule sur `TextCarouselSlide` et la barre
   * d'outils média se masque, comme le fait `tool === 'text'`.
   */
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const selectedTextSlide = useMemo(
    () =>
      slideOrder.find(
        (slide): slide is Extract<SlideRef, { kind: 'text' }> =>
          slide.kind === 'text' && slide.id === selectedTextId,
      ) ?? null,
    [slideOrder, selectedTextId],
  );
  /**
   * Carte texte validée dans `/create/text-slide` : l'écran reste monté sous
   * la route poussée, donc le transfert pending est lu au retour du focus —
   * `null` si l'utilisateur a annulé, ce qui ne change rien. `id` connu =
   * édition d'une diapositive existante (remplacement), sinon ajout.
   */
  useFocusEffect(
    useCallback(() => {
      const pending = consumePendingTextSlide();
      if (!pending) {
        return;
      }
      setSlideOrder((previous) => {
        if (
          pending.id &&
          previous.some((slide) => slide.kind === 'text' && slide.id === pending.id)
        ) {
          return previous.map((slide) =>
            slide.kind === 'text' && slide.id === pending.id
              ? { ...slide, content: pending.content }
              : slide,
          );
        }
        return [
          ...previous,
          {
            kind: 'text' as const,
            id:
              pending.id ??
              `text-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            content: pending.content,
          },
        ];
      });
      setSelectedTextId(pending.id);
    }, []),
  );
  const [index, setIndex] = useState(() => start.draft?.index ?? 0);
  /**
   * Brouillon de session : reflète l'état courant pour qu'un remontage
   * (Fast Refresh, restauration de route) retrouve les retouches. Écrit dans un
   * effet, **sans `setState`** : l'appel n'assigne qu'une variable de module, il
   * ne re-rend aucun composant — d'où l'absence de debounce, alors même qu'il
   * part à chaque frappe.
   */
  useEffect(() => {
    if (assets.length === 0) {
      return;
    }
    setEditorDraft({ assets, edits, slideOrder, index, filter, filterIntensity });
  }, [assets, edits, slideOrder, index, filter, filterIntensity]);
  /**
   * Position de la diapositive affichée dans `slideOrder` : la carte texte
   * sélectionnée, sinon le média courant — pour le compteur `x / n`.
   */
  const currentSlidePosition = useMemo(() => {
    if (selectedTextId) {
      return slideOrder.findIndex(
        (slide) => slide.kind === 'text' && slide.id === selectedTextId,
      );
    }
    const currentUri = assets[index]?.uri;
    return slideOrder.findIndex(
      (slide) => slide.kind === 'media' && slide.uri === currentUri,
    );
  }, [selectedTextId, slideOrder, assets, index]);
  /**
   * Outil ouvert au-dessus de la barre du bas : un seul à la fois, comme les
   * panneaux d'Instagram. `null` = aucun panneau, le média garde toute la place.
   */
  const [tool, setTool] = useState<EditorTool | null>(null);
  const [aspect, setAspect] = useState<EditorAspectKey>('original');
  const [area, setArea] = useState({ width: 0, height: 0 });

  /**
   * Hauteur du clavier à l'écran. Le système ne redimensionne pas toujours la
   * fenêtre (Waydroid et certaines surcouches dessinent le clavier par-dessus) :
   * on mesure donc nous-mêmes pour que le tiroir Texte reste posé AU-DESSUS du
   * clavier au lieu de disparaître dessous.
   */
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  /**
   * Vrai pendant que l'auteur tape : le clavier est ouvert, donc la barre de
   * taille s'effface (elle ne doit pas gêner la lecture du texte). Elle revient
   * dès que le clavier se referme, ou quand on retouche le texte sur l'image.
   */
  const [editingText, setEditingText] = useState(false);
  /**
   * Texte sélectionné sur l'image : il porte alors son liseré blanc et les deux
   * guides bleus. Un seul texte à la fois, comme sur Instagram.
   */
  const [textSelected, setTextSelected] = useState(false);
  /**
   * Section ouverte dans le tiroir Texte : le clavier (écrire) ou la grille de
   * polices (habiller). Une seule à la fois, comme les cinq actions d'IG.
   */
  const [textSection, setTextSection] = useState<'keyboard' | 'fonts' | 'color'>('keyboard');
  useEffect(() => {
    const shown = KeyboardApi.addListener('keyboardDidShow', (event) => {
      /**
       * Hauteur réellement occupée par le clavier. `height` la minore sur
       * Android (barre de suggestions exclue) : mesuré sur l'appareil 299 px
       * pour 353 px affichés, soit 54 px de panneau caché. `screenY` est le
       * haut exact du clavier, donc la hauteur visible se déduit de la
       * fenêtre. `Keyboard.metrics()` n'est pas une option : il jette dans ce
       * build (`Cannot read property '_currentlyShowing' of undefined`).
       */
      const { screenY, height } = event.endCoordinates;
      setKeyboardHeight(
        typeof screenY === 'number' && screenY > 0
          ? Math.round(Dimensions.get('window').height - screenY)
          : height,
      );
    });
    const hidden = KeyboardApi.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
      // Clavier fermé (retour système, « Terminé ») : on rend la barre de taille.
      setEditingText(false);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  /** Ferme le panneau courant : action immédiate, outil re-tapé, « Terminé ». */
  const closeTool = useCallback(() => setTool(null), []);

  /**
   * Saisie du texte incrusté : la référence sert au bouton « Clavier », qui
   * ramène le clavier sur le texte déjà posé s'il a été refermé.
   */
  const textInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  /**
   * Ouvre l'écriture du texte : clavier + panneau. Le champ n'est monté qu'à ce
   * moment-là (hors écriture c'est l'aperçu stylé qui occupe l'image) : c'est
   * l'effet ci-dessous qui lui rend le focus une fois posé, sinon la référence
   * serait encore vide.
   *
   * Appelée par le second tap sur un texte déjà sélectionné — y compris « au
   * repos » (`tool === null`), où `openTool` basculerait : on fixe donc `'text'`
   * directement plutôt que de passer par le toggle.
   */
  const focusText = useCallback(() => {
    setEditingText(true);
    setTool('text');
    // Focus redemandé à chaque appui : si le champ est déjà monté et focalisé,
    // c'est un no-op sans risque, et l'effet ci-dessous garde le premier
    // montage. Mesuré sur l'appareil : ce no-op ne rouvre pas le clavier quand
    // Android garde le focus sans avoir l'IME affiché (voir le suivi).
    textInputRef.current?.focus();
  }, []);
  useEffect(() => {
    if (editingText) {
      textInputRef.current?.focus();
    }
  }, [editingText]);

  /** « Filtres », « Recadrer »… : bascule — re-taper l'outil referme son panneau. */
  const openTool = useCallback(
    (next: EditorTool) => {
      // Ouvrir un autre outil désélectionne le texte : le chrome ne concerne
      // que l'édition texte et l'état « au repos ». Ni 'text' ni le retour à
      // `null` ne désélectionnent.
      if (textSelected && next !== 'text' && next !== null) {
        setTextSelected(false);
      }
      setTool((current) => (current === next ? null : next));
    },
    [textSelected],
  );

  /** Sélecteur déjà ouvert : on n'en empile pas un second. */
  const [addingMedia, setAddingMedia] = useState(false);

  /**
   * « + » de la bandelette : va chercher d'autres photos/vidéos dans la galerie
   * et les accole au carrousel. Mêmes filtres de médias et mêmes refus que
   * l'écran de sélection, pour que les deux entrées ne divergent pas.
   */
  const addMedia = useCallback(async () => {
    const remaining = MAX_PUBLICATION_MEDIA - slideOrder.length;
    if (addingMedia || remaining <= 0) {
      return;
    }
    setAddingMedia(true);
    try {
      const result = await pickLibraryMedia(remaining);
      if (!result) {
        return;
      }
      const files = result.files.filter(
        (asset) => asset.kind === 'image' || asset.kind === 'video',
      );
      if (files.length === 0) {
        Alert.alert(
          fr.social.createMediaErrorTitle,
          result.rejected[0]?.reason ?? fr.social.createMediaErrorBody,
        );
        return;
      }
      if (result.rejected.length > 0) {
        Alert.alert(fr.social.createMediaErrorTitle, result.rejected[0].reason);
      }
      setAssets((previous) => [...previous, ...files]);
      // Les compositions sont alignées sur `assets` par index : les médias
      // ajoutés arrivent intacts, dans l'ordre de sélection.
      setEdits((previous) => [
        ...previous,
        ...files.map((file) => pristineMedia(file.uri)),
      ]);
      setSlideOrder((previous) => [
        ...previous,
        ...files.map((file) => ({ kind: 'media' as const, uri: file.uri })),
      ]);
    } catch {
      Alert.alert(fr.social.createPublishErrorTitle, fr.social.createPublishError);
    } finally {
      setAddingMedia(false);
    }
  }, [addingMedia, slideOrder.length]);
  /**
   * Dimensions natives par média, renseignées par l'éditeur de cadrage. Un
   * état, pas une ref : la fenêtre de cadrage en dépend au rendu, et lire une
   * ref pendant le rendu empêcherait React de la voir changer.
   */
  const [naturalSizes, setNaturalSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});

  // Sans média en attente, cet écran n'a rien à montrer : retour au flux.
  useEffect(() => {
    if (assets.length === 0) {
      router.replace('/create');
    }
  }, [assets.length]);

  const current = assets[index];
  const currentEdit = edits[index] ?? (current ? pristineMedia(current.uri) : null);
  /** Police du texte en cours : famille chargée (ou système) et graisse à demander. */
  const textTypeface = textFontById(currentEdit?.textFont);

  /** Le texte tapé s'applique en direct : ce que montre l'image sera publié. */
  const updateText = useCallback(
    (value: string) => {
      if (!current) {
        return;
      }
      const wasEmpty = !currentEdit?.text;
      const isEmpty = !value;
      setEdits((previous) =>
        patchMedia(previous, current.uri, {
          text: value.length > 0 ? value : null,
          // Un texte naît en haut-centre, comme sur Instagram : la position
          // est posée une fois, à la première frappe — jamais réécrite ensuite,
          // sinon on écraserait le déplacement de l'auteur à chaque touche.
          ...(wasEmpty && !isEmpty ? { textX: 0.5, textY: 0.25 } : {}),
          // Tout effacé : la prochaine frappe repartira proprement en haut,
          // pas sur l'ancienne position.
          ...(!wasEmpty && isEmpty ? { textX: null, textY: null } : {}),
        }),
      );
    },
    [current, currentEdit],
  );

  /**
   * « Terminé » de l'outil Texte : le clavier se referme, le texte reste sur le
   * média et l'éditeur reprend sa disposition normale. C'est le geste d'IG —
   * on ne valide pas le texte, on le pose.
   *
   * C'est aussi le moment du nettoyage (lignes de bord, espaces de fin de ligne) :
   * le texte posé est alors exactement ce que le serveur stockera et que le fil
   * redessinera.
   */
  const finishText = useCallback(() => {
    KeyboardApi.dismiss();
    setEditingText(false);
    // « Terminé » referme le tiroir : le chrome de sélection s'en va avec lui.
    setTextSelected(false);
    setTool(null);
    if (!current) {
      return;
    }
    const clean = normalizeOverlayText(
      currentEdit.text,
      EditorMetrics.textOverlayMaxLines,
    );
    if (clean !== currentEdit.text) {
      setEdits((previous) => patchMedia(previous, current.uri, { text: clean }));
    }
  }, [current, currentEdit]);

  /**
   * Position du texte sur l'image : le doigt l'écrit en fractions du média, pas
   * en points — le même texte retombe donc au même endroit dans l'aperçu, dans le
   * fil et sur une vignette. Les bornes viennent de `edit-text-transform`.
   */
  const updateTextCenter = useCallback(
    (center: TextCenter) => {
      if (!current) {
        return;
      }
      setEdits((previous) =>
        patchMedia(previous, current.uri, { textX: center.x, textY: center.y }),
      );
    },
    [current],
  );

  /** Rotation du texte, en degrés, déjà bornée et arrondie par les règles pures. */
  const updateTextRotation = useCallback(
    (next: number) => {
      if (!current) {
        return;
      }
      setEdits((previous) =>
        patchMedia(previous, current.uri, { textRotation: next }),
      );
    },
    [current],
  );

  /**
   * Corbeille : le texte seul s'en va, avec ce qui l'habillait. Le cadrage, la
   * rotation du média et les réglages restent — jeter un texte n'est pas jeter la
   * composition.
   */
  const removeText = useCallback(() => {
    KeyboardApi.dismiss();
    setEditingText(false);
    setTextSelected(false);
    if (!current) {
      return;
    }
    setEdits((previous) =>
      patchMedia(previous, current.uri, {
        text: null,
        textScale: null,
        textFont: null,
        textColor: null,
        textStyle: null,
        textAlign: null,
        textX: null,
        textY: null,
        textRotation: null,
      }),
    );
  }, [current]);

  /**
   * Barre de taille : l'aperçu suit le doigt, la valeur reste bornée et
   * arrondie au millième (ce que la base stocke).
   *
   * Déclarée avant les gestes du texte, qui la pilotent au pincement.
   */
  const updateTextScale = useCallback(
    (next: number) => {
      if (!current) {
        return;
      }
      setEdits((previous) =>
        patchMedia(previous, current.uri, {
          textScale: clampTextScale(next, EditorMetrics),
        }),
      );
    },
    [current],
  );

  /**
   * État courant du geste, lu par le PanResponder.
   *
   * Une ref et non une fermeture : le responder est créé une fois, pour ne pas
   * perdre le doigt en cours de geste quand un réglage change. L'effet la remet à
   * jour après chaque rendu, donc elle est exacte au moment où le doigt se pose.
   */
  const textGestureState = useRef<{
    center: TextCenter;
    scale: number;
    rotation: number;
    width: number;
    height: number;
    hasText: boolean;
    selected: boolean;
  }>({
    center: { x: TEXT_CENTER_DEFAULT, y: TEXT_CENTER_DEFAULT },
    scale: EditorMetrics.textOverlayRatio,
    rotation: 0,
    width: 0,
    height: 0,
    hasText: false,
    selected: false,
  });
  useEffect(() => {
    textGestureState.current = {
      center: textCenter(currentEdit?.textX, currentEdit?.textY),
      scale: clampTextScale(
        currentEdit?.textScale ?? EditorMetrics.textOverlayRatio,
        EditorMetrics,
      ),
      rotation: textRotation(currentEdit?.textRotation),
      width: area.width,
      height: area.height,
      hasText: (currentEdit?.text ?? '').length > 0,
      selected: textSelected,
    };
  });

  /**
   * Position affichée du bloc de texte pendant le geste, en points, pilotée
   * directement par le doigt.
   *
   * C'est `Animated` et non un état React : le bloc suit la main à la fréquence
   * de l'écran, sur le fil natif, sans refaire rendre le média. La position
   * persistée (`textX`/`textY`) n'est écrite qu'au relâchement, où elle vaut
   * exactement ce que l'animé affiche — le bloc ne bouge donc jamais d'un pixel
   * au moment du relâchement, et un seul rendu paie tout le geste.
   */
  // `useMemo` et non `useRef` : les règles React Compiler interdisent de lire
  // `.current` pendant le rendu, et la valeur ne change jamais.
  const textDragX = useMemo(() => new Animated.Value(0), []);
  const textDragY = useMemo(() => new Animated.Value(0), []);
  /**
   * L'offset animé suit la position posée : au chargement d'un média, après une
   * réinitialisation ou juste après un relâchement (qui écrit la même valeur),
   * le bloc se dessine exactement là où la composition le dit.
   */
  useEffect(() => {
    const point = textOffset(
      textCenter(currentEdit?.textX, currentEdit?.textY),
      area.width,
      area.height,
    );
    textDragX.setValue(point.x);
    textDragY.setValue(point.y);
  }, [
    area.height,
    area.width,
    currentEdit?.textX,
    currentEdit?.textY,
    textDragX,
    textDragY,
  ]);

  /**
   * Dimensions mesurées du bloc de texte, en points. Remontées par l'aperçu à
   * chaque rendu : la collision avec la corbeille se calcule sur cette boîte
   * réelle, donc un texte large et un texte court ne se jettent pas pareil.
   */
  const textBlockSize = useRef({ width: 0, height: 0 });
  const rememberTextBlock = useCallback((size: { width: number; height: number }) => {
    textBlockSize.current = size;
  }, []);

  /**
   * Bloc de texte tapé, mesuré par le `Text` miroir invisible : `TextInput`
   * n'a pas de `onTextLayout`, et `onContentSizeChange` rend sur Android la
   * largeur de la boîte (pas celle du texte) avec le padding déjà inclus.
   * Les lignes du miroir donnent le vrai rectangle du texte, dans le repère
   * du miroir — `x` est la position de la première ligne, pas toujours 0.
   */
  const [textInputContentSize, setTextInputContentSize] = useState<{
    x: number;
    width: number;
    height: number;
  } | null>(null);
  const handleTextInputLayout = useCallback((event: TextLayoutEvent) => {
    const lines = event.nativeEvent.lines;
    if (lines.length === 0) {
      setTextInputContentSize((previous) => (previous === null ? previous : null));
      return;
    }
    const minX = Math.min(...lines.map((line) => line.x));
    const maxRight = Math.max(...lines.map((line) => line.x + line.width));
    const minY = Math.min(...lines.map((line) => line.y));
    const maxBottom = Math.max(...lines.map((line) => line.y + line.height));
    const block = {
      x: minX,
      width: maxRight - minX,
      height: maxBottom - minY,
    };
    setTextInputContentSize((previous) =>
      previous &&
      previous.x === block.x &&
      previous.width === block.width &&
      previous.height === block.height
        ? previous
        : block,
    );
  }, []);

  /** Le geste en cours : origine, mode, et dernier centre connu. */
  const activeTextGesture = useRef<{
    center: TextCenter;
    scale: number;
    rotation: number;
    moved: boolean;
    wasSelected: boolean;
    mode: 'drag' | 'pinch';
    pinchDistance: number;
    pinchAngle: number;
    lastCenter: TextCenter;
  } | null>(null);
  /** Un rendu par image au plus : le doigt suit, React respire. */
  const animationFrame = useRef<number | null>(null);
  const scheduleFrame = useCallback((run: () => void) => {
    if (animationFrame.current !== null) {
      return;
    }
    animationFrame.current = requestAnimationFrame(() => {
      animationFrame.current = null;
      run();
    });
  }, []);
  useEffect(
    () => () => {
      if (animationFrame.current !== null) {
        cancelAnimationFrame(animationFrame.current);
        animationFrame.current = null;
      }
    },
    [],
  );

  /**
   * Gestes du texte sur l'image, façon Instagram : un doigt déplace, deux doigts
   * agrandissent et tournent, et relâcher sur la corbeille supprime.
   *
   * Le responder ne décide rien : il remonte des deltas aux règles pures, qui
   * bornent. C'est ce qui garde le geste testable sous Node et le rendu identique
   * à l'aperçu et au fil. Un appui sans mouvement rouvre l'écriture quand le
   * texte est déjà sélectionné ; sinon il le sélectionne (fait dès le contact).
   */
  const textResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => textGestureState.current.hasText,
        // Capture : le texte est un `Text` avec `onPress`, qui prendrait le doigt
        // avant son parent. On veut l'inverse — le bloc de texte capte le geste
        // dès le contact, puis décide lui-même ce qu'un appui veut dire.
        onStartShouldSetPanResponderCapture: () => textGestureState.current.hasText,
        onMoveShouldSetPanResponder: () => textGestureState.current.hasText,
        // Le doigt appartient au texte jusqu'au bout : la barre de taille et le
        // média ne doivent pas lui voler le geste.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (event) => {
          const state = textGestureState.current;
          const touches = event.nativeEvent.touches;
          activeTextGesture.current = {
            center: state.center,
            scale: state.scale,
            rotation: state.rotation,
            moved: false,
            wasSelected: state.selected,
            mode: touches.length >= 2 ? 'pinch' : 'drag',
            pinchDistance: 0,
            pinchAngle: 0,
            lastCenter: state.center,
          };
          // Le bloc part de la position posée : on recale l'animé au cas où un
          // rendu l'aurait laissé en arrière, puis il n'écoute plus que le doigt.
          const point = textOffset(state.center, state.width, state.height);
          textDragX.setValue(point.x);
          textDragY.setValue(point.y);
          if (!state.selected) {
            setTextSelected(true);
          }
        },
        onPanResponderMove: (event, gestureState) => {
          const active = activeTextGesture.current;
          if (!active) {
            return;
          }
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const [first, second] = touches;
            const distance = Math.max(
              1,
              Math.hypot(second.pageX - first.pageX, second.pageY - first.pageY),
            );
            const angle =
              (Math.atan2(second.pageY - first.pageY, second.pageX - first.pageX) * 180) /
              Math.PI;
            if (active.mode !== 'pinch') {
              // Deux doigts viennent d'arriver : on repart de la distance de
              // maintenant, sinon le texte sauterait d'un coup.
              active.mode = 'pinch';
              active.pinchDistance = distance;
              active.pinchAngle = angle;
              active.scale = textGestureState.current.scale;
              active.rotation = textGestureState.current.rotation;
              return;
            }
            const factor = distance / active.pinchDistance;
            const nextScale = textScaleFromPinch(active.scale, factor, EditorMetrics);
            const nextRotation = rotationFromGesture(
              active.rotation,
              angle - active.pinchAngle,
            );
            active.moved = true;
            scheduleFrame(() => {
              updateTextScale(nextScale);
              updateTextRotation(nextRotation);
            });
            return;
          }
          // Un pincement ne redevient pas un glissement quand un doigt se lève :
          // le texte resterait collé au dernier doigt, sans que personne l'ait
          // demandé.
          if (active.mode === 'pinch') {
            return;
          }
          if (Math.abs(gestureState.dx) + Math.abs(gestureState.dy) > 4) {
            active.moved = true;
          }
          const gestureSize = textGestureState.current;
          const nextCenter = textCenterFromDrag(
            active.center,
            gestureState.dx,
            gestureState.dy,
            gestureSize.width,
            gestureSize.height,
            textBlockSize.current.width > 0 && textBlockSize.current.height > 0
              ? textBlockSize.current
              : undefined,
          );
          active.lastCenter = nextCenter;
          // Le bloc suit le doigt **directement sur le fil natif** : aucun rendu
          // React ne s'intercale entre le doigt et l'image, donc le geste reste
          // à la fréquence de l'écran même quand le média porte un filtre.
          textDragX.setValue(
            (nextCenter.x - TEXT_CENTER_DEFAULT) * gestureSize.width,
          );
          textDragY.setValue(
            (nextCenter.y - TEXT_CENTER_DEFAULT) * gestureSize.height,
          );
        },
        onPanResponderRelease: () => {
          const active = activeTextGesture.current;
          activeTextGesture.current = null;
          if (!active) {
            return;
          }
          // La position n'a pas été écrite pendant le geste : on la pose
          // maintenant, une seule fois. L'animé affiche déjà exactement ce
          // centre, donc rien ne saute — c'est la composition qui rattrape.
          updateTextCenter(active.lastCenter);
          if (!active.moved && active.wasSelected) {
            // Un appui, pas un geste : sur un texte déjà sélectionné, il rouvre
            // l'écriture — c'est le geste d'Instagram.
            focusText();
          }
        },
        onPanResponderTerminate: () => {
          const active = activeTextGesture.current;
          activeTextGesture.current = null;
          if (active) {
            // Le geste est confisqué : le bloc reste là où le doigt l'a laissé.
            updateTextCenter(active.lastCenter);
          }
        },
      }),
    [
      focusText,
      scheduleFrame,
      textDragX,
      textDragY,
      updateTextCenter,
      updateTextRotation,
      updateTextScale,
    ],
  );

  /**
   * Choix d'une police : elle s'applique tout de suite au texte déjà posé, et
   * le panneau reste ouvert pour en essayer une autre dans la foulée.
   *
   * La police par défaut n'est pas stockée : c'est le rendu d'origine, pas un
   * choix, et l'envoyer ferait croire à une modification du média.
   */
  const updateTextFont = useCallback(
    (id: string) => {
      if (!current) {
        return;
      }
      setEdits((previous) =>
        patchMedia(previous, current.uri, {
          textFont: isDefaultTextFont(id) ? null : id,
        }),
      );
    },
    [current],
  );

  /**
   * Couleur du texte : chaque mouvement de curseur arrive déjà borné et
   * rythmé par le panneau. Le blanc n'est pas stocké — c'est le rendu
   * d'origine, pas un choix.
   */
  const updateTextColor = useCallback(
    (hex: string) => {
      if (!current) {
        return;
      }
      const next = normalizeTextColor(hex);
      setEdits((previous) =>
        patchMedia(previous, current.uri, {
          textColor: next === null || isDefaultTextColor(next) ? null : next,
        }),
      );
    },
    [current],
  );

  /**
   * Bouton « A » : il n'ouvre pas de menu, il fait avancer le style d'un cran.
   * Le dernier ramène au texte nu, donc cinq appuis bouclent le cycle.
   */
  const cycleTextStyle = useCallback(() => {
    if (!current) {
      return;
    }
    // Le clavier se referme : on juge le style sur l'image, pas sous un clavier.
    KeyboardApi.dismiss();
    // Le champ de saisie ne sait pas dessiner fond/contour/ombre : on le démonte
    // tout de suite pour que l'aperçu stylé soit visible sans attendre
    // `keyboardDidHide`, qui tarde ou ne vient pas toujours sur Android.
    setEditingText(false);
    setTextSection('keyboard');
    setEdits((previous) =>
      patchMedia(previous, current.uri, {
        textStyle: nextTextStyle(currentEdit?.textStyle),
      }),
    );
  }, [current, currentEdit]);

  /**
   * Bouton d'alignement : gauche → centre → droite → gauche. `center` vaut
   * `null` — l'absence de choix, que le serveur et le modèle traitent comme
   * le rendu d'origine. L'icône reflète l'alignement courant.
   */
  const cycleTextAlign = useCallback(() => {
    if (!current) {
      return;
    }
    // Le TextInput applique `textAlign` dans son propre style : pas besoin de
    // fermer le clavier ni de basculer vers l'overlay, contrairement à
    // cycleTextStyle (contour/ombre non rendables par le champ natif).
    setEdits((previous) =>
      patchMedia(previous, current.uri, {
        textAlign: nextTextAlign(currentEdit?.textAlign),
      }),
    );
  }, [current, currentEdit]);

  const goNext = useCallback(() => {
    if (!creation || assets.length === 0) {
      return;
    }
    const mediaEdits = toMediaEdits(edits);
    // Le protocole `mediaSlides` ne part que s'il y a une carte texte : un
    // carrousel 100 % média garde `assetIds`/`mediaEdits`, inchangé.
    const hasTextSlides = slideOrder.some((slide) => slide.kind === 'text');
    setPendingCreation({
      ...creation,
      // La liste peut avoir grandi dans l'éditeur (tuile « + ») : c'est elle qui
      // fait foi, pas celle du lot d'origine.
      assets,
      filter,
      // L'intensité ne part qu'avec un filtre : sans lui elle n'a pas d'objet,
      // et le serveur la remettrait de toute façon à 100.
      ...(filter ? { filterIntensity } : {}),
      // La composition n'est conservée que si un média a réellement changé :
      // un simple passage par l'éditeur ne doit pas marquer la publication.
      ...(hasEdits(edits) ? { mediaEdits } : {}),
      ...(hasTextSlides ? { slides: slideOrder } : {}),
    });
    router.push('/create/preview');
  }, [assets, creation, edits, filter, filterIntensity, slideOrder]);

  /**
   * Retire une diapositive de la bandelette (croix en surimpression, comme les
   * pages du compositeur texte). Un média retire aussi son entrée dans
   * `assets`/`edits` — alignés par index ; une carte texte vit entièrement dans
   * `slideOrder`. La dernière diapositive ne part pas : le carrousel ne peut
   * pas être vide (l'API exige au moins un média de toute façon).
   */
  const removeSlide = useCallback(
    (slide: SlideRef) => {
      if (slideOrder.length <= 1) {
        return;
      }
      if (slide.kind === 'text') {
        setSlideOrder((previous) =>
          previous.filter(
            (entry) => !(entry.kind === 'text' && entry.id === slide.id),
          ),
        );
        if (selectedTextId === slide.id) {
          setSelectedTextId(null);
        }
        return;
      }
      const assetIndex = assets.findIndex((asset) => asset.uri === slide.uri);
      if (assetIndex === -1) {
        return;
      }
      setSlideOrder((previous) =>
        previous.filter(
          (entry) => !(entry.kind === 'media' && entry.uri === slide.uri),
        ),
      );
      setAssets((previous) => previous.filter((_, i) => i !== assetIndex));
      setEdits((previous) => previous.filter((_, i) => i !== assetIndex));
      // L'index reste dans les bornes : on recule d'un cran si besoin, jamais
      // au-delà de la nouvelle fin.
      setIndex((previous) =>
        Math.max(0, Math.min(previous, assets.length - 2)),
      );
    },
    [slideOrder.length, assets, selectedTextId],
  );
  const updateCrop = useCallback(
    (crop: MediaCrop) => {
      if (!current) {
        return;
      }
      setEdits((previous) => patchMedia(previous, current.uri, { crop }));
    },
    [current],
  );

  const rotate = useCallback(() => {
    closeTool();
    if (!currentEdit || !current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? rotateMedia(entry) : entry)),
    );
  }, [closeTool, current, currentEdit]);

  const mirror = useCallback(() => {
    closeTool();
    if (!current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? mirrorMedia(entry) : entry)),
    );
  }, [closeTool, current]);

  const reset = useCallback(() => {
    closeTool();
    if (!current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? resetMedia(entry) : entry)),
    );
    setAspect('original');
  }, [closeTool, current]);

  const adjust = useCallback(
    (key: AdjustmentField, value: number) => {
      if (!current) {
        return;
      }
      setEdits((previous) =>
        previous.map((entry) =>
          entry.assetId === current.uri ? setAdjustment(entry, key, value) : entry,
        ),
      );
    },
    [current],
  );
  const applyAspect = useCallback(
    (key: EditorAspectKey) => {
      setAspect(key);
      if (!current) {
        return;
      }
      const spec = EDITOR_ASPECTS.find((entry) => entry.key === key);
      const size = naturalSizes[current.uri];
      if (!spec || !size) {
        return;
      }
      // « Original » = le média entier : sans cela, le bouton ne ferait rien
      // après un passage en carré, alors que c'est justement le retour attendu.
      if (spec.ratio === null) {
        setEdits((previous) => patchMedia(previous, current.uri, { crop: null }));
        return;
      }
      // Vidéo pas encore mesurée ou dimensions inconnues : on ne touche pas au
      // cadrage, le choix de format ne ferait que produire un ratio faux.
      // Le cadrage vit dans l'espace **tourné** : un média à 90° échange ses
      // dimensions avant de calculer le plus grand rectangle du ratio voulu.
      const turned = rotatedSize(size.width, size.height, currentEdit?.rotation ?? 0);
      const crop = cropForAspect(
        currentEdit?.crop ?? null,
        turned.width,
        turned.height,
        spec.ratio,
      );
      setEdits((previous) => patchMedia(previous, current.uri, { crop }));
    },
    [current, currentEdit, naturalSizes],
  );

  const onNaturalSize = useCallback(
    (width: number, height: number) => {
      if (!current) {
        return;
      }
      const uri = current.uri;
      setNaturalSizes((previous) => {
        const known = previous[uri];
        if (known && known.width === width && known.height === height) {
          return previous;
        }
        return { ...previous, [uri]: { width, height } };
      });
    },
    [current],
  );

  const window = useMemo(() => {
    // `mediaArea` est déjà la zone laissée libre par la bandelette, les outils
    // et la barre d'onglets : rien à retrancher une seconde fois, sinon le média
    // s'affiche nettement plus petit que la place disponible.
    const availableHeight = area.height;
    const size = naturalSizes[current?.uri ?? ''];
    if (!size || !currentEdit) {
      return cropWindowSize(1, area.width, availableHeight);
    }
    // Ratio du cadrage dans l'espace tourné : c'est exactement celui que
    // `MediaFrame` rendra dans le fil, donc la fenêtre de l'éditeur et la
    // publication ne peuvent pas diverger.
    const ratio = mediaAspect(
      currentEdit.crop,
      currentEdit.rotation,
      size.width,
      size.height,
    );
    if (ratio === null) {
      return cropWindowSize(1, area.width, availableHeight);
    }
    return cropWindowSize(
      Math.min(EditorMetrics.maxAspect, Math.max(EditorMetrics.minAspect, ratio)),
      area.width,
      availableHeight,
    );
    // `naturalSizes` force le recalcul une fois les dimensions natives connues.
  }, [area.height, area.width, current?.uri, currentEdit, naturalSizes]);

  const openCrop = useCallback(() => openTool('crop'), [openTool]);
  /**
   * Deux entrées dans l'outil Texte :
   *
   * - « Aa » de la barre d'outils : on vient écrire, le clavier s'ouvre et la
   *   barre de taille s'efface ;
   * - toucher le texte déjà posé : on vient régler sa taille, le clavier reste
   *   fermé et la barre verticale est là. C'est le geste d'Instagram — on
   *   retouche le texte qu'on voit, sans rouvrir le clavier.
   */
  const openText = useCallback(() => {
    setEditingText(true);
    setTextSection('keyboard');
    openTool('text');
  }, [openTool]);
  const openTextSize = useCallback(() => {
    setEditingText(false);
    openTool('text');
  }, [openTool]);
  const openFilters = useCallback(() => openTool('filters'), [openTool]);
  const openAdjust = useCallback(() => openTool('adjust'), [openTool]);
  const openAlt = useCallback(() => openTool('alt'), [openTool]);

  /**
   * « Tout annuler » du panneau Réglages : il ne défait QUE les six curseurs.
   * Sur Instagram, ce bouton remet les réglages à zéro sans toucher au cadrage
   * ni à la rotation — le bouton « Réinitialiser » de la barre s'en charge.
   */
  const clearAdjustments = useCallback(() => {
    if (!current) {
      return;
    }
    setEdits((previous) =>
      patchMedia(previous, current.uri, { adjustments: NEUTRAL_ADJUSTMENTS }),
    );
  }, [current]);

  if (assets.length === 0 || !current || !currentEdit) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />
        <ActivityIndicator style={styles.loading} color={FeedSurface.accent} />
      </View>
    );
  }

  const altText = currentEdit.altText ?? '';
  const appliedAdjustments = adjustmentCount(currentEdit.adjustments);
  // Position et rotation posées du texte : le champ d'écriture et l'aperçu
  // stylé les partagent, donc on écrit là où le texte se trouve.
  const textPlacement = textOffset(
    textCenter(currentEdit.textX, currentEdit.textY),
    area.width,
    area.height,
  );
  const textAngle = textRotation(currentEdit.textRotation);
  // Le champ de saisie EST le seul rendu visible pendant l'écriture : il
  // porte directement la couleur et le fond résolus par la même règle que
  // l'aperçu (`resolveTextStyle`), donc ce qu'on tape est ce qu'on voit.
  const overlayFontSize = overlayTextSize(
    area.width,
    EditorMetrics,
    currentEdit.textScale,
  );
  const resolvedTextStyle = resolveTextStyle(
    currentEdit.textStyle,
    textColorHex(currentEdit.textColor),
    overlayFontSize,
  );
  // Fond « A » de la saisie : le TextInput est une boîte pleine zone, donc le
  // fond ne peut pas vivre sur lui (il remplirait tout l'écran). Ce View sans
  // texte, dimensionné par les lignes du `Text` miroir, épouse le bloc tapé.
  // Repère : le miroir commence à `Spacing.three + padH` ; ses `x` sont relatifs
  // à cette origine, et le fond ajoute `padH` de marge autour des glyphes —
  // l'origine `Spacing.three + padH + x - padH` se simplifie en `Spacing.three + x`.
  const textBgWidth =
    (textInputContentSize?.width ?? 0) + EditorMetrics.textStyleBlockPaddingH * 2;
  const textBgHeight =
    (textInputContentSize?.height ?? 0) + EditorMetrics.textStyleBlockPaddingV * 2;
  const textBgLeft = Spacing.three + (textInputContentSize?.x ?? 0);
  const textBgTop = (area.height - textBgHeight) / 2;
  const textBgAlign = effectiveTextAlign(currentEdit.textAlign);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />

      {/* Barre haute : annuler à gauche, titre au centre, « Suivant » à droite —
          seule action qui fait avancer le flux. */}
      <View style={[styles.topBar, { paddingTop: insets.top + Spacing.two }]}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={Spacing.two}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editBack}
          style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
          <Icon icon={X} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
        </Pressable>
        <ThemedText type="smallBold" style={styles.topTitle} numberOfLines={1}>
          {fr.social.editTitle}
        </ThemedText>
        <Pressable
          onPress={tool === 'text' ? finishText : goNext}
          hitSlop={Spacing.two}
          accessibilityRole="button"
          accessibilityLabel={tool === 'text' ? fr.social.editTextDone : fr.social.editNext}
          style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
          <ThemedText
            type="smallBold"
            style={tool === 'text' ? styles.textDoneLabel : styles.nextLabel}>
            {tool === 'text' ? fr.social.editTextDone : fr.social.editNext}
          </ThemedText>
        </Pressable>
      </View>

      {/* Zone du média : mesurée pour que la fenêtre de cadrage s'y inscrive. */}
      <View
        style={styles.mediaArea}
        onLayout={(event) =>
          setArea({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }>
        {window.width > 0 ? (
          <CropFrame
            asset={current}
            crop={currentEdit.crop}
            rotation={currentEdit.rotation}
            mirrored={currentEdit.mirrored}
            filterKey={filter}
            filterIntensity={filterIntensity}
            adjustments={currentEdit.adjustments}
            areaWidth={window.width}
            areaHeight={window.height}
            onCropChange={updateCrop}
            onNaturalSize={onNaturalSize}
            // Pendant l'outil Texte, le doigt travaille pour le texte (barre de
            // taille) : déplacer le cadrage au même moment serait un conflit.
            interactive={tool !== 'text'}
          />
        ) : null}

        {slideOrder.length > 1 && currentSlidePosition >= 0 ? (
          <View style={styles.counterBadge} pointerEvents="none">
            <ThemedText type="micro" style={styles.counterText}>
              {fr.social.editCounter(currentSlidePosition + 1, slideOrder.length)}
            </ThemedText>
          </View>
        ) : null}

        {/* Guides d'alignement et corbeille : au-dessus du média, sous le texte.
            Ils n'existent que pour un texte sélectionné, et le toucher du média
            les renvoie — un seul texte est sélectionné à la fois. */}
        {(tool === 'text' || tool === null) && textSelected && currentEdit.text ? (
          <>
            <TextSelectionChrome
              areaWidth={area.width}
              areaHeight={area.height}
            />
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setTextSelected(false)}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editTextDeselect}
            />
          </>
        ) : null}

        {/* Texte incrusté : pendant la saisie l'image est voilée et le texte
            s'écrit directement dessus, curseur natif compris. Hors saisie, il
            reste affiché là où l'auteur l'a posé — même composant que le fil,
            donc même taille et même position relatives — et le doigt le déplace,
            l'agrandit et le tourne. */}
        {tool === 'text' ? (
          <>
            <View style={styles.textDim} pointerEvents="none" />
            {/* Pendant l'écriture, le TextInput est le SEUL rendu du texte :
                un seul système de texte, donc pas de désynchronisation IME ni
                de caret à imiter. Il porte directement la couleur résolue par
                `resolveTextStyle` — la même règle que l'aperçu — et le fond,
                que sa boîte pleine zone ne peut pas porter, vit dans un View
                sans texte juste en dessous. Contour et ombre, que le champ
                natif ne sait pas dessiner, n'apparaissent qu'à la fermeture
                du clavier, quand l'aperçu stylé reprend la main. */}
            {editingText ? (
              <>
                {/* `TextInput` ne connaît pas `onTextLayout` : ce `Text`
                    miroir, invisible et passif (hors flux, `opacity: 0`),
                    rejoue la même largeur utile et la même typo pour mesurer
                    le bloc réellement tapé — il ne reçoit ni focus ni saisie. */}
                <Text
                  style={{
                    position: 'absolute',
                    left: Spacing.three + EditorMetrics.textStyleBlockPaddingH,
                    top: Spacing.three,
                    width:
                      area.width -
                      Spacing.three * 2 -
                      EditorMetrics.textStyleBlockPaddingH * 2,
                    fontSize: overlayFontSize,
                    lineHeight: Math.round(
                      overlayFontSize * EditorMetrics.textOverlayLineHeightRatio,
                    ),
                    fontWeight: textTypeface.weight,
                    textAlign: textBgAlign,
                    ...(textTypeface.family ? { fontFamily: textTypeface.family } : {}),
                    opacity: 0,
                  }}
                  pointerEvents="none"
                  accessible={false}
                  onTextLayout={handleTextInputLayout}>
                  {currentEdit.text ?? ''}
                </Text>
                {/* Le fond ne contient aucun texte : c'est un View de couleur
                    seule, donc aucun second système de rendu ne peut corrompre
                    la composition IME — il épouse juste le bloc mesuré. */}
                {resolvedTextStyle.background !== null && textInputContentSize ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: textBgTop,
                      left: textBgLeft,
                      width: textBgWidth,
                      height: textBgHeight,
                      backgroundColor: resolvedTextStyle.background,
                      borderRadius: Radii.sm,
                      transform: [
                        { translateX: textPlacement.x },
                        { translateY: textPlacement.y },
                        { rotate: `${textAngle}deg` },
                      ],
                    }}
                  />
                ) : null}
                <TextInput
                ref={textInputRef}
                value={currentEdit.text ?? ''}
                onChangeText={updateText}
                placeholder={fr.social.editTextPlaceholder}
                placeholderTextColor={FeedSurface.onMediaFaint}
                multiline
                maxLength={MAX_OVERLAY_TEXT}
                cursorColor={FeedSurface.accent}
                selectionColor={FeedSurface.accent}
                style={[
                  styles.textOverlayInput,
                  {
                    fontSize: overlayFontSize,
                    lineHeight: Math.round(
                      overlayFontSize * EditorMetrics.textOverlayLineHeightRatio,
                    ),
                    // Même police que le texte posé : ce qu'on tape est ce qu'on
                    // verra, sans rupture au moment de valider.
                    fontWeight: textTypeface.weight,
                    color: resolvedTextStyle.textColor,
                    // Même padding que le bloc de l'aperçu : le texte tape au
                    // même endroit dans le fond, et le retour à la ligne tombe
                    // à la même largeur des deux côtés.
                    paddingHorizontal: EditorMetrics.textStyleBlockPaddingH,
                    paddingVertical: EditorMetrics.textStyleBlockPaddingV,
                    textAlign: textBgAlign,
                    ...(textTypeface.family ? { fontFamily: textTypeface.family } : {}),
                    // Le champ suit la composition posée : on écrit là où le texte
                    // se trouve, pas à côté.
                    transform: [
                      { translateX: textPlacement.x },
                      { translateY: textPlacement.y },
                      { rotate: `${textAngle}deg` },
                    ],
                  },
                ]}
                accessibilityLabel={fr.social.editTextPlaceholder}
                />
              </>
            ) : (
              <MediaTextOverlay
                text={currentEdit.text}
                width={area.width}
                scale={currentEdit.textScale}
                font={currentEdit.textFont}
                color={currentEdit.textColor}
                textStyle={currentEdit.textStyle}
                textAlign={currentEdit.textAlign}
                x={currentEdit.textX}
                y={currentEdit.textY}
                rotation={currentEdit.textRotation}
                selected={textSelected}
                animatedOffset={{ x: textDragX, y: textDragY }}
                onTextLayout={rememberTextBlock}
                gestureHandlers={textResponder.panHandlers}
                onPress={focusText}
              />
            )}
          </>
        ) : (
          <MediaTextOverlay
            text={currentEdit.text}
            width={area.width}
            scale={currentEdit.textScale}
            font={currentEdit.textFont}
            color={currentEdit.textColor}
            textStyle={currentEdit.textStyle}
            textAlign={currentEdit.textAlign}
            x={currentEdit.textX}
            y={currentEdit.textY}
            rotation={currentEdit.textRotation}
            selected={textSelected}
            animatedOffset={{ x: textDragX, y: textDragY }}
            onTextLayout={rememberTextBlock}
            gestureHandlers={tool === null ? textResponder.panHandlers : undefined}
            onPress={openTextSize}
          />
        )}

        {/* Barre verticale de redimensionnement : contre la bordure gauche de
            la zone média. Elle reste utilisable clavier ouvert et se range
            d'elle-même après quelques secondes sans contact. */}
        {tool === 'text' ? (
          <View pointerEvents="box-none" style={styles.textSizeBar}>
            <TextSizeBar
              scale={currentEdit.textScale ?? EditorMetrics.textOverlayRatio}
              areaHeight={area.height}
              onScaleChange={updateTextScale}
            />
          </View>
        ) : null}

        {/* Carte texte sélectionnée : la zone principale montre la diapositive
            telle que le fil la rendra ; le tap rouvre le mini-éditeur pré-rempli
            (le pending porte l'id pour que le retour la REMPLACE). */}
        {selectedTextSlide ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              setPendingTextSlide({
                id: selectedTextSlide.id,
                content: selectedTextSlide.content,
              });
              router.push('/create/text-slide');
            }}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editTextSlideLabel}>
            <TextCarouselSlide
              textSlide={selectedTextSlide.content}
              width={area.width}
              height={area.height}
            />
          </Pressable>
        ) : null}
      </View>

      {/* Panneau de l'outil actif : il s'ouvre AU-DESSUS de la barre d'outils et
          pousse le média vers le haut au lieu de le recouvrir — l'auteur garde
          son image sous les yeux pendant qu'il règle. L'outil Texte a son propre
          tiroir, plus bas, posé sur le clavier. */}
      {tool && tool !== 'text' && !selectedTextId ? (
        <View
          style={[
            styles.panel,
            // Le champ « Texte alternatif » ouvre le clavier, et le panneau est
            // posé en bas de la colonne : sans cette marge, le clavier le
            // recouvre. Seul `alt` a un champ de saisie ; les autres outils de
            // ce panneau restent où ils sont quand le clavier se referme.
            tool === 'alt' ? { marginBottom: keyboardHeight } : null,
          ]}>
          <View style={styles.panelHeader}>
            <ThemedText type="smallBold" style={styles.panelTitle} numberOfLines={1}>
              {TOOL_TITLES[tool]}
            </ThemedText>
            <Pressable
              onPress={closeTool}
              hitSlop={Spacing.two}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editPanelClose}
              style={({ pressed }) => [styles.panelClose, pressed && styles.pressed]}>
              <Icon
                icon={ChevronDown}
                size={EditorMetrics.iconSize}
                color={FeedSurface.onMediaSoft}
              />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            // Le panneau ne grandit pas au-delà de sa part d'écran : au pire il
            // défile, le média reste visible au-dessus.
            style={[styles.panelBody, { maxHeight: EditorMetrics.panelMaxHeight }]}
            accessibilityLabel={TOOL_TITLES[tool]}>
            {tool === 'filters' ? (
              <FilterStrip
                value={filter}
                onChange={(key) => {
                  setFilter(key);
                  // Choisir un filtre le remet à pleine intensité : l'auteur veut
                  // voir le filtre qu'il vient de choisir, puis l'atténuer.
                  if (key) {
                    setFilterIntensity(100);
                  }
                }}
                intensity={filterIntensity}
                onIntensityChange={setFilterIntensity}
              />
            ) : null}

            {tool === 'crop' ? (
              <View>
                {/* Rotation, miroir et remise à zéro : les gestes de géométrie
                    d'Instagram vivent DANS l'outil de cadrage, pas dans la barre. */}
                <View style={styles.cropActions} accessibilityLabel={fr.social.editCropTitle}>
                  <Tool icon={RotateCw} label={fr.social.editRotate} onPress={rotate} />
                  <Tool
                    icon={FlipHorizontal2}
                    label={fr.social.editMirror}
                    onPress={mirror}
                    active={currentEdit.mirrored}
                  />
                  <Tool icon={RotateCcw} label={fr.social.editReset} onPress={reset} />
                </View>
                <View style={styles.aspectRow} accessibilityRole="radiogroup">
                {EDITOR_ASPECTS.map((spec) => {
                  const selected = aspect === spec.key;
                  const label =
                    spec.key === 'original'
                      ? fr.social.editAspectOriginal
                      : spec.key === 'square'
                        ? fr.social.editAspectSquare
                        : spec.key === 'portrait'
                          ? fr.social.editAspectPortrait
                          : fr.social.editAspectLandscape;
                  return (
                    <Pressable
                      key={spec.key}
                      onPress={() => applyAspect(spec.key)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={label}
                      style={({ pressed }) => [
                        styles.aspectChip,
                        selected && styles.aspectChipActive,
                        pressed && styles.pressed,
                      ]}>
                      <ThemedText
                        type="caption"
                        style={selected ? styles.aspectActive : styles.aspectIdle}>
                        {label}
                      </ThemedText>
                    </Pressable>
                  );
                })}
                </View>
              </View>
            ) : null}

            {tool === 'adjust'
              ? ADJUSTMENT_SPECS.map((spec) => {
                  const value = currentEdit.adjustments[spec.key];
                  return (
                    <View key={spec.key} style={styles.adjustRow}>
                      <View style={styles.adjustHeader}>
                        <ThemedText type="caption" style={styles.adjustLabel}>
                          {adjustmentLabel(spec.labelKey)}
                        </ThemedText>
                        <ThemedText type="caption" style={styles.adjustValue}>
                          {value > 0 ? `+${value}` : `${value}`}
                        </ThemedText>
                      </View>
                      <ValueSlider
                        value={value}
                        min={spec.min}
                        max={spec.max}
                        onChange={(next) => adjust(spec.key, next)}
                        accessibilityLabel={adjustmentLabel(spec.labelKey)}
                      />
                    </View>
                  );
                })
              : null}

            {tool === 'alt' ? (
              <View>
                <TextInput
                  value={altText}
                  onChangeText={(value) =>
                    setEdits((previous) => patchMedia(previous, current.uri, { altText: value }))
                  }
                  placeholder={fr.social.editAltTextPlaceholder}
                  placeholderTextColor={FeedSurface.onMediaFaint}
                  multiline
                  maxLength={MAX_ALT_TEXT}
                  style={styles.altInput}
                  accessibilityLabel={fr.social.editAltText}
                />
                <ThemedText type="micro" style={styles.altCount}>
                  {fr.social.editAltTextCount(altText.length, MAX_ALT_TEXT)}
                </ThemedText>
              </View>
            ) : null}
          </ScrollView>

          {tool === 'crop' ? (
            <Pressable
              onPress={closeTool}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editCropDone}
              style={({ pressed }) => [styles.panelAction, pressed && styles.pressed]}>
              <ThemedText type="smallBold" style={styles.panelActionLabel}>
                {fr.social.editCropDone}
              </ThemedText>
            </Pressable>
          ) : null}

          {tool === 'adjust' ? (
            <Pressable
              onPress={clearAdjustments}
              accessibilityRole="button"
              accessibilityLabel={fr.social.adjustReset}
              style={({ pressed }) => [
                styles.panelActionSecondary,
                pressed && styles.pressed,
              ]}>
              <ThemedText type="smallBold" style={styles.panelActionSecondaryLabel}>
                {fr.social.adjustReset}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Tiroir « Texte » : il remonte du bas au-dessus du clavier, fond gris
          foncé (#262626) et poignée centrée, comme la feuille de texte d'IG. Le
          média reste visible au-dessus : on écrit sur l'image, pas à côté. */}
      {tool === 'text' ? (
        <View
          style={[
            styles.textPanel,
            {
              paddingBottom: Math.max(insets.bottom, Spacing.two),
              // Le tiroir remonte avec le clavier : l'image garde sa place, le
              // panneau reste atteignable au pouce.
              marginBottom: keyboardHeight,
            },
          ]}>
          <View style={styles.textPanelHandle} pointerEvents="none" />

          <View style={styles.textPanelActions} accessibilityLabel={fr.social.editTextOptions}>
            {/* 1. Clavier : revient à l'écriture, met la grille de polices de côté. */}
            <Pressable
              onPress={() => {
                setTextSection('keyboard');
                focusText();
              }}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editTextKeyboard}
              accessibilityState={{ selected: textSection === 'keyboard' }}
              style={({ pressed }) => [
                styles.textPanelAction,
                textSection === 'keyboard' && styles.textPanelActionActive,
                pressed && styles.pressed,
              ]}>
              <Icon icon={Keyboard} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
            </Pressable>

            {/* 2. Aa : catalogue de polices. Le clavier se referme pour laisser
                la place à la grille, comme sur Instagram. */}
            <Pressable
              onPress={() => {
                KeyboardApi.dismiss();
                setTextSection('fonts');
              }}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editTextFonts}
              accessibilityState={{ selected: textSection === 'fonts' }}
              style={({ pressed }) => [
                styles.textPanelAction,
                textSection === 'fonts' && styles.textPanelActionActive,
                pressed && styles.pressed,
              ]}>
              <ThemedText type="smallBold" style={styles.textPanelGlyph}>
                Aa
              </ThemedText>
            </Pressable>

            {/* 3. Palette : couleur du texte (couleurs rapides + HSL). Le
                clavier se referme pour laisser la place aux curseurs. */}
            <Pressable
              onPress={() => {
                KeyboardApi.dismiss();
                setTextSection('color');
              }}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editTextColor}
              accessibilityState={{ selected: textSection === 'color' }}
              style={({ pressed }) => [
                styles.textPanelAction,
                textSection === 'color' && styles.textPanelActionActive,
                pressed && styles.pressed,
              ]}>
              <View style={styles.paletteDisc}>
                {FeedSurface.editorPaletteQuarters.map((color, quarter) => (
                  <View
                    key={color}
                    style={[
                      styles.paletteQuarter,
                      quarter % 2 === 0 ? styles.paletteQuarterLeft : styles.paletteQuarterRight,
                      quarter < 2 ? styles.paletteQuarterTop : styles.paletteQuarterBottom,
                      { backgroundColor: color },
                    ]}
                  />
                ))}
              </View>
            </Pressable>

            {/* 4. Carré + A : style du texte. Un appui fait avancer d'un cran
                (fond opaque → fond translucide → contour → ombre → texte nu),
                sans ouvrir de menu : on voit le résultat sur l'image. */}
            <Pressable
              onPress={cycleTextStyle}
              accessibilityRole="button"
              accessibilityLabel={`${fr.social.editTextStyle} : ${textStyleLabel(
                currentEdit.textStyle,
              )}`}
              accessibilityState={{ selected: currentEdit.textStyle !== null }}
              style={({ pressed }) => [
                styles.textPanelAction,
                currentEdit.textStyle !== null && styles.textPanelActionActive,
                pressed && styles.pressed,
              ]}>
              <View style={styles.textFrameIcon}>
                <ThemedText type="micro" style={styles.textPanelGlyph}>
                  A
                </ThemedText>
              </View>
            </Pressable>

            {/* Alignement : cycle gauche → centre → droite. L'icône change
                avec l'état courant, comme sur Instagram. */}
            <Pressable
              onPress={cycleTextAlign}
              accessibilityRole="button"
              accessibilityLabel={`${fr.social.editTextAlign} : ${
                effectiveTextAlign(currentEdit.textAlign) === 'left'
                  ? fr.social.createAlignLeft
                  : effectiveTextAlign(currentEdit.textAlign) === 'right'
                    ? fr.social.createAlignRight
                    : fr.social.createAlignCenter
              }`}
              accessibilityState={{ selected: currentEdit.textAlign !== null }}
              style={({ pressed }) => [
                styles.textPanelAction,
                currentEdit.textAlign !== null && styles.textPanelActionActive,
                pressed && styles.pressed,
              ]}>
              <View style={styles.textFrameIcon}>
                <Icon
                  icon={
                    effectiveTextAlign(currentEdit.textAlign) === 'left'
                      ? TextAlignStart
                      : effectiveTextAlign(currentEdit.textAlign) === 'right'
                        ? TextAlignEnd
                        : TextAlignCenter
                  }
                  size={EditorMetrics.iconSize}
                  color={FeedSurface.onMediaSoft}
                />
              </View>
            </Pressable>

            {/* 5. Lignes horizontales : texte alternatif du média (accessibilité),
                la seule autre option de texte qui existe aujourd'hui. */}
            <Pressable
              onPress={() => {
                // Quitter la saisie pour le texte alternatif : le clavier se
                // referme, sinon il resterait ouvert sous le panneau.
                KeyboardApi.dismiss();
                openAlt();
              }}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editAltText}
              style={({ pressed }) => [styles.textPanelAction, pressed && styles.pressed]}>
              <Icon icon={Menu} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
            </Pressable>
          </View>

          {/* Grille des polices : elle reste ouverte après un choix, pour
              comparer plusieurs polices d'affilée sur le même texte. */}
          {textSection === 'fonts' ? (
            <TextFontGrid selected={currentEdit.textFont} onSelect={updateTextFont} />
          ) : null}

          {/* Sélecteur de couleur : pastilles rapides puis trois curseurs HSL. */}
          {textSection === 'color' ? (
            <TextColorPanel color={currentEdit.textColor} onChange={updateTextColor} />
          ) : null}
        </View>
      ) : null}

      {/* Barre d'outils du bas, dans l'ordre EXACT d'Instagram, de gauche à
          droite : Audio · Texte · Superposition · Filtres · Modifier ·
          Proportions. Espacement léger et constant entre les boutons. Les outils
          qui n'ont pas encore de fonctionnalité gardent leur place, inactifs.
          Une carte texte sélectionnée n'a pas d'outils média : ils sont
          désactivés, mais la barre reste — l'outil « Supprimer » doit rester
          accessible pour retirer la carte. */}
      {/* Écart connu avec Instagram : l'outil « Découper » n'est pas encore
          présent dans cette barre. Son branchement vers /create/trim relève
          de l'étape 1.1 ; la caméra continue donc d'arriver directement ici. */}
      {tool === 'text' || tool === 'alt' ? null : (
      <View style={styles.bottomBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          // Bande à hauteur naturelle : le média garde la place libre. Sans
          // `flexGrow: 0`, la ScrollView absorbait 40 % de l'écran et la rangée
          // d'outils flottait au milieu d'une bande noire.
          style={styles.toolsScroll}
          contentContainerStyle={styles.tools}
          accessibilityLabel={fr.social.editToolsLabel}>
          {/* 1. Audio : note de musique + « + ». Fonctionnalité à venir. */}
          <Tool icon={Music2} badge label={fr.social.editToolAudio} disabled />
          {/* 2. Texte : « Aa ». Ouvre le tiroir de texte incrusté. */}
          <Tool
            glyph="Aa"
            label={fr.social.editToolText}
            onPress={openText}
            active={(currentEdit.text ?? '').trim().length > 0}
            disabled={selectedTextId !== null}
          />
          {/* 3. Superposition : carrés superposés. Fonctionnalité à venir. */}
          <Tool icon={Layers} label={fr.social.editToolLayer} disabled />
          {/* 4. Filtres : bandelette au-dessus de la barre. */}
          <Tool
            icon={Contrast}
            label={fr.social.editToolFilter}
            onPress={openFilters}
            active={tool === 'filters'}
            disabled={selectedTextId !== null}
          />
          {/* 5. Modifier : les six curseurs. */}
          <Tool
            icon={SlidersHorizontal}
            label={
              appliedAdjustments > 0
                ? fr.social.adjustCount(appliedAdjustments)
                : fr.social.editToolAdjust
            }
            onPress={openAdjust}
            active={tool === 'adjust' || appliedAdjustments > 0}
            disabled={selectedTextId !== null}
          />
          {/* 6. Proportions : cadrage, ratios, rotation et miroir. */}
          <Tool
            icon={Crop}
            label={fr.social.editToolAspect}
            onPress={openCrop}
            active={tool === 'crop'}
            disabled={selectedTextId !== null}
          />
          {/* 7. Supprimer : le texte incrusté s'il est sélectionné, sinon la
              diapositive affichée (média ou carte texte). Inactif quand il
              n'en reste qu'une — le carrousel ne peut pas être vide. */}
          <Tool
            icon={Trash2}
            label={fr.social.editToolDelete}
            onPress={() => {
              // Texte incrusté sélectionné : la corbeille ne supprime que lui.
              // Sinon, c'est la diapositive affichée (média ou carte texte).
              if (textSelected && currentEdit.text) {
                removeText();
                void Haptics.selectionAsync().catch(() => undefined);
                return;
              }
              const current = selectedTextSlide
                ? slideOrder.find(
                    (slide) =>
                      slide.kind === 'text' && slide.id === selectedTextId,
                  )
                : slideOrder.find(
                    (slide) =>
                      slide.kind === 'media' &&
                      slide.uri === assets[index]?.uri,
                  );
              if (current) {
                removeSlide(current);
                void Haptics.selectionAsync().catch(() => undefined);
              }
            }}
            disabled={
              textSelected && currentEdit.text ? false : slideOrder.length <= 1
            }
          />
        </ScrollView>
      </View>
      )}

      {/* Bandelette du carrousel : SOUS la barre d'outils, comme Instagram — la
        navigation garde le bas de l'écran, les vignettes ferment la marche.
        Une vignette par média (bordure blanche sur celui en cours) et, au
        bout, la tuile « + » qui va chercher d'autres photos. */}
      {tool === 'text' || tool === 'alt' ? null : (
      <View style={[styles.stripBar, { paddingBottom: Math.max(insets.bottom, Spacing.one) }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          // `flexGrow: 0` : une ScrollView horizontale s'étire sinon sur tout
          // l'espace libre et centrerait sa bande au milieu d'un grand vide.
          style={styles.panelScroll}
          contentContainerStyle={styles.strip}
          accessibilityLabel={fr.social.editStripLabel}>
          {slideOrder.map((slide) => {
            if (slide.kind === 'text') {
              // Vignette = vrai aperçu de la carte ; le tap la sélectionne et
              // rouvre `/create/text-slide` pré-rempli pour l'éditer.
              const thumbActive = selectedTextId === slide.id;
              return (
                <Pressable
                  key={slide.id}
                  onPress={() => setSelectedTextId(slide.id)}
                  accessibilityRole="button"
                  accessibilityLabel={fr.social.editTextSlideLabel}
                  accessibilityState={{ selected: thumbActive }}
                  style={({ pressed }) => [
                    styles.stripThumb,
                    thumbActive ? styles.stripThumbActive : styles.stripThumbIdle,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.stripTextThumb} pointerEvents="none">
                    {/* Boîte de clip à la taille finale exacte : le rognage ne
                        dépend plus de l'ancêtre (sur Android, `overflow:hidden`
                        peut se faire sur la bounding box non transformée). La
                        carte 120×150 est centrée en absolu puis scalée : son
                        centre reste celui de la vignette. */}
                    <View
                      style={{
                        width: EditorMetrics.stripThumbSize,
                        height: EditorMetrics.stripThumbSize,
                        overflow: 'hidden',
                      }}>
                      <View
                        style={{
                          position: 'absolute',
                          left:
                            -(TEXT_SLIDE_PREVIEW_WIDTH - EditorMetrics.stripThumbSize) / 2,
                          top:
                            -(TEXT_SLIDE_PREVIEW_HEIGHT - EditorMetrics.stripThumbSize) / 2,
                          width: TEXT_SLIDE_PREVIEW_WIDTH,
                          height: TEXT_SLIDE_PREVIEW_HEIGHT,
                          transform: [
                            {
                              scale:
                                EditorMetrics.stripThumbSize / TEXT_SLIDE_PREVIEW_WIDTH,
                            },
                          ],
                        }}>
                        <TextCarouselSlide
                          textSlide={slide.content}
                          width={TEXT_SLIDE_PREVIEW_WIDTH}
                          height={TEXT_SLIDE_PREVIEW_HEIGHT}
                        />
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            }
            const assetIndex = assets.findIndex((asset) => asset.uri === slide.uri);
            const asset = assets[assetIndex];
            if (!asset) {
              return null;
            }
            const active = assetIndex === index;
            return (
              <Pressable
                key={asset.uri}
                onPress={() => {
                  setIndex(assetIndex);
                  setSelectedTextId(null);
                  setAspect('original');
                }}
                accessibilityRole="button"
                accessibilityLabel={fr.social.editMediaLabel(assetIndex + 1)}
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.stripThumb,
                  active ? styles.stripThumbActive : styles.stripThumbIdle,
                  pressed && styles.pressed,
                ]}>
                <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                <MediaFilterOverlay filterKey={filter} intensity={filterIntensity} />
              </Pressable>
            );
          })}
          {slideOrder.length < MAX_PUBLICATION_MEDIA ? (
            <>
            <Pressable
              onPress={() => {
                void addMedia();
              }}
              disabled={addingMedia}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editAddMedia}
              accessibilityState={{ disabled: addingMedia }}
              style={({ pressed }) => [
                styles.stripAdd,
                pressed && styles.pressed,
                addingMedia && styles.stripAddBusy,
              ]}>
              {addingMedia ? (
                <ActivityIndicator color={FeedSurface.onMediaSoft} />
              ) : (
                <Icon
                  icon={Plus}
                  size={EditorMetrics.iconSize}
                  color={FeedSurface.onMediaSoft}
                />
              )}
            </Pressable>
            {/* Page texte du carrousel : le quota est partagé avec les médias,
                `slideOrder.length` borne les deux tuiles d'ajout. */}
            <Pressable
              onPress={() => {
                router.push('/create/text-slide');
              }}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editAddTextSlide}
              style={({ pressed }) => [
                styles.stripAdd,
                pressed && styles.pressed,
              ]}>
              <Icon
                icon={TypeIcon}
                size={EditorMetrics.iconSize}
                color={FeedSurface.onMediaSoft}
              />
            </Pressable>
            </>
          ) : null}
          </ScrollView>
      </View>
      )}

    </View>
  );
}

/**
 * Un outil de la barre « Éditer ». `active` marque un réglage en place — panneau
 * ouvert, miroir retourné, réglages appliqués, description renseignée — pour que
 * l'auteur voie d'un coup d'œil ce qui n'est plus neutre. `disabled` sert aux
 * outils dont la fonctionnalité n'existe pas encore : ils gardent leur place
 * dans l'ordre, sans promettre une action qui ne viendrait pas.
 */
function Tool({
  icon,
  glyph,
  badge = false,
  label,
  onPress,
  active = false,
  disabled = false,
}: {
  icon?: typeof Crop;
  glyph?: string;
  /** Petit « + » posé sur le glyphe, comme l'outil « Audio » d'Instagram. */
  badge?: boolean;
  label: string;
  onPress?: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={Spacing.two}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.tool,
        pressed && styles.pressed,
        disabled && styles.toolDisabled,
      ]}>
      <View style={styles.toolGlyphSlot}>
        {icon ? (
          <Icon
            icon={icon}
            size={EditorMetrics.iconSize}
            color={active ? FeedSurface.accent : FeedSurface.onMedia}
          />
        ) : (
          <ThemedText
            type="smallBold"
            style={[styles.toolGlyph, active && styles.toolGlyphActive]}>
            {glyph}
          </ThemedText>
        )}
        {badge ? (
          <View style={styles.toolBadge}>
            <Icon icon={Plus} size={EditorMetrics.toolBadgeGlyph} color={FeedSurface.onMedia} />
          </View>
        ) : null}
      </View>
      <ThemedText type="micro" style={styles.toolLabel} numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: FeedSurface.editorBackground },
  loading: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  topButton: {
    minWidth: EditorMetrics.touchTarget,
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { color: FeedSurface.onMedia, flexShrink: 1 },
  /**
   * « Suivant » : libellé accent sur le fond noir (5,9:1, au-delà du seuil AA).
   * Pas de pastille pleine : le blanc sur l'accent plafonne à 3,5:1 pour du
   * texte de 13 px, et l'accent sur noir reste la couleur d'action d'Instagram.
   */
  nextLabel: { color: FeedSurface.accent, fontWeight: '700' },
  /** « Terminé » de l'outil Texte : blanc gras sur le fond noir de l'éditeur. */
  textDoneLabel: { color: FeedSurface.onMedia, fontWeight: '700' },
  /** Voile du média pendant la saisie : l'image reste visible, en retrait. */
  textDim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: FeedSurface.editorTextDim,
  },
  /**
   * Barre de taille : dans la marge gauche de la zone média, le trait centré
   * verticalement. La largeur est celle du curseur, donc la cible de glissement
   * reste large au pouce même si le trait fait deux points.
   */
  textSizeBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
  },
  /** Le champ EST l'aperçu : centré sur le média, curseur natif clignotant. */
  textOverlayInput: {
    position: 'absolute',
    top: 0,
    right: Spacing.three,
    bottom: 0,
    left: Spacing.three,
    padding: 0,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: FeedSurface.onMedia,
    fontSize: EditorMetrics.textOverlaySize,
    fontWeight: '700',
  },
  /** Tiroir du bas de l'outil Texte : rectangle arrondi, posé sur le clavier. */
  textPanel: {
    backgroundColor: FeedSurface.editorTextPanel,
    borderTopLeftRadius: Radii.lg,
    borderTopRightRadius: Radii.lg,
    paddingTop: Spacing.two,
  },
  /** Poignée de glissement, centrée en haut du tiroir. */
  textPanelHandle: {
    alignSelf: 'center',
    width: EditorMetrics.textPanelHandleWidth,
    height: EditorMetrics.textPanelHandleHeight,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.editorTextHandle,
    marginBottom: Spacing.two,
  },
  /** Rangée des cinq actions, alignées et espacées régulièrement. */
  textPanelActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: EditorMetrics.textPanelActionGap,
    paddingHorizontal: Spacing.three,
    minHeight: EditorMetrics.touchTarget,
  },
  textPanelAction: {
    width: EditorMetrics.textPanelActionSize,
    height: EditorMetrics.textPanelActionSize,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** L'action « Clavier » : gris clair, c'est la cible principale du tiroir. */
  textPanelActionActive: { backgroundColor: FeedSurface.editorTextAction },
  textPanelGlyph: { color: FeedSurface.onMedia },
  /** Pastille multicolore : quatre quartiers de couleurs de la marque. */
  paletteDisc: {
    width: EditorMetrics.iconSize,
    height: EditorMetrics.iconSize,
    borderRadius: Radii.full,
    overflow: 'hidden',
  },
  paletteQuarter: {
    position: 'absolute',
    width: EditorMetrics.iconSize / 2,
    height: EditorMetrics.iconSize / 2,
  },
  paletteQuarterLeft: { left: 0 },
  paletteQuarterRight: { right: 0 },
  paletteQuarterTop: { top: 0 },
  paletteQuarterBottom: { bottom: 0 },
  /** Cadre carré autour du « A » : l'alignement et le fond du texte. */
  textFrameIcon: {
    width: EditorMetrics.iconSize,
    height: EditorMetrics.iconSize,
    borderRadius: Radii.xs,
    borderWidth: EditorMetrics.cropBorderWidth,
    borderColor: FeedSurface.onMediaFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  /** Bande de panneau : hauteur de son contenu, le média prend le reste. */
  panelScroll: { flexGrow: 0 },
  /**
   * Barre d'outils basse : les outils défilent de gauche à droite sur toute la
   * largeur. Posée au bord bas, juste au-dessus de la zone sûre.
   */
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: EditorMetrics.bottomBarHeight,
    backgroundColor: FeedSurface.editorTabBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: FeedSurface.onMediaFaint,
  },
  /** La bande d'outils occupe la barre entière, sans s'étirer en hauteur. */
  toolsScroll: { flexGrow: 0, flexShrink: 1 },
  counterBadge: {
    position: 'absolute',
    top: Spacing.two,
    alignSelf: 'center',
    minWidth: EditorMetrics.counterBadgeMinWidth,
    height: EditorMetrics.counterBadgeHeight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.two,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.thumbBadge,
  },
  counterText: { color: FeedSurface.onMedia },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: EditorMetrics.stripGap,
    paddingHorizontal: Spacing.three,
    paddingVertical: EditorMetrics.stripPadding,
  },
  /** Barre des vignettes : dernière ligne de l'écran, sous la barre d'outils. */
  stripBar: { backgroundColor: FeedSurface.editorBackground },
  stripThumb: {
    width: EditorMetrics.stripThumbSize,
    height: EditorMetrics.stripThumbSize,
    borderRadius: Radii.sm,
    overflow: 'hidden',
    backgroundColor: FeedSurface.thumbPending,
  },
  stripThumbActive: { borderWidth: EditorMetrics.cropBorderWidth, borderColor: FeedSurface.onMedia },
  stripThumbIdle: { opacity: EditorMetrics.stripThumbIdleOpacity },
  /** Vignette d'une carte texte : aperçu centré, rogner par `stripThumb`. */
  stripTextThumb: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.glass,
  },
  /** Tuile « + » pendant la sélection : elle s'efface pour dire « occupé ». */
  stripAddBusy: { opacity: EditorMetrics.disabledOpacity },
  /** Tuile « + » au bout de la bandelette : même gabarit qu'une vignette. */
  stripAdd: {
    width: EditorMetrics.stripThumbSize,
    height: EditorMetrics.stripThumbSize,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.glass,
  },
  tools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: EditorMetrics.toolGap,
    paddingHorizontal: Spacing.two,
    minHeight: EditorMetrics.touchTarget,
  },
  /** Slot du glyphe : ancre le badge « + » de l'outil Audio. */
  toolGlyphSlot: { alignItems: 'center', justifyContent: 'center' },
  /** Le « + » de l'outil Audio, posé en bas à droite du glyphe. */
  toolBadge: {
    position: 'absolute',
    right: -Spacing.one,
    bottom: -Spacing.half,
    width: EditorMetrics.toolBadgeSize,
    height: EditorMetrics.toolBadgeSize,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.editorBackground,
  },
  /** Outil sans fonctionnalité : présent dans l'ordre, visiblement inactif. */
  toolDisabled: { opacity: EditorMetrics.disabledOpacity },
  /** Rangée rotation / miroir / réinitialiser, dans l'outil Proportions. */
  cropActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: EditorMetrics.toolGap,
    paddingVertical: Spacing.one,
  },
  tool: {
    width: EditorMetrics.toolWidth,
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
  },
  toolGlyph: { color: FeedSurface.onMedia },
  toolGlyphActive: { color: FeedSurface.accent },
  /** Libellé sous l'icône : borné au slot, donc tronqué avec « … » au besoin. */
  toolLabel: { color: FeedSurface.onMediaFaint, textAlign: 'center', width: '100%' },
  /**
   * Panneau d'outil : posé dans le flux, AU-DESSUS de la barre d'outils. Il
   * pousse le média vers le haut au lieu de le recouvrir — l'image reste
   * visible pendant le réglage, comme sur Instagram.
   */
  panel: {
    backgroundColor: FeedSurface.editorTabBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: FeedSurface.onMediaFaint,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: { color: FeedSurface.onMedia, flexShrink: 1 },
  panelClose: {
    width: EditorMetrics.touchTarget,
    height: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Corps du panneau : il défile plutôt que de pousser le média hors écran. */
  panelBody: { flexGrow: 0 },
  panelAction: {
    minHeight: EditorMetrics.touchTarget,
    marginVertical: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    backgroundColor: FeedSurface.accent,
  },
  panelActionSecondary: {
    minHeight: EditorMetrics.touchTarget,
    marginVertical: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: FeedSurface.onMediaFaint,
  },
  /** Libellé de l'action principale du panneau : sur l'accent, donc sombre. */
  panelActionLabel: { color: FeedSurface.background },
  panelActionSecondaryLabel: { color: FeedSurface.onMediaSoft },
  adjustRow: { paddingBottom: Spacing.two },
  adjustHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  adjustLabel: { color: FeedSurface.onMedia },
  adjustValue: { color: FeedSurface.onMediaSoft, fontVariant: ['tabular-nums'] },
  aspectRow: { flexDirection: 'row', gap: Spacing.two, paddingVertical: Spacing.two },
  aspectChip: {
    flex: 1,
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    backgroundColor: FeedSurface.glass,
  },
  aspectChipActive: { backgroundColor: FeedSurface.glassStrong },
  aspectActive: { color: FeedSurface.onMedia, fontWeight: '700' },
  aspectIdle: { color: FeedSurface.onMediaSoft },
  altInput: {
    ...Type.body,
    minHeight: Spacing.six,
    maxHeight: Spacing.six * 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.button,
    backgroundColor: FeedSurface.glass,
    color: FeedSurface.onMedia,
    textAlignVertical: 'top',
  },
  altCount: { color: FeedSurface.onMediaFaint, alignSelf: 'flex-end', paddingTop: Spacing.one },
  pressed: { opacity: PressOpacity },
});