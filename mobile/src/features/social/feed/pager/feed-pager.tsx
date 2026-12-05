import * as Haptics from 'expo-haptics';
import { NetworkStateType, useNetworkState } from 'expo-network';
import {
  Bookmark,
  HeartOff,
  MessageCircleOff,
  Pin,
  EyeOff,
  Flame,
  Info,
  Link2,
  Share2,
  UserMinus,
  Heart,
  Pencil,
  Quote,
  Repeat2,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  UserX,
} from 'lucide-react-native';
import { router } from 'expo-router';
import { setVideoCacheSizeAsync } from 'expo-video';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  type FlatListProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Image,
  PixelRatio,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import ReAnimated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { FeedSurface, Motion, Radii, Spacing } from '@/constants/theme';
import { fr } from '@/i18n/fr';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { copyToClipboard } from '@/lib/clipboard';
import { postDeepLink, postShareLink } from '@/lib/deep-link';
import { feedChromeHidden, trackFeedScroll } from '@/lib/feed-chrome';
import { setFeedPageIsLight } from '@/lib/feed-page-tone';
import { setPendingPostShare } from '@/lib/pending-post-share';
import { sendPostToMany } from '@/lib/send-post-to-many';
import { shareToNetwork } from '@/lib/share-to-network';
import { useThemePreference } from '@/lib/theme-preference';
import type {
  ConversationSummary,
  FeedFreshPage,
  FeedPost,
  FeedWhyReason,
  FreshPostRef,
  SocialReaction,
} from '@/lib/types';
import { FeedActionRail, type FeedActions, type FeedActionState } from './action-rail';
import { hasPlayableVideo, isPlayableVideo, primaryMedia } from './feed-media';
import { useTextPostTones } from './feed-tokens';
import { videoPosterUrl, videoSourceUrl } from './video-source';
import { ImagePage } from './image-page';
import { isPageActive, planPrefetch, videoPageMode } from './preload';
import { PostInfoBlock } from './post-info';
import { PostQrSheet } from './post-qr-sheet';
import { SuggestedAccountsCard } from '../suggested-accounts-card';
import { AboutAccountSheet } from '../about-account-sheet';
import { SaveCollectionSheet } from '../save-collection-sheet';
import { ShareTargetsRow, type ShareSheetAction } from './share-targets';
import { readFeedMuted, writeFeedMuted } from './sound-preference';
import { TextPage } from './text-page';
import { FeedViewTracker } from './view-tracker';
import { VideoPage } from './video-page';
import { VideoPrefetch } from './video-prefetch';

export interface FeedPagerActions {
  toggleLike: (post: FeedPost) => Promise<void>;
  /** Change la réaction (ou la retire) : `null` retire. */
  setReaction: (post: FeedPost, kind: SocialReaction | null) => Promise<void>;
  /** « Pas intéressé » : retire la publication du fil. */
  dismiss: (post: FeedPost) => Promise<void>;
  /** Masque toutes les publications de l'auteur. */
  muteAuthor: (post: FeedPost) => Promise<void>;
  toggleSave: (post: FeedPost) => Promise<void>;
  toggleRepost: (post: FeedPost) => Promise<void>;
  follow: (post: FeedPost) => Promise<void>;
  /** Annule l'abonnement ou la demande en attente. */
  unfollow: (post: FeedPost) => Promise<boolean>;
  remove: (post: FeedPost) => Promise<void>;
  /** Remplace une publication par la version autoritaire renvoyée par l'API. */
  replacePost: (post: FeedPost) => void;
  /** Ouvre le compositeur en mode édition (posts texte uniquement). */
  edit: (post: FeedPost) => void;
  report: (post: FeedPost) => void;
  /** Ouvre les commentaires dans une feuille au-dessus du feed. */
  onOpenComments: (post: FeedPost) => void;
  notifyError: (message: string) => void;
}

const TOAST_DURATION = 1600;
/** Côté des avatars de la pastille « nouvelles publications ». */
const FRESH_AVATAR_SIZE = 26;
/** Publications d'auteurs distincts montrées dans la pastille. */
const FRESH_AVATARS_SHOWN = 3;
/** Position de la carte « Suggestions pour toi » dans le fil libre. */
const SUGGESTIONS_AFTER = 4;
/** Barre d'onglets du haut sous la zone sûre, dans le fil libre. */
export const FLOW_TOP_BAR = 52;

/**
 * `FlatList` animée : obligatoire pour un `onScroll` piloté par
 * `Animated.event` en `useNativeDriver` — une liste simple crashe avec
 * « VirtualizedList must be wrapped with Animated.createAnimatedComponent ».
 */
const AnimatedFlatList = Animated.createAnimatedComponent(
  FlatList as new (props: FlatListProps<FeedPost>) => FlatList<FeedPost>,
);

/**
 * Pager vertical plein écran : une publication par écran, snap
 * exact sur la hauteur visible, seuls les voisins immédiats montés.
 *
 * Implémenté avec `FlatList` paginée plutôt que `react-native-pager-view` :
 * aucune dépendance native en plus, donc chargeable sur le dev client existant.
 * Toute la surcouche (auteur, légende, rail d'actions) est commune aux trois
 * types de page pour que le rythme visuel reste identique d'une page à l'autre.
 */
/** Plafond du cache disque des vidéos (200 Mo). */
const VIDEO_CACHE_BYTES = 200 * 1024 * 1024;

export function FeedPager({
  items,
  height,
  barInset,
  progressInset,
  playbackActive,
  refreshing,
  hasMore,
  hideOverlays,
  onViewerChromeVisibleChange,
  actions,
  onLoadMore,
  onRefresh,
  mode = 'pager',
  initialIndex = 0,
  onOpenReels,
  /**
   * Visionneuse plein écran (grille Découvrir, écran de publication) : chaque
   * page garde le rail vertical et la légende superposée façon Reels, même
   * pour une photo. Dans le fil normal, seule une vidéo seule a ce
   * traitement (`isPlayableVideo`) ; une photo s'y affiche en carte, avec son
   * pied horizontal. Instagram applique la même distinction : sa grille
   * Explorer ouvre toute publication en plein écran avec rail vertical,
   * photo ou vidéo, alors que son fil garde les cartes pour les photos.
   */
  forceFullScreen = false,
  freshPosts,
  onShowFresh,
  /**
   * Contrôle du son (surcouche) : lorsque `muted` est fourni, le pager ne
   * garde pas son état interne et signale chaque bascule via
   * `onMuteChange`. Sans ces props, le son reste géré en interne.
   */
  muted: mutedProp,
  onMuteChange,
  defaultMuted = false,
  /** Index de la page visible, pour que la surcouche puisse adapter sa barre. */
  onActiveIndexChange,
}: {
  items: FeedPost[];
  /** Hauteur de l'écran entier : un item = un écran. */
  height: number;
  /**
   * Hauteur de la barre de navigation du bas (inset système compris). Les
   * overlays remontent d'autant pour ne jamais passer dessous.
   */
  barInset: number;
  /**
   * Distance au bord bas de l'écran où se pose la ligne de progression des
   * vidéos : `0` la colle au bord (Reels, comme Instagram), la hauteur de la
   * barre d'onglets la loge dans sa bande vide (fil immersif). Le bloc infos
   * et le rail s'ancrent juste au-dessus, jamais dans la zone système.
   * Par défaut, `barInset`.
   */
  progressInset?: number;
  /**
   * L'écran est au premier plan (onglet actif et application ouverte).
   * Une page ne joue que si elle est visible **et** que cet indicateur est vrai :
   * sans cela, le son du fil continuait sous l'onglet Messages.
   */
  playbackActive: boolean;
  /** Un rafraîchissement est en cours (tirer vers le bas). */
  refreshing: boolean;
  /** Reste-t-il des pages à charger ? */
  hasMore: boolean;
  /** Feuille ouverte : le média réduit s'affiche sans rail ni infos. */
  hideOverlays: boolean;
  /**
   * Visionneuse plein écran : prévient la surcouche (barre du haut, dégradé)
   * que les surcouches des pages photo viennent de se masquer ou de se
   * réafficher au tap, pour qu'elle suive le même mouvement.
   */
  onViewerChromeVisibleChange?: (visible: boolean) => void;
  actions: FeedPagerActions;
  onLoadMore: () => void;
  /** Recharge le fil depuis le début. */
  onRefresh: () => void;
  /**
   * `flow` : fil d'accueil façon Instagram, défilement libre, toutes les
   * publications en carte (les vidéos verticales aussi, tap = plein écran).
   * `pager` : plein écran page par page (Reels).
   */
  mode?: 'flow' | 'pager';
  /** Page affichée à l'ouverture (Reels ouverts depuis une carte, reprise de fil). */
  initialIndex?: number;
  /**
   * Fil libre : ouvre le plein écran Reels sur la vidéo touchée.
   * `mediaIndex` désigne la diapositive dans `post.media` (carrousel).
   */
  onOpenReels?: (post: FeedPost, mediaIndex?: number) => void;
  /** Voir le commentaire de `forceFullScreen` au-dessus des props. */
  forceFullScreen?: boolean;
  /** Publications arrivées depuis le chargement (pastille d'avatars). */
  freshPosts?: FeedFreshPage | null;
  /** Tap sur la pastille : remonter en haut et recharger. */
  onShowFresh?: () => void;
  /** Son actuel (contrôle externe). `undefined` = géré en interne. */
  muted?: boolean;
  /** Appelé à chaque bascule du son. */
  onMuteChange?: (muted: boolean) => void;
  /**
   * Son de départ quand l'utilisateur n'a jamais touché à la préférence
   * (`null`) : `true` pour le fil (muet, comme Instagram), `false` pour les
   * Reels. Ignoré dès qu'un choix explicite existe.
   */
  defaultMuted?: boolean;
  /** Appelé quand la page visible change. */
  onActiveIndexChange?: (index: number) => void;
}) {
  const listRef = useRef<FlatList<FeedPost> | null>(null);
  const flow = mode === 'flow';
  const progressBottom = progressInset ?? barInset;
  const insets = useSafeAreaInsets();
  // Sur réseau mobile, une seule vidéo d'avance est préchargée, en variante
  // basse qualité (voir `planPrefetch`) : deux flux simultanés coûteraient trop
  // cher en données. Sur Wi-Fi : deux vidéos d'avance et la précédente.
  const network = useNetworkState();
  const window = useWindowDimensions();
  // Largeur physique de l'écran en pixels réels (pas la largeur logique) : au-delà de
  // LOW_QUALITY_MAX_PHYSICAL_WIDTH, le rendu 1080 px (`mp4`) apporte un gain visuel réel ;
  // en dessous, la variante basse qualité (`mp4-low`, 540 px) suffit déjà à remplir l'écran.
  const screenPhysicalWidth = PixelRatio.getPixelSizeForLayoutSize(window.width);
  // Point médian entre les deux variantes vidéo (540 px `mp4-low` / 1080 px `mp4`) : sous ce
  // seuil, l'écran ne peut pas tirer un vrai bénéfice visuel du rendu 1080p.
  const LOW_QUALITY_MAX_PHYSICAL_WIDTH = 810;
  const preloadNeighbors = network.type !== NetworkStateType.CELLULAR;
  const prefetchNetwork = network.type === NetworkStateType.CELLULAR ? 'cellular' : 'unmetered';
  // En 3G/4G on préfère la variante basse qualité : moins de buffering, moins de données.
  // On la préfère aussi en Wi-Fi/Ethernet sur un petit écran : télécharger 1080 px pour un
  // écran qui ne peut pas en afficher davantage gaspille de la bande passante sans gain visuel.
  const preferLowQuality =
    network.type === NetworkStateType.CELLULAR ||
    screenPhysicalWidth <= LOW_QUALITY_MAX_PHYSICAL_WIDTH;
  const { user, token } = useAuth();
  const { scheme } = useThemePreference();
  const tones = useTextPostTones();
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  // — Visionneuse plein écran : surcouches photo commandées au tap —
  // Aucun masquage automatique : un tap masque, un second tap réaffiche.
  // L'état ne bouge que par le tap (ou l'arrivée sur une page non photo,
  // pour garder la barre de retour accessible).
  const [viewerChromeVisible, setViewerChromeVisible] = useState(true);
  // Source de vérité par ref : les gestes natifs capturent des closures qui
  // peuvent être périmées (le worklet ne suit pas les re-renders) — la ref,
  // elle, est lue au moment du tap et reflète toujours l'état réel.
  const viewerChromeVisibleRef = useRef(true);
  // Fondu des surcouches (rail, infos, dégradé haut) piloté par l'état :
  // partagé entre toutes les pages du pager, mis à jour depuis le fil JS
  // (tap ou changement de page).
  const chromeOpacity = useSharedValue(1);
  const viewerActiveItem = items[activeIndex] ?? null;
  const activeIsPhoto = forceFullScreen && viewerActiveItem?.format === 'image';

  // Mute l'état ET prévient la surcouche de l'écran (barre du haut, son
  // dégradé) pour qu'elle suive le même mouvement.
  const applyViewerChrome = (visible: boolean) => {
    viewerChromeVisibleRef.current = visible;
    setViewerChromeVisible(visible);
    chromeOpacity.value = withTiming(visible ? 1 : 0, { duration: Motion.base });
    onViewerChromeVisibleChange?.(visible);
  };

  // Arrivée sur une page non photo (vidéo, texte) : le chrome réapparaît —
  // la barre du haut (retour) doit rester accessible. Sur une photo, l'état
  // ne bouge pas : seul le tap le change. setState différé d'un tick (règle
  // react-hooks : pas de setState synchrone dans un effet).
  useEffect(() => {
    if (!forceFullScreen || activeIsPhoto || viewerChromeVisibleRef.current) {
      return;
    }
    const show = setTimeout(() => applyViewerChrome(true), 0);
    return () => clearTimeout(show);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- réinitialisation uniquement au changement de page
  }, [forceFullScreen, activeIndex, activeIsPhoto]);

  // Tap sur une photo : inverse l'état — un tap masque, un second tap
  // réaffiche. L'état est lu dans la ref, pas dans la closure (voir plus haut).
  const toggleViewerChrome = () => {
    applyViewerChrome(!viewerChromeVisibleRef.current);
  };

  // Réaffichage explicite (double-tap j'aime).
  const showViewerChrome = () => {
    applyViewerChrome(true);
  };

  // Fondu partagé des surcouches masquables (rail, infos, dégradé haut) :
  // le shared value est lu par le style animé (jamais `.value` en ligne — un
  // tel lecture pendant le render fige un instantané et casse le fondu).
  const chromeFadeStyle = useAnimatedStyle(() => ({
    opacity: chromeOpacity.value,
  }));

  // Le son peut être contrôlé par la surcouche (bouton son du visionneuse
  // Découvrir) ; sans contrôle, le pager garde son état. Cet état part de la
  // préférence partagée : couper le son dans les Reels le garde coupé quand on
  // ouvre un Reel depuis une carte, et après un remontage.
  const [internalMuted, setInternalMuted] = useState(
    () => readFeedMuted() ?? defaultMuted,
  );
  const muted = mutedProp ?? internalMuted;
  const toggleMuted = useCallback(() => {
    const next = !muted;
    if (mutedProp === undefined) {
      writeFeedMuted(next);
      setInternalMuted(next);
    }
    onMuteChange?.(next);
  }, [muted, mutedProp, onMuteChange]);
  // Un glissement sur la barre de progression doit geler le scroll vertical :
  // sinon le Pan du feed entre en concurrence avec celui de la barre.
  const [scrubbing, setScrubbing] = useState(false);
  // Le cœur doit battre sur le post touché, pas sur toutes les pages montées :
  // la clé porte donc l'identifiant du post en plus du compteur.
  const [burst, setBurst] = useState<{
    id: string;
    key: number;
    point: { x: number; y: number } | null;
  }>({ id: '', key: 0, point: null });
  const [shareTarget, setShareTarget] = useState<FeedPost | null>(null);
  const [qrTarget, setQrTarget] = useState<FeedPost | null>(null);
  const [reactionTarget, setReactionTarget] = useState<FeedPost | null>(null);
  const [repostTarget, setRepostTarget] = useState<FeedPost | null>(null);
  /** Menu ⋯ de l'en-tête de publication (options façon Instagram). */
  const [menuTarget, setMenuTarget] = useState<FeedPost | null>(null);
  /** « Pourquoi je vois cette publication ? » : feuille d'explication. */
  const [whyTarget, setWhyTarget] = useState<FeedPost | null>(null);
  /** « À propos de ce compte » : identifiant du compte affiché. */
  const [aboutTarget, setAboutTarget] = useState<string | null>(null);
  /** Publication à ranger dans une collection (« Enregistrer dans… »). */
  const [collectionTarget, setCollectionTarget] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const likeScale = useMemo(() => new Animated.Value(1), []);

  // Plafond du cache disque, appliqué une fois. `useVideoPlayer` active ensuite
  // le cache sur chaque source (`useCaching`) : c'est ce couple qui rend une
  // vidéo déjà vue relisible sans réseau. Sans cet appel, la valeur constante
  // restait du code mort et le cache prenait sa taille par défaut (1 Gio).
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    void setVideoCacheSizeAsync(VIDEO_CACHE_BYTES).catch(() => undefined);
  }, []);

  // La barre d'onglets est transparente sur le fil : en thème clair, une page
  // texte a un fond pastel qui rend ses icônes blanches illisibles. On publie
  // l'état « page claire » pour qu'elle passe aux teintes foncées.
  const activeItem = items[activeIndex];
  // Cartes texte et photo : fond clair en thème clair ; seules les vidéos
  // restent sur fond sombre.
  // Fil libre : tout est en carte, donc clair en thème clair.
  const feedPageIsLight =
    scheme === 'light' && (flow || (!!activeItem && !isPlayableVideo(activeItem)));
  // Seul le fil visible publie sa teinte : le fil d'accueil et les Reels
  // ouverts par-dessus sont montés ensemble.
  useEffect(() => {
    if (!playbackActive) {
      return;
    }
    setFeedPageIsLight(feedPageIsLight);
    return () => setFeedPageIsLight(false);
  }, [feedPageIsLight, playbackActive]);

  // Bandeau avec action (« Republié · Annuler »), comme Instagram/X.
  const [undo, setUndo] = useState<{ label: string; run: () => void } | null>(null);
  const showToast = useCallback((message: string, undoAction?: { label: string; run: () => void }) => {
    setToast(message);
    setUndo(undoAction ?? null);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(
      () => {
        setToast(null);
        setUndo(null);
      },
      undoAction ? TOAST_DURATION * 2.5 : TOAST_DURATION,
    );
  }, []);

  /** Republie avec bandeau « Annuler » : un second appel retire la republication. */
  const repostWithUndo = useCallback(
    (target: FeedPost) => {
      const wasReposted = target.viewer.reposted === true;
      void Haptics.selectionAsync().catch(() => undefined);
      void actions.toggleRepost(target);
      if (!wasReposted) {
        const after: FeedPost = { ...target, viewer: { ...target.viewer, reposted: true } };
        showToast(fr.social.repostToast, {
          label: fr.social.undo,
          run: () => void actions.toggleRepost(after),
        });
      }
    },
    [actions, showToast],
  );

  // Fil libre : une carte est « active » (vidéo qui joue, vue comptée) dès
  // qu'elle est à moitié visible ; plein écran : 60 % de la page.
  const viewabilityConfig = useMemo(
    () => ({ itemVisiblePercentThreshold: flow ? 50 : 60 }),
    [flow],
  );

  // Préchargement autour de la page active, hors de la liste : `windowSize` ne
  // monte que les voisines directes, alors qu'on veut deux vidéos d'avance sur
  // Wi-Fi et des posters plus loin. Des lecteurs détachés (jamais de `VideoView`)
  // remplissent le cache disque ; les posters passent par `Image.prefetch`.
  const prefetchPlan = useMemo(
    () =>
      flow
        ? { videos: [], posters: [] }
        : planPrefetch(
            activeIndex,
            items.length,
            prefetchNetwork,
            (index) => {
              const post = items[index];
              return post !== undefined && isPlayableVideo(post);
            },
            playbackActive,
          ),
    [activeIndex, flow, items, playbackActive, prefetchNetwork],
  );
  useEffect(() => {
    for (const index of prefetchPlan.posters) {
      const poster = items[index] ? videoPosterUrl(items[index]) : null;
      if (poster) {
        void Image.prefetch(poster).catch(() => undefined);
      }
    }
  }, [items, prefetchPlan.posters]);

  const lastActiveNotified = useRef(initialIndex);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0];
      if (typeof first?.index === 'number') {
        setActiveIndex(first.index);
        // La surcouche (bouton son) doit suivre la page visible.
        if (first.index !== lastActiveNotified.current) {
          lastActiveNotified.current = first.index;
          onActiveIndexChange?.(first.index);
        }
      }
    },
    [onActiveIndexChange],
  );

  // Liste qui rétrécit (« Pas intéressé », publication supprimée, auteur
  // masqué) : sans recalage, l'index actif dépasse la fin et plus aucune page
  // n'est active — le pager reste figé, sans lecture ni issue visible. On
  // revient sur la dernière page existante.
  useEffect(() => {
    if (flow || items.length === 0 || activeIndex <= items.length - 1) {
      return;
    }
    const target = items.length - 1;
    setActiveIndex(target);
    listRef.current?.scrollToIndex({ index: target, animated: false });
  }, [activeIndex, flow, items.length]);

  /** Double-tap : réagit sans jamais retirer une réaction déjà posée. */
  const handleDoubleTap = useCallback(
    (post: FeedPost, point: { x: number; y: number } | null = null) => {
      setBurst((current) => ({ id: post.id, key: current.key + 1, point }));
      // Retour haptique immédiat : c'est ce qui rend le double-tap « physique ».
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      Animated.sequence([
        Animated.spring(likeScale, { toValue: 1.35, useNativeDriver: true, friction: 3 }),
        Animated.spring(likeScale, { toValue: 1, useNativeDriver: true, friction: 3 }),
      ]).start();
      if (post.viewer.reaction === null) {
        void actions.toggleLike(post);
      }
    },
    [actions, likeScale],
  );

  /** Options de l'auteur (commentaires, nombre de J'aime), effet au prochain affichage. */
  const setAuthorOption = useCallback(
    async (post: FeedPost, option: 'commentsDisabled' | 'hideLikeCount') => {
      if (!token) {
        return;
      }
      const next = !post[option];
      try {
        const updated = await api.updatePublication(token, post.id, { [option]: next });
        actions.replacePost(updated);
        showToast(
          option === 'commentsDisabled'
            ? next
              ? fr.social.commentsTurnedOff
              : fr.social.commentsTurnedOn
            : next
              ? fr.social.likesHidden
              : fr.social.likesShown,
        );
      } catch {
        actions.notifyError(fr.social.shareError);
      }
    },
    [actions, showToast, token],
  );

  const togglePin = useCallback(
    async (post: FeedPost) => {
      if (!token) {
        return;
      }
      try {
        const updated = await api.pinPublication(token, post.id, !post.pinned);
        actions.replacePost(updated);
        showToast(post.pinned ? fr.social.unpinnedToast : fr.social.pinnedToast);
      } catch (cause) {
        actions.notifyError(cause instanceof Error ? cause.message : fr.social.shareError);
      }
    },
    [actions, showToast, token],
  );

  /** « Ne plus suivre » depuis le menu ⋯. */
  const unfollowAuthor = useCallback(
    async (post: FeedPost) => {
      const removed = await actions.unfollow(post);
      if (removed) {
        showToast(fr.social.unfollowedToast(post.author.displayName));
      }
    },
    [actions, showToast],
  );

  const openProfile = useCallback((post: FeedPost) => {
    router.push(`/user/${post.author.id}`);
  }, []);

  /** Compteur de partages : chaque action de partage est un événement. */
  const trackShare = useCallback(
    (post: FeedPost) => {
      if (!token) {
        return;
      }
      void api.sharePublication(token, post.id).catch(() => undefined);
    },
    [token],
  );

  const share = useCallback(
    async (post: FeedPost) => {
      const caption = (post.caption ?? '').trim();
      const title = caption.length > 0 ? caption : `Publication de ${post.author.displayName}`;
      try {
        const result = await Share.share({
          message: `${title}\n\n${postShareLink(post.id)}`,
          title,
        });
        if (result.action === Share.sharedAction) {
          trackShare(post);
        }
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : '';
        if (!/cancel|dismiss|did not share/i.test(message)) {
          actions.notifyError(fr.social.shareError);
        }
      }
    },
    [actions, trackShare],
  );

  const copyLink = useCallback(
    async (post: FeedPost) => {
      // Vrai presse-papiers, pas la feuille de partage : le libellé promet
      // une copie, pas un envoi.
      if (await copyToClipboard(postShareLink(post.id))) {
        trackShare(post);
        showToast(fr.social.linkCopied);
      } else {
        actions.notifyError(fr.social.shareError);
      }
    },
    [actions, showToast, trackShare],
  );

  const sendPostToConversation = useCallback(
    (conversation: ConversationSummary) => {
      const target = shareTarget;
      if (!target) {
        return;
      }
      setShareTarget(null);
      // Le chat envoie le lien profond via son transport (clair ou E2EE)
      // à l'arrivée sur l'écran.
      setPendingPostShare({ publicationId: target.id });
      trackShare(target);
      router.push(`/chat/${conversation.id}`);
    },
    [shareTarget, trackShare],
  );

  // `repostWithUndo` n'est lu que dans les `onPress` des actions : le
  // compilateur craint une lecture de ref au render, d'où la directive.
  const repostSheetActions = REPOST_ACTIONS(
    repostTarget,
    actions,
    () => setRepostTarget(null),
    // eslint-disable-next-line react-hooks/refs
    repostWithUndo,
    user?.id ?? null,
  );

  // Le constructeur est pur ; ses callbacks ne lisent des refs qu'au tap.
  /* eslint-disable react-hooks/refs */
  const menuActions = useMemo<SheetAction[]>(
    () =>
      menuTarget
        ? postMenuActions(menuTarget, {
            own: menuTarget.author.id === user?.id,
            save: () => void actions.toggleSave(menuTarget),
            copyLink: () => void copyLink(menuTarget),
            share: () => setShareTarget(menuTarget),
            unfollow: () => void unfollowAuthor(menuTarget),
            about: () => setAboutTarget(menuTarget.author.id),
            why: () => setWhyTarget(menuTarget),
            toggleComments: () => void setAuthorOption(menuTarget, 'commentsDisabled'),
            toggleLikes: () => void setAuthorOption(menuTarget, 'hideLikeCount'),
            togglePin: () => void togglePin(menuTarget),
            moderation: moderationActions(menuTarget, actions, user?.id ?? null, () =>
              setMenuTarget(null),
            ),
            report:
              menuTarget.author.id === user?.id
                ? null
                : reportAction(menuTarget, actions, () => setMenuTarget(null)),
          })
        : [],
    [actions, copyLink, menuTarget, setAuthorOption, togglePin, unfollowAuthor, user?.id],
  );
  /* eslint-enable react-hooks/refs */

  if (height <= 0) {
    return <View style={styles.flex} />;
  }

  // Hauteur explicite identique à celle des items : sans elle, la `FlatList`
  // occupe la zone de l'onglet et le snap se cale sur une autre référence que
  // la hauteur d'item, ce qui laisse apparaître la page suivante en bas.
  return (
    <View style={[styles.flex, { height }]}>
      <AnimatedFlatList
        ref={listRef as never}
        data={items}
        keyExtractor={(item) => item.id}
        style={styles.flex}
        showsVerticalScrollIndicator={false}
        // Item = écran entier : `pagingEnabled` et `snapToInterval` décrivent
        // alors la même page, donc plus de snap bancal ni de page suivante
        // visible en bas pendant le geste.
        pagingEnabled={!flow}
        snapToInterval={flow ? undefined : height}
        snapToAlignment={flow ? undefined : 'start'}
        // Plein écran : un geste = une page, même lancé vite (comme TikTok).
        disableIntervalMomentum={!flow}
        decelerationRate={flow ? 'normal' : 'fast'}
        // Pendant un glissement sur la barre, le feed ne doit pas bouger.
        scrollEnabled={!scrubbing}
        getItemLayout={
          flow ? undefined : (_, index) => ({ length: height, offset: height * index, index })
        }
        // Reprise de lecture : le fil libre aussi démarre à la publication
        // consultée à la fermeture (hauteurs variables → repli ci-dessous).
        initialScrollIndex={initialIndex > 0 ? initialIndex : undefined}
        onScrollToIndexFailed={(info) => {
          // Index jamais mesuré (hauteurs variables en fil libre) : on
          // approche par un écran de hauteur, la liste se cale au rendu réel.
          listRef.current?.scrollToOffset({
            offset: Math.max(0, info.index * height),
            animated: false,
          });
        }}
        // Fil libre : la barre d'onglets du haut et celle du bas flottent
        // par-dessus ; la liste leur laisse la place.
        // Fil libre : le défilement pilote le masquage des barres haut et bas
        // (seulement pour l'onglet visible, pas pour les fils voisins montés).
        onScroll={
          flow && playbackActive
            ? (event: NativeSyntheticEvent<NativeScrollEvent>) =>
                trackFeedScroll(event.nativeEvent.contentOffset.y)
            : undefined
        }
        scrollEventThrottle={flow ? 16 : undefined}
        contentContainerStyle={
          flow ? { paddingTop: insets.top + FLOW_TOP_BAR, paddingBottom: barInset } : undefined
        }
        ListFooterComponent={
          flow && !hasMore && items.length > 0
            ? () => (
                <ThemedText type="small" style={[styles.flowEnd, { color: tones.textFaint }]}>
                  {fr.social.endOfFeed}
                </ThemedText>
              )
            : undefined
        }
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        // Plein écran : page active + voisines immédiates. Fil libre : fenêtre
        // plus courte qu'avant pour éviter de garder trop de cartes lourdes
        // montées quand l'utilisateur scrolle vite.
        windowSize={flow ? 5 : 3}
        initialNumToRender={2}
        maxToRenderPerBatch={flow ? 2 : 3}
        updateCellsBatchingPeriod={flow ? 32 : 50}
        // Android + expo-video : le détachement d'une TextureVideoView encore
        // rattachée peut provoquer une IllegalStateException. On ne clippe donc
        // qu'en fil libre iOS, où cela libère les cartes hors écran sans ce risque.
        removeClippedSubviews={flow ? Platform.OS === 'ios' : false}
        onEndReached={onLoadMore}
        // Anticipe une page à l'avance : la requête part avant le dernier item.
        onEndReachedThreshold={1.5}
        // Tirer vers le bas recharge le classement depuis le début.
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            progressViewOffset={flow ? insets.top + FLOW_TOP_BAR : undefined}
            tintColor={FeedSurface.onMedia}
            colors={[FeedSurface.onMedia]}
            progressBackgroundColor={FeedSurface.refreshTrack}
          />
        }
        renderItem={({ item, index }) => {
          const distance = index - activeIndex;
          const isActive = isPageActive(index, activeIndex, playbackActive);
          const doubleTap = (point?: { x: number; y: number } | null) =>
            handleDoubleTap(item, point ?? null);
          const videoMode = videoPageMode(distance, preloadNeighbors);
          // Fil libre uniquement : le plein écran est préchargé par la couche commune.
          const sourceUrl =
            flow && videoMode === 'prefetch' ? videoSourceUrl(item, preferLowQuality) : null;
          // Publication texte ou photo : carte au format Instagram avec son
          // propre pied (barre d'actions horizontale), sans rail vertical ni
          // bloc infos. Seules les vidéos verticales seules restent en plein écran
          // (Reels) — sauf dans une visionneuse plein écran (`forceFullScreen`,
          // grille Découvrir ou écran de publication) : là, comme sur l'écran
          // Explorer d'Instagram, toute publication garde le rail vertical et la
          // légende superposée, photo ou vidéo.
          const isCardPost = flow || (!forceFullScreen && !isPlayableVideo(item));
          // Surcouches de la page visibles ? En visionneuse, seules les pages
          // photo se masquent au tap ; vidéo et texte restent.
          const chromeVisible =
            !forceFullScreen || viewerChromeVisible || item.format !== 'image';
          const chrome = {
            height,
            barInset,
            progressInset: progressBottom,
            isActive,
            // Vrai seulement si le post reste en plein écran malgré
            // `forceFullScreen` (donc jamais pour une carte, cf. `isCardPost`
            // ci-dessus) : `ImagePage` s'en sert pour masquer son en-tête et son
            // pied, remplacés par `PostInfoBlock` et `FeedActionRail`.
            fullScreen: forceFullScreen && !isCardPost,
            // 0 sur les autres pages : seule celle du post touché rejoue.
            burstKey: burst.id === item.id ? burst.key : 0,
            burstPoint: burst.id === item.id ? burst.point : null,
            hideOverlays,
            // Visionneuse photo : surcouches masquables au tap.
            // Vidéo et texte : toujours visibles, les deux visionneuses
            // doivent se différencier.
            chromeVisible,
            onToggleChrome:
              forceFullScreen && item.format === 'image'
                ? toggleViewerChrome
                : undefined,
            onShowChrome:
              forceFullScreen && item.format === 'image'
                ? showViewerChrome
                : undefined,
            flow,
          };
          const railState: FeedActionState = {
            reacted: item.viewer.reaction !== null,
            saved: Boolean(item.viewer.saved),
            reposted: Boolean(item.viewer.reposted),
            following: item.viewer.followingAuthor,
            toast: null,
          };
          const railActions: FeedActions = {
            onToggleLike: () => {
              // Retour haptique léger : le cœur doit « répondre »
              // comme le double-tap, en plus discret.
              void Haptics.selectionAsync().catch(() => undefined);
              void actions.toggleLike(item);
            },
            onPickReaction: () => setReactionTarget(item),
            onOpenComments: () => actions.onOpenComments(item),
            onToggleSave: () => {
              const willSave = !item.viewer.saved;
              void actions.toggleSave(item);
              // Comme Instagram : « Enregistré · Ajouter à une collection ».
              if (willSave) {
                showToast(fr.social.savedToast, {
                  label: fr.social.saveToCollectionShort,
                  run: () => setCollectionTarget(item.id),
                });
              }
            },
            onPickCollection: () => {
              // L'appui long enregistre d'abord si besoin, puis ouvre le choix.
              if (!item.viewer.saved) {
                void actions.toggleSave(item);
              }
              setCollectionTarget(item.id);
            },
            onToggleRepost: () => setRepostTarget(item),
            onShare: () => setShareTarget(item),
            onMore: () => setMenuTarget(item),
            onOpenProfile: () => openProfile(item),
            onFollow:
              item.viewer.followingAuthor || item.author.id === user?.id
                ? null
                : () => void actions.follow(item),
          };
          // Le bloc infos et le rail partagent la même ancre basse : juste
          // au-dessus de la ligne de progression. La ligne peut être collée
          // au bord bas (`progressInset` < inset système) : les overlays ne
          // descendent jamais dans la zone geste, elle reste au-dessus de
          // l'inset système quoi qu'il arrive.
          const paddingBottom =
            Math.max(progressBottom, insets.bottom) + Spacing.three;

          return (
            <>
            <View style={[flow ? styles.flowItem : styles.page, flow ? null : { height }, { width: '100%' }]}>
              {!flow && isPlayableVideo(item) ? (
                videoMode === 'play' ? (
                  <VideoPage
                    post={item}
                    chrome={chrome}
                    preferLowQuality={preferLowQuality}
                    onDoubleTapLike={doubleTap}
                    muted={muted}
                    scrubbing={scrubbing}
                    onToggleSound={toggleMuted}
                    onScrubStateChange={setScrubbing}
                  />
                ) : (
                  // Voisine : son poster seul. Le cache vidéo est rempli par la
                  // couche de préchargement en bas du pager, hors de la liste,
                  // pour qu'une même vidéo n'ait jamais deux lecteurs détachés.
                  <VideoPoster post={item} height={height} />
                )
              ) : primaryMedia(item) ? (
                <>
                {/* Vidéo seule affichée en carte (carrée ou paysage) : préchargée
                    dans le fil libre ; en plein écran, par la couche commune. */}
                {flow && sourceUrl && primaryMedia(item)?.kind === 'video' ? (
                  <VideoPrefetch url={sourceUrl} />
                ) : null}
                <ImagePage
                  post={item}
                  chrome={chrome}
                  actions={railActions}
                  state={railState}
                  isOwn={item.author.id === user?.id}
                  likeScale={likeScale}
                  onDoubleTapLike={doubleTap}
                  muted={muted}
                  onToggleMuted={toggleMuted}
                  onOpenReels={
                    flow && onOpenReels && hasPlayableVideo(item)
                      ? (mediaIndex) => onOpenReels(item, mediaIndex)
                      : undefined
                  }
                />
                </>
              ) : (
                <TextPage
                  post={item}
                  chrome={chrome}
                  actions={railActions}
                  state={railState}
                  likeScale={likeScale}
                  onDoubleTapLike={doubleTap}
                />
              )}

              {/* Consommation : temps réellement visible, envoyé au serveur au
                  moment où la page cesse d'être active. */}
              <FeedViewTracker
                publicationId={item.id}
                active={isActive}
                durationMs={primaryMedia(item)?.durationMs ?? null}
              />

              {/* Le média réduit s'affiche seul quand la feuille
                  est ouverte : ni rail d'actions, ni infos auteur/son.
                  Les cartes texte et photo portent leurs actions. */}
              {!hideOverlays && !isCardPost ? (
                <ReAnimated.View
                  style={[styles.bottom, { paddingBottom }, chromeFadeStyle]}
                  pointerEvents={chromeVisible ? 'box-none' : 'none'}>
                  <View style={styles.infoColumn} pointerEvents="box-none">
                    <PostInfoBlock
                      post={item}
                      following={item.viewer.followingAuthor}
                      followState={item.viewer.followRequestPending ? 'pending' : 'idle'}
                      showCaption={item.format !== 'text'}
                      railHasAuthor
                      onFollow={
                        item.author.id === user?.id
                          ? undefined
                          : () => void actions.follow(item)
                      }
                      onOpenProfile={() => openProfile(item)}
                    />
                  </View>

                  <FeedActionRail
                    post={item}
                    likeScale={likeScale}
                    state={railState}
                    actions={railActions}
                  />
                </ReAnimated.View>
              ) : null}
            </View>
            {/* « Suggestions pour toi » après la 4e publication (fil libre). */}
            {flow && token && index === SUGGESTIONS_AFTER - 1 ? (
              <SuggestedAccountsCard token={token} />
            ) : null}
            </>
          );
        }}
      />

      {/* Dégradé haut fixe : les onglets restent lisibles sur les Reels. Le
          fil libre a son propre bandeau opaque (barre du haut). En visionneuse,
          il s'efface avec les surcouches (photo masquée = photo plein écran). */}
      {flow || (!viewerChromeVisible && activeIsPhoto) ? null : (
        <ReAnimated.View
          pointerEvents="none"
          style={[styles.chromeFadeLayer, chromeFadeStyle]}>
          <TopScrim inset={insets.top} />
        </ReAnimated.View>
      )}

      {/* Fin du fil : posée en overlay, jamais en pied de liste — un élément
          supplémentaire casserait le snap plein écran. */}
      {!flow && !hasMore && items.length > 0 && activeIndex === items.length - 1 ? (
        <View style={[styles.endOfFeed, { bottom: barInset + Spacing.four }]} pointerEvents="none">
          <ThemedText type="small" style={styles.endOfFeedText}>
            {fr.social.endOfFeed}
          </ThemedText>
        </View>
      ) : null}

      {/* Préchauffe le cache disque des vidéos voisines (aucune vue native). */}
      {prefetchPlan.videos.map((target) => {
        const post = items[target.index];
        const url = post ? videoSourceUrl(post, target.low) : null;
        return url ? <VideoPrefetch key={`${post.id}:${target.low ? 'low' : 'main'}`} url={url} /> : null;
      })}

      {/* « Nouvelles publications » : pile d'avatars d'auteurs en haut du
          fil libre, façon X — le survol des photos suffit, le compte reste
          dans le label d'accessibilité. */}
      {flow && freshPosts && freshPosts.posts.length > 0 && onShowFresh ? (
        <FreshPostsPill
          summary={freshPosts}
          onPress={() => {
            listRef.current?.scrollToOffset({ offset: 0, animated: true });
            onShowFresh();
          }}
        />
      ) : null}

      {toast ? (
        <View
          style={[styles.toast, styles.toastRow, { bottom: barInset + Spacing.four }]}
          pointerEvents={undo ? 'box-none' : 'none'}>
          <ThemedText type="small" style={styles.toastText}>
            {toast}
          </ThemedText>
          {undo ? (
            <Pressable
              onPress={() => {
                const action = undo;
                setUndo(null);
                setToast(null);
                action.run();
              }}
              hitSlop={10}
              accessibilityRole="button">
              <ThemedText type="small" style={styles.toastAction}>
                {undo.label}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Feuille de partage façon Instagram : discussions récentes en
          en-tête, puis copier le lien ou feuille de partage système. */}
      <ActionSheet
        visible={shareTarget !== null}
        title={fr.social.shareLabel}
        subtitle={shareTarget ? `Publication de ${shareTarget.author.displayName}` : undefined}
        header={
          shareTarget && token ? (
            <ShareTargetsRow
              token={token}
              currentUserId={user?.id ?? null}
              onPick={sendPostToConversation}
              onShare={() => {
                setShareTarget(null);
                void share(shareTarget);
              }}
              onShareTo={() => {
                const target = shareTarget;
                setShareTarget(null);
                if (target) {
                  router.push(`/share-post/${target.id}`);
                }
              }}
              onSendMany={async (conversations, message) => {
                const target = shareTarget;
                if (!target || !token) {
                  return;
                }
                const link = postDeepLink(target.id);
                const sent = await sendPostToMany(token, conversations, link, message);
                setShareTarget(null);
                if (sent > 0) {
                  trackShare(target);
                  showToast(fr.social.shareSentTo(sent));
                } else {
                  actions.notifyError(fr.social.shareError);
                }
              }}
              onSocial={(network) => {
                const target = shareTarget;
                setShareTarget(null);
                if (!target) {
                  return;
                }
                void shareToNetwork(network, postShareLink(target.id)).then((opened) => {
                  if (opened) {
                    trackShare(target);
                  } else {
                    actions.notifyError(fr.social.networkMissing);
                  }
                });
              }}
              onShowQr={() => {
                const target = shareTarget;
                setShareTarget(null);
                setQrTarget(target);
              }}
              extraActions={
                shareTarget
                  ? [
                      // Republier / Citer en tête, comme la feuille Partager
                      // de TikTok (le rail n'a plus de bouton dédié). Sa
                      // propre publication ne peut pas être republiée (400).
                      ...(shareTarget.author.id !== (user?.id ?? null)
                        ? [
                            {
                              key: 'repost',
                              label: shareTarget.viewer.reposted
                                ? fr.social.unrepostLabel
                                : fr.social.repostLabel,
                              icon: Repeat2,
                              onPress: () => {
                                const target = shareTarget;
                                setShareTarget(null);
                                repostWithUndo(target);
                              },
                            },
                          ]
                        : []),
                      {
                        key: 'quote',
                        label: fr.social.quoteLabel,
                        icon: Quote,
                        onPress: () => {
                          const target = shareTarget;
                          setShareTarget(null);
                          router.push(`/quote/${target.id}`);
                        },
                      },
                    ]
                  : []
              }
            />
          ) : null
        }
        actions={[]}
        onClose={() => setShareTarget(null)}
      />

      {/* ⋯ de l'en-tête, comme Instagram : actions rapides en tête, puis
          options de la publication. */}
      <ActionSheet
        visible={menuTarget !== null}
        title={menuTarget ? fr.social.postOptionsTitle(menuTarget.author.displayName) : undefined}
        actions={menuActions}
        onClose={() => setMenuTarget(null)}
      />

      {/* Explication du classement, façon « Why you're seeing this post » :
          les signaux réels renvoyés par l'API, sinon la forme générique. */}
      <ActionSheet
        visible={whyTarget !== null}
        title={fr.social.whySeeingThis}
        header={
          whyTarget?.why && whyTarget.why.length > 0 ? (
            <View style={styles.whyList}>
              {whyTarget.why.map((reason) => (
                <ThemedText
                  key={reason}
                  type="small"
                  themeColor="textSecondary"
                  style={styles.whyItem}>
                  {WHY_REASON_LABELS[reason]}
                </ThemedText>
              ))}
            </View>
          ) : (
            <ThemedText type="small" themeColor="textSecondary" style={styles.whyBody}>
              {fr.social.whySeeingThisBody}
            </ThemedText>
          )
        }
        actions={[]}
        onClose={() => setWhyTarget(null)}
      />

      <PostQrSheet post={qrTarget} onClose={() => setQrTarget(null)} />

      {token ? (
        <AboutAccountSheet token={token} userId={aboutTarget} onClose={() => setAboutTarget(null)} />
      ) : null}

      {token ? (
        <SaveCollectionSheet
          token={token}
          publicationId={collectionTarget}
          onClose={() => setCollectionTarget(null)}
          onDone={(collection) => showToast(fr.social.savedInCollection(collection.name))}
        />
      ) : null}

      {/* Sélecteur de réaction : appui long sur le cœur du rail. */}
      <ActionSheet
        visible={reactionTarget !== null}
        title={fr.social.reactionPickerTitle}
        actions={REACTION_ACTIONS(reactionTarget, actions, () => setReactionTarget(null))}
        onClose={() => setReactionTarget(null)}
      />

      {/* Republication façon Instagram : republier ou citer. */}
      <ActionSheet
        visible={repostTarget !== null}
        title={fr.social.repostSheetTitle}
        actions={repostSheetActions}
        onClose={() => setRepostTarget(null)}
      />
    </View>
  );
}

/** Codes de raison de l'API → libellé français de la feuille « Pourquoi ». */
const WHY_REASON_LABELS: Record<FeedWhyReason, string> = {
  following: fr.social.whyReasonFollowing,
  reacted: fr.social.whyReasonReacted,
  commented: fr.social.whyReasonCommented,
  popular: fr.social.whyReasonPopular,
};

/** Hauteur du dégradé haut : laisse respirer les onglets sans voiler le média. */
const TOP_SCRIM_HEIGHT = 96;
/** Opacité au sommet du dégradé (0 en bas). */
const TOP_SCRIM_MAX_OPACITY = 0.42;

/**
 * Dégradé haut posé une seule fois au-dessus du pager : les onglets restent
 * lisibles sur n'importe quelle vidéo, sans bandeau opaque qui casserait le
 * plein écran. Exporté pour les surcouches plein écran qui ajoutent une
 * barre au-dessus du pager (visionneuse de la grille Découvrir).
 *
 * Rendu avec `react-native-svg` (déjà embarqué) : dégradé continu pixel par
 * pixel — les 12 bandes empilées laissaient voir leurs paliers d'opacité sur
 * les photos claires — et sans dépendance native supplémentaire.
 */
export function TopScrim({ inset = 0 }: { inset?: number }) {
  const gradientId = `top-scrim-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <View pointerEvents="none" style={[styles.topScrim, { height: TOP_SCRIM_HEIGHT + inset }]}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset={0}
              stopColor={FeedSurface.scrimBase}
              stopOpacity={TOP_SCRIM_MAX_OPACITY}
            />
            <Stop offset={1} stopColor={FeedSurface.scrimBase} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </View>
  );
}

/**
 * Actions de modération de la feuille Partager (ex- menu ⋯) : « Pas
 * intéressé » et « Masquer cet auteur » pour le contenu des autres,
 * « Supprimer » pour le sien, « Signaler » dans les deux cas.
 */
function moderationActions(
  target: FeedPost,
  actions: FeedPagerActions,
  currentUserId: string | null,
  close: () => void,
): ShareSheetAction[] {
  const own = target.author.id === currentUserId;
  const run = (fn: () => void | Promise<void>) => () => {
    close();
    void fn();
  };
  const list: ShareSheetAction[] = own
    ? []
    : [
        {
          key: 'not-interested',
          label: fr.social.notInterested,
          icon: EyeOff,
          onPress: run(() => actions.dismiss(target)),
        },
        {
          key: 'mute-author',
          label: fr.social.muteAuthor,
          icon: UserX,
          onPress: run(() => actions.muteAuthor(target)),
        },
      ];
  if (own) {
    // Post texte : compositeur complet. Photo, carrousel ou vidéo : la
    // légende seule, comme Instagram (les médias ne changent pas).
    list.push({
      key: 'edit',
      label: fr.social.editPublication,
      icon: Pencil,
      onPress: run(() => actions.edit(target)),
    });
    list.push({
      key: 'delete',
      label: fr.social.deletePublication,
      icon: Trash2,
      danger: true,
      onPress: run(() => actions.remove(target)),
    });
  }
  return list;
}

/**
 * « Signaler » : uniquement sur la publication d'autrui, comme Instagram —
 * on ne signale pas sa propre publication. Toujours en dernier, en rouge.
 */
function reportAction(
  target: FeedPost,
  actions: FeedPagerActions,
  close: () => void,
): ShareSheetAction {
  return {
    key: 'report',
    label: fr.social.reportPublication,
    icon: ShieldAlert,
    danger: true,
    onPress: () => {
      close();
      void actions.report(target);
    },
  };
}

/**
 * Menu ⋯ d'une publication, organisé comme celui d'Instagram :
 * Enregistrer, Copier le lien, Partager vers… en tête ; puis, pour la
 * publication d'autrui, « Pourquoi je vois cette publication ? », les
 * options de modération (pas intéressé, masquer l'auteur), ne plus suivre,
 * à propos du compte et Signaler en dernier. Pour sa propre publication :
 * les réglages d'auteur (épingler, J’aime, commentaires) puis modifier et
 * supprimer — jamais Signaler. Ni « Voir le profil » (l'auteur du header
 * est déjà tappable) ni QR code (il vit dans la feuille de partage).
 */
function postMenuActions(
  target: FeedPost,
  handlers: {
    own: boolean;
    save: () => void;
    copyLink: () => void;
    share: () => void;
    unfollow: () => void;
    about: () => void;
    why: () => void;
    toggleComments: () => void;
    toggleLikes: () => void;
    togglePin: () => void;
    /** Pas intéressé / masquer l'auteur, ou modifier / supprimer si auteur. */
    moderation: ShareSheetAction[];
    /** « Signaler », null sur sa propre publication. */
    report: ShareSheetAction | null;
  },
): SheetAction[] {
  const saved = target.viewer.saved === true;
  const list: SheetAction[] = [
    {
      key: 'save',
      label: saved ? fr.social.savedLabel : fr.social.saveLabel,
      icon: Bookmark,
      selected: saved,
      onPress: handlers.save,
    },
    { key: 'link', label: fr.social.copyLink, icon: Link2, onPress: handlers.copyLink },
    { key: 'share', label: fr.social.shareLabel, icon: Share2, onPress: handlers.share },
  ];
  const pushModeration = () => {
    for (const action of handlers.moderation) {
      list.push({
        key: action.key,
        label: action.label,
        icon: action.icon,
        destructive: action.danger,
        onPress: action.onPress,
      });
    }
  };
  if (handlers.own) {
    // Réglages de l'auteur, comme Instagram.
    list.push({
      key: 'pin',
      label: target.pinned ? fr.social.unpinFromProfile : fr.social.pinToProfile,
      icon: Pin,
      onPress: handlers.togglePin,
    });
    list.push({
      key: 'likes',
      label: target.hideLikeCount ? fr.social.showLikeCount : fr.social.hideLikeCount,
      icon: HeartOff,
      onPress: handlers.toggleLikes,
    });
    list.push({
      key: 'comments',
      label: target.commentsDisabled ? fr.social.turnOnComments : fr.social.turnOffComments,
      icon: MessageCircleOff,
      onPress: handlers.toggleComments,
    });
    pushModeration();
  } else {
    // « Pourquoi je vois cette publication ? », comme Instagram.
    list.push({ key: 'why', label: fr.social.whySeeingThis, icon: Sparkles, onPress: handlers.why });
    pushModeration();
    list.push({ key: 'about', label: fr.social.aboutAccount, icon: Info, onPress: handlers.about });
    // Options destructives regroupées en fin de feuille, comme Instagram :
    // se désabonner puis signaler, toutes deux en rouge.
    if (target.viewer.followingAuthor) {
      list.push({ key: 'unfollow', label: fr.social.unfollow, icon: UserMinus, destructive: true, onPress: handlers.unfollow });
    }
    if (handlers.report) {
      list.push({
        key: handlers.report.key,
        label: handlers.report.label,
        icon: handlers.report.icon,
        destructive: true,
        onPress: handlers.report.onPress,
      });
    }
  }
  return list;
}

/** Actions de republication : republier sur son profil ou citer avec avis. */
function REPOST_ACTIONS(
  target: FeedPost | null,
  actions: FeedPagerActions,
  close: () => void,
  repost: (post: FeedPost) => void,
  viewerId: string | null,
): SheetAction[] {
  if (!target) {
    return [];
  }
  // L'API refuse la republication de sa propre publication (400) : on ne
  // propose que « Citer », qui reste autorisée.
  const canRepost = target.author.id !== viewerId;
  const reposted = target.viewer.reposted === true;
  const list: SheetAction[] = [];
  if (canRepost) {
    list.push({
      key: 'repost',
      label: reposted ? fr.social.unrepostLabel : fr.social.repostLabel,
      icon: Repeat2,
      selected: reposted,
      onPress: () => {
        close();
        repost(target);
      },
    });
  }
  list.push({
    key: 'quote',
    label: fr.social.quoteLabel,
    icon: Quote,
    onPress: () => {
      close();
      router.push(`/quote/${target.id}`);
    },
  });
  return list;
}

/** Actions du sélecteur de réaction, construites pour la publication ciblée. */
function REACTION_ACTIONS(
  target: FeedPost | null,
  actions: FeedPagerActions,
  close: () => void,
): SheetAction[] {
  if (!target) {
    return [];
  }
  const pick = (kind: SocialReaction | null) => () => {
    close();
    void actions.setReaction(target, kind);
  };
  return [
    { key: 'like', label: 'J’aime', icon: Heart, selected: target.viewer.reaction === 'like', onPress: pick('like') },
    { key: 'love', label: 'J’adore', icon: Heart, selected: target.viewer.reaction === 'love', onPress: pick('love') },
    { key: 'fire', label: 'Feu', icon: Flame, selected: target.viewer.reaction === 'fire', onPress: pick('fire') },
    { key: 'clap', label: 'Bravo', icon: Star, selected: target.viewer.reaction === 'clap', onPress: pick('clap') },
    {
      key: 'none',
      label: 'Retirer ma réaction',
      icon: Trash2,
      destructive: true,
      selected: target.viewer.reaction === null,
      onPress: pick(null),
    },
  ];
}

/** Poster seul, sans lecteur : voisine non préchargée (réseau mobile). */
function VideoPoster({ post, height }: { post: FeedPost; height: number }) {
  const poster = videoPosterUrl(post);
  return (
    <View style={[styles.page, { height }]}>
      {poster ? (
        <Image source={{ uri: poster }} style={styles.surface} resizeMode="cover" />
      ) : (
        <View style={styles.surface} />
      )}
    </View>
  );
}

/** Auteurs distincts des publications fraîches, dans l'ordre d'arrivée. */
function freshUniqueAuthors(posts: FreshPostRef[]): FreshPostRef['author'][] {
  const seen = new Set<string>();
  const authors: FreshPostRef['author'][] = [];
  for (const post of posts) {
    if (!seen.has(post.author.id)) {
      seen.add(post.author.id);
      authors.push(post.author);
    }
  }
  return authors;
}

/**
 * Pastille « nouvelles publications » du fil libre : pile d'avatars d'auteurs
 * (les trois premiers, puis « +N » comme sur X), calque fixe sous la barre du
 * haut. Elle monte de la hauteur de la barre quand celle-ci se cache au
 * scroll et redescend quand elle revient — même valeur partagée
 * `feedChromeHidden`, même timing, sur le thread UI.
 */
function FreshPostsPill({
  summary,
  onPress,
}: {
  summary: FeedFreshPage;
  onPress: () => void;
}) {
  const insets = useSafeAreaInsets();
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -FLOW_TOP_BAR * feedChromeHidden.value }],
  }));
  const authors = freshUniqueAuthors(summary.posts);
  const shown = authors.slice(0, FRESH_AVATARS_SHOWN);
  const overflow = authors.length - shown.length;
  return (
    <View
      style={[styles.freshWrap, { top: insets.top + FLOW_TOP_BAR + Spacing.two }]}
      pointerEvents="box-none">
      <ReAnimated.View style={slideStyle}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={fr.social.freshPosts(summary.count)}
          style={({ pressed }) => [styles.freshPile, pressed && { opacity: 0.8 }]}>
          {shown.map((author, index) => (
            <Avatar
              key={author.id}
              name={author.displayName}
              uri={author.avatarUrl}
              size={FRESH_AVATAR_SIZE}
              style={index > 0 ? styles.freshAvatarOverlap : undefined}
            />
          ))}
          {overflow > 0 ? (
            <View
              style={[styles.freshAvatarOverlap, styles.freshOverflow]}
              accessibilityElementsHidden>
              <ThemedText type="small" style={styles.freshOverflowText}>
                {`+${overflow}`}
              </ThemedText>
            </View>
          ) : null}
        </Pressable>
      </ReAnimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flowItem: {},
  flowEnd: {
    textAlign: 'center',
    paddingVertical: Spacing.four,
  },
  page: {
    backgroundColor: FeedSurface.background,
  },
  // Poster de la voisine non préchargée : mêmes bornes que la surface native.
  surface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: TOP_SCRIM_HEIGHT,
  },
  // Calque plein écran transparent : enveloppe le dégradé haut pour le fondre
  // sans perturber son ancrage (un absolu dans un parent sans dimension se
  // replierait sur ce parent).
  chromeFadeLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
  },
  infoColumn: {
    flex: 1,
    paddingRight: Spacing.two,
  },
  endOfFeed: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  endOfFeedText: {
    color: FeedSurface.onMedia,
    fontWeight: '600',
  },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.8)',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radii.full,
  },
  toastText: {
    color: FeedSurface.onMedia,
    fontWeight: '600',
  },
  freshWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  // Pastille discrète sous la barre du haut : les avatars se chevauchent,
  // le contour reprend la couleur de la pastille pour un rendu net.
  freshPile: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  freshAvatarOverlap: {
    marginLeft: -Spacing.two,
    borderWidth: 2,
    borderColor: 'rgba(0,0,0,0.8)',
  },
  // Bulle « +N » : même empreinte qu'un avatar, teinte accent comme l'ancienne
  // pastille, pour signaler les auteurs au-delà des trois premiers.
  freshOverflow: {
    width: FRESH_AVATAR_SIZE,
    height: FRESH_AVATAR_SIZE,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.follow,
  },
  freshOverflowText: {
    color: FeedSurface.onFollow,
    fontWeight: '700',
  },
  toastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  toastAction: {
    color: FeedSurface.follow,
    fontWeight: '700',
  },
  whyBody: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
  },
  whyList: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.three,
    gap: Spacing.two,
  },
  whyItem: {
    paddingVertical: Spacing.one,
  },
});
