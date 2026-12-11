import { router } from 'expo-router';
import { useEventListener } from 'expo';
import { BadgeCheck, Ellipsis, MapPin, Volume2, VolumeX } from 'lucide-react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { StaggerReveal } from '@/components/stagger-reveal';
import { FeedSurface, Radii, Spacing, Type } from '@/constants/theme';
import { MediaAdjustmentsOverlay } from '@/features/media/media-adjustments-overlay';
import { MediaTextOverlay } from '@/features/media/media-text-overlay';
import { MediaFilterOverlay } from '@/features/media/media-filter';
import { CroppedImage } from '@/features/social/create/cropped-media';
import { mediaAspect } from '@/features/social/create/edit-crop';
import { MediaFrame } from '@/features/social/create/media-frame';
import { fr } from '@/i18n/fr';
import { formatRelativeTimestamp } from '@/lib/format';
import { resolveMediaUrl } from '@/lib/media-url';
import type { FeedPost, MediaCrop } from '@/lib/types';
import { LikedByLine } from '../liked-by-line';
import type { FeedActions, FeedActionState } from './action-rail';
import { feedText, useTextPostTones } from './feed-tokens';
import { HeartBurstOverlay } from './heart-burst';
import { PostActionBar } from './post-action-bar';
import { renderTokens } from './rich-text';
import { TextCarouselSlide } from './text-carousel-slide';
import type { FeedPageChrome } from './video-page';

/**
 * Hauteur de la barre d'onglets du fil sous la zone sûre (onglets + soulignement
 * + marges) : la réserve haute réelle est `insets.top + TOP_BAR_HEIGHT`. La
 * réserve basse est la barre d'onglets elle-même (`chrome.barInset`).
 */
const TOP_BAR_HEIGHT = 52;
/** Avatar de l'en-tête, calqué sur une publication Instagram. */
const HEADER_AVATAR = 36;
/** Écart vertical entre en-tête, photo et pied. */
const COLUMN_GAP = Spacing.two;
/** Ratios extrêmes acceptés par Instagram : 4:5 (portrait) à 1.91:1 (paysage). */
const MIN_ASPECT = 4 / 5;
const MAX_ASPECT = 1.91;
/** Estimations avant la première mesure de l'en-tête et du pied. */
const TOP_ESTIMATE = 52;
const FOOTER_ESTIMATE = 150;
/** En dessous, la photo n'est plus lisible : on accepte de rogner la légende. */
const MIN_MEDIA_HEIGHT = 200;
/** Lignes de légende avant « voir plus ». */
const CAPTION_LINES = 2;
/** Longueur au-delà de laquelle la légende propose « voir plus ». */
const CAPTION_PREVIEW_CHARS = 90;
/** Zoom maximal au pincement. */
const MAX_ZOOM = 3;
/** Ressort du carrousel : glissement sec, calage franc. */
const PAGE_SPRING = { damping: 30, stiffness: 240, mass: 0.9 } as const;
/** Le badge « 2/5 » s'efface après ce délai sans changement de photo. */
const PAGE_BADGE_VISIBLE_MS = 2500;
/**
 * Fenêtre du double-tap (j'aime) : le tap simple diffère d'autant la bascule
 * du son pour qu'un second tap l'annule, sinon chaque j'aime couperait l'audio.
 */
const DOUBLE_TAP_DELAY_MS = 280;

/**
 * Publication photo ou carrousel au format Instagram : en-tête au-dessus,
 * photo pleine largeur au ratio d'origine (borné entre 4:5 et 1.91:1),
 * actions et légende en dessous, sur le fond neutre du fil.
 *
 * - Carrousel : on glisse d'une photo à l'autre (plus de tap pour avancer) ;
 *   badge « 2/5 » dans le coin et points sous la photo.
 * - Double-tap : J'aime, avec le cœur sous le doigt.
 * - Pincement : zoom, qui revient à 1 au relâchement, comme Instagram.
 */
export function ImagePage({
  post,
  chrome,
  actions,
  state,
  likeScale,
  onDoubleTapLike,
  muted,
  onToggleMuted,
  onOpenReels,
  isOwn = false,
}: {
  post: FeedPost;
  chrome: FeedPageChrome;
  actions: FeedActions;
  state: FeedActionState;
  /** Publication du lecteur lui-même : pas de bouton « Suivre » sur soi. */
  isOwn?: boolean;
  likeScale?: Animated.Value;
  onDoubleTapLike: (point: { x: number; y: number } | null) => void;
  /** Son global du fil, partagé avec les Reels. */
  muted: boolean;
  onToggleMuted: () => void;
  /**
   * Vidéo dans le fil d'accueil : un tap sur une diapositive vidéo ouvre le
   * plein écran Reels sur cette vidéo, comme Instagram. Reçoit l'index de la
   * diapositive dans le carrousel. Sans ce rappel, le tap coupe ou remet le son.
   */
  onOpenReels?: (mediaIndex: number) => void;
}) {
  const tones = useTextPostTones();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const interactive = !chrome.hideOverlays;
  // Plein écran (Découvrir, écran de publication) : `FeedPager` superpose déjà
  // `PostInfoBlock` et `FeedActionRail` sur le média, comme pour les vidéos.
  // L'en-tête et le pied de la carte classique ne s'affichent donc pas :
  // sinon la légende et les actions apparaîtraient deux fois.
  const fullScreen = Boolean(chrome.fullScreen);
  const author = post.author;

  // L'API renvoie des chemins signés relatifs : `<Image>` exige une URL absolue.
  // `sourceIndex` garde la position dans `post.media` : le tap sur une vidéo
  // doit désigner la diapositive d'origine, pas l'entrée filtrée.
  const media = useMemo(
    () =>
      (post.media ?? [])
        .map((entry, sourceIndex) => ({ entry, sourceIndex }))
        .filter(
          ({ entry }) =>
            // Une carte texte n'entre dans le carrousel que si son contenu est
            // là : une ligne `slide_kind = 'text'` sans `text_slide` (donnée
            // ancienne, dérive de schéma) serait sinon une page vide, et un
            // rendu inconditionnel ferait jeter tout le post.
            (entry.kind === 'text' &&
              entry.slideKind === 'text' &&
              entry.textSlide != null) ||
            ((entry.kind === 'image' || entry.kind === 'video') &&
              Boolean(entry.url)),
        )
        .map(({ entry, sourceIndex }) => ({
          ...entry,
          sourceIndex,
          url: resolveMediaUrl(entry.url),
          posterUrl: resolveMediaUrl(entry.posterUrl),
        }))
        .filter((entry) => entry.kind === 'text' || Boolean(entry.url)),
    [post.media],
  );
  const total = media.length;
  const [index, setIndex] = useState(0);

  // Ratio du carrousel : celui de la première photo, borné comme Instagram.
  // Toutes les photos d'un carrousel partagent ce cadre — comme Instagram,
  // qui rogne chaque diapositive (vidéo comprise) au ratio de la première.
  const first = media[0];
  const rawAspect =
    mediaAspect(
      first?.crop ?? null,
      first?.rotation ?? 0,
      first?.width ?? 0,
      first?.height ?? 0,
    ) ?? MIN_ASPECT;
  const aspect = Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, rawAspect));

  // En-tête et pied mesurés : la photo prend son ratio s'il tient, sinon la
  // place restante (petit écran), sans jamais pousser les actions hors champ.
  const [topHeight, setTopHeight] = useState<number | null>(null);
  const [footerHeight, setFooterHeight] = useState<number | null>(null);
  const measure =
    (setter: (value: number) => void, current: number | null) => (value: number) => {
      if (current === null || Math.abs(current - value) > 1) {
        setter(Math.round(value));
      }
    };
  // Fil libre : la liste réserve déjà la place des barres, la carte n'a
  // qu'un petit écart et prend sa hauteur naturelle.
  const flow = Boolean(chrome.flow);
  const topReserved = flow || fullScreen ? Spacing.two : insets.top + TOP_BAR_HEIGHT;
  const bottomReserved = flow || fullScreen ? Spacing.four : chrome.barInset + Spacing.two;
  const available =
    flow
      ? Number.POSITIVE_INFINITY
      : fullScreen
        // Plein écran : pas d'en-tête ni de pied à réserver, la photo peut
        // occuper tout l'espace utile (comme une vidéo).
        ? chrome.height - topReserved - bottomReserved
        : chrome.height -
          topReserved -
          bottomReserved -
          (topHeight ?? TOP_ESTIMATE) -
          (interactive ? (footerHeight ?? FOOTER_ESTIMATE) : 0) -
          COLUMN_GAP * 2;
  // Le cadre garde toujours le ratio du média (borné 4:5 – 1.91:1), comme
  // Instagram : quand la hauteur manque, il rétrécit en largeur et se centre,
  // au lieu de rogner la photo dans un cadre plus plat.
  const fullHeight = windowWidth / aspect;
  // Plein écran (visionneuse du profil ou de Découvrir) : la photo occupe
  // toute la place, quitte à être rognée, comme une vidéo. Garder le ratio
  // dans une visionneuse laissait une photo presque seule au milieu du noir,
  // alors que la vignette voisine, elle, remplissait l'écran.
  const mediaHeight = fullScreen
    ? Math.round(available)
    : Math.round(Math.max(MIN_MEDIA_HEIGHT, Math.min(fullHeight, available)));
  const mediaWidth = fullScreen
    ? Math.round(windowWidth)
    : Math.round(Math.min(windowWidth, mediaHeight * aspect));

  // Média visible : une vidéo de carrousel réagit au tap (son) et à l'appui
  // long (pause), comme les Reels.
  const currentIsVideo = media[index]?.kind === 'video';
  const [held, setHeld] = useState(false);
  const onToggleSound = () => {
    if (!currentIsVideo) {
      return;
    }
    if (onOpenReels) {
      onOpenReels(media[index]?.sourceIndex ?? index);
    } else {
      onToggleMuted();
    }
  };

  // --- Carrousel : glisser horizontal, comme la carte texte multi-pages ---
  const lastIndex = Math.max(0, total - 1);
  const translateX = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const dragOrigin = useSharedValue(0);
  // La largeur peut changer (rotation) : la rangée est recalée sur la photo.
  useEffect(() => {
    translateX.value = -index * mediaWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaWidth]);

  // --- Zoom au pincement : revient à 1 au relâchement ---
  const zoom = useSharedValue(1);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);

  const pan = Gesture.Pan()
    .enabled(total > 1)
    .activeOffsetX([-8, 8])
    .failOffsetY([-24, 24])
    .onStart((event) => {
      dragStart.value = translateX.value;
      dragOrigin.value = event.translationX;
    })
    .onUpdate((event) => {
      const next = dragStart.value + (event.translationX - dragOrigin.value);
      const min = -lastIndex * mediaWidth;
      // eslint-disable-next-line react-hooks/immutability
      translateX.value =
        next > 0 ? next * 0.35 : next < min ? min + (next - min) * 0.35 : next;
    })
    .onEnd((event) => {
      const fling = event.velocityX * 0.18;
      const target = Math.min(
        lastIndex,
        Math.max(0, Math.round(-(translateX.value + fling) / mediaWidth)),
      );
      // eslint-disable-next-line react-hooks/immutability
      translateX.value = withSpring(-target * mediaWidth, {
        ...PAGE_SPRING,
        velocity: event.velocityX,
      });
      runOnJS(setIndex)(target);
    });

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      focalX.value = event.focalX - mediaWidth / 2;
      focalY.value = event.focalY - mediaHeight / 2;
    })
    .onUpdate((event) => {
      zoom.value = Math.min(MAX_ZOOM, Math.max(1, event.scale));
    })
    .onEnd(() => {
      zoom.value = withTiming(1, { duration: 180 });
    });

  // Annulation du son différé (hors visionneuse) : le double-tap j'aime ne
  // doit pas couper le son au premier tap.
  const pendingSoundRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Diffère/annule le son (hors visionneuse) : le double-tap j'aime ne doit
  // pas couper le son au premier tap. Les refs ne sont touchées que depuis
  // un geste utilisateur, jamais pendant le render — le compilateur ne peut
  // pas le déduire à travers `runOnJS`, d'où les dérogations ci-dessous.
  const scheduleSoundToggle = () => {
    if (pendingSoundRef.current) {
      clearTimeout(pendingSoundRef.current);
    }
    pendingSoundRef.current = setTimeout(onToggleSound, DOUBLE_TAP_DELAY_MS);
  };
  const cancelSoundToggle = () => {
    if (pendingSoundRef.current) {
      clearTimeout(pendingSoundRef.current);
      pendingSoundRef.current = null;
    }
  };

  // Tap simple : agit IMMÉDIATEMENT (composition Simultaneous, pas Exclusive
  // — aucune attente de la fenêtre du double-tap). En visionneuse, il masque
  // ou réaffiche les surcouches sur-le-champ ; un double-tap corrige derrière
  // (j'aime + réaffichage — le cœur couvre le micro-rebond du fondu).
  const singleTap = Gesture.Tap()
    .maxDuration(250)
    // eslint-disable-next-line react-hooks/refs -- refs touchées uniquement depuis un geste utilisateur
    .onEnd((_event, success) => {
      if (success) {
        if (fullScreen && chrome.onToggleChrome) {
          runOnJS(chrome.onToggleChrome)();
        } else {
          runOnJS(scheduleSoundToggle)();
        }
      }
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(DOUBLE_TAP_DELAY_MS)
    // eslint-disable-next-line react-hooks/refs -- refs touchées uniquement depuis un geste utilisateur
    .onEnd((event, success) => {
      if (success) {
        runOnJS(onDoubleTapLike)({ x: event.x, y: event.y });
        runOnJS(cancelSoundToggle)();
        if (fullScreen && chrome.onShowChrome) {
          runOnJS(chrome.onShowChrome)();
        }
      }
    });
  const hold = Gesture.LongPress()
    .minDuration(300)
    .onStart(() => {
      runOnJS(setHeld)(true);
    })
    .onFinalize(() => {
      runOnJS(setHeld)(false);
    });

  const gestures = Gesture.Simultaneous(
    pinch,
    hold,
    Gesture.Race(pan, Gesture.Simultaneous(doubleTap, singleTap)),
  );

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const zoomStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: focalX.value },
      { translateY: focalY.value },
      { scale: zoom.value },
      { translateX: -focalX.value },
      { translateY: -focalY.value },
    ],
  }));

  /** Changement de photo sans glisser (lecteur d'écran). */
  const goTo = (next: number) => {
    const target = Math.min(lastIndex, Math.max(0, next));
    if (target === index) {
      return;
    }
    // eslint-disable-next-line react-hooks/immutability
    translateX.value = withSpring(-target * mediaWidth, PAGE_SPRING);
    setIndex(target);
  };

  // Badge « 2/5 » : visible au changement de photo, puis il s'efface.
  const [badgeOpacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (total < 2) {
      return;
    }
    const animation = Animated.sequence([
      Animated.timing(badgeOpacity, { toValue: 1, duration: 120, useNativeDriver: true }),
      Animated.delay(PAGE_BADGE_VISIBLE_MS),
      Animated.timing(badgeOpacity, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [badgeOpacity, index, total]);

  // Légende : nom en gras puis texte, repliée sur deux lignes (« voir plus »).
  const caption = (post.caption ?? '').trim();
  const [expanded, setExpanded] = useState(false);
  // Estimation simple : au-delà de ~90 caractères ou de deux lignes, la
  // légende ne tient pas sur deux lignes et propose « voir plus ».
  const captionTruncated =
    caption.length > CAPTION_PREVIEW_CHARS || caption.split('\n').length > CAPTION_LINES;

  const current = media[index] ?? first;

  return (
    <View
      style={[
        styles.page,
        {
          height: flow ? undefined : chrome.height,
          backgroundColor: tones.surface,
          paddingTop: topReserved,
          paddingBottom: bottomReserved,
        },
      ]}>
      <View style={styles.column}>
        {/* En-tête : republication, avatar rond, nom + badge + date, lieu,
            « Suivre » en texte et menu ⋯. Absent en plein écran : le pager
            superpose `PostInfoBlock` à la place. */}
        {fullScreen ? null : (
        <StaggerReveal>
        <View
          style={styles.top}
          onLayout={(event) => measure(setTopHeight, topHeight)(event.nativeEvent.layout.height)}>
          {post.repostedBy ? (
            <Pressable
              onPress={() => router.push(`/user/${post.repostedBy!.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`Voir le profil de ${post.repostedBy.displayName}`}
              style={({ pressed }) => pressed && styles.pressed}>
              <ThemedText style={[feedText.caption, styles.repostedBy, { color: tones.textSoft }]}>
                {fr.social.republishedBy(post.repostedBy.displayName)}
              </ThemedText>
            </Pressable>
          ) : null}
          <View style={styles.header}>
            <Pressable
              onPress={actions.onOpenProfile}
              accessibilityRole="button"
              accessibilityLabel={`Voir le profil de ${author.displayName}${
                author.verified ? `, ${fr.social.verifiedAccount}` : ''
              }`}
              style={({ pressed }) => [styles.authorRow, pressed && styles.pressed]}>
              <Avatar
                name={author.displayName}
                uri={resolveMediaUrl(author.avatarUrl)}
                size={HEADER_AVATAR}
              />
              <View style={styles.authorText}>
                <View style={styles.authorLine}>
                  <ThemedText numberOfLines={1} style={[styles.authorName, { color: tones.text }]}>
                    {author.displayName}
                  </ThemedText>
                  {author.verified ? (
                    <Icon icon={BadgeCheck} size={15} color={tones.verified} strokeWidth={2.4} />
                  ) : null}
                  {/* La date rejoint la localisation sur la ligne du bas
                      quand elle existe ; sinon elle reste sur la ligne du nom. */}
                  {post.location ? null : (
                    <ThemedText numberOfLines={1} style={[styles.authorMeta, { color: tones.textSoft }]}>
                      · {formatRelativeTimestamp(post.createdAt)}
                      {post.editedAt ? ` · ${fr.social.postEdited}` : ''}
                    </ThemedText>
                  )}
                </View>
                {post.location ? (
                  <View style={styles.locationInline}>
                    <Icon icon={MapPin} size={11} color={tones.textSoft} />
                    {/* Le lieu tronque seul : la date, en fin de ligne, reste
                        toujours entièrement visible. */}
                    <ThemedText
                      numberOfLines={1}
                      style={[styles.authorMeta, styles.locationText, { color: tones.textSoft }]}>
                      {post.location}
                    </ThemedText>
                    <ThemedText
                      numberOfLines={1}
                      style={[styles.authorMeta, styles.locationDate, { color: tones.textSoft }]}>
                      {' '}· {formatRelativeTimestamp(post.createdAt)}
                      {post.editedAt ? ` · ${fr.social.postEdited}` : ''}
                    </ThemedText>
                  </View>
                ) : null}
              </View>
            </Pressable>
            <View style={styles.headerActions}>
              {actions.onFollow && !isOwn ? (
                <Pressable
                  onPress={actions.onFollow}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Suivre ${author.displayName}`}
                  style={({ pressed }) => pressed && styles.pressed}>
                  <ThemedText style={[styles.followText, { color: FeedSurface.follow }]}>
                    {fr.social.follow}
                  </ThemedText>
                </Pressable>
              ) : null}
              <Pressable
                onPress={actions.onMore ?? actions.onShare}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={fr.social.shareMoreOptions}
                style={({ pressed }) => pressed && styles.pressed}>
                <Icon icon={Ellipsis} size={20} color={tones.text} />
              </Pressable>
            </View>
          </View>
          {caption ? (
            <Pressable
              onPress={() => setExpanded((value) => !value)}
              disabled={!captionTruncated && !expanded}
              accessibilityRole={captionTruncated || expanded ? 'button' : undefined}>
              <ThemedText
                numberOfLines={expanded ? undefined : CAPTION_LINES}
                style={[styles.caption, { color: tones.text }]}>
                {renderTokens(caption, [styles.caption, styles.token, { color: tones.accent }], {
                  interactive: true,
                })}
              </ThemedText>
              {captionTruncated && !expanded ? (
                <ThemedText style={[styles.caption, { color: tones.textSoft }]}>
                  {fr.social.seeMore}
                </ThemedText>
              ) : null}
            </Pressable>
          ) : null}
        </View>
        </StaggerReveal>
        )}

        {/* Photo pleine largeur au ratio d'origine (borné). */}
        <GestureDetector gesture={gestures}>
          <View
            style={[
              styles.media,
              { width: mediaWidth, height: mediaHeight, alignSelf: 'center' },
            ]}
            accessible
            accessibilityRole="image"
            accessibilityLabel={
              (current?.altText ?? caption) ||
              (total > 1 ? fr.social.photoOf(index + 1, total) : fr.social.photo)
            }
            accessibilityHint={currentIsVideo ? fr.social.reelGestureA11y : fr.social.photoHint}>
            <Reanimated.View style={[StyleSheet.absoluteFill, zoomStyle]}>
              <Reanimated.View style={[styles.row, { width: mediaWidth * Math.max(1, total) }, rowStyle]}>
                {media.map((entry, slide) => (
                  <View
                    key={entry.id ?? entry.assetId ?? `slide-${slide}`}
                    style={{ width: mediaWidth, height: mediaHeight }}>
                    {entry.kind === 'text' ? (
                      // Le filtre ci-dessus écarte les cartes sans contenu ; ce
                      // garde reste pour le typage et pour qu'aucune dérive de
                      // données ne puisse faire tomber la page.
                      entry.textSlide != null ? (
                        <TextCarouselSlide
                          textSlide={entry.textSlide}
                          width={mediaWidth}
                          height={mediaHeight}
                        />
                      ) : null
                    ) : entry.kind === 'video' ? (
                      <>
                        {/* Le poster statique reste monté **sous** le lecteur :
                            à l'activation de la page, le lecteur et son propre
                            poster se montent par-dessus sans jamais découvrir
                            le fond sombre de la boîte média — c'est cette
                            bascule qui produisait le flash. Quel que soit le
                            retard du décodeur, une image reste affichée. */}
                        {entry.posterUrl ? (
                          <CroppedImage
                            uri={entry.posterUrl}
                            crop={entry.crop}
                            rotation={entry.rotation}
                            mirrored={entry.mirrored}
                            naturalWidth={entry.width}
                            naturalHeight={entry.height}
                            width={mediaWidth}
                            height={mediaHeight}
                          />
                        ) : null}
                        {/* Une seule vidéo vivante dans l'app : la page visible
                            du carrousel, sur la page active du fil. */}
                        {chrome.isActive && slide === index && !chrome.hideOverlays ? (
                          <CarouselVideo
                            uri={entry.url!}
                            posterUrl={entry.posterUrl}
                            crop={entry.crop}
                            rotation={entry.rotation}
                            mirrored={entry.mirrored}
                            naturalWidth={entry.width}
                            naturalHeight={entry.height}
                            width={mediaWidth}
                            height={mediaHeight}
                            muted={muted}
                            paused={held}
                          />
                        ) : null}
                      </>
                    ) : (
                      // Cadrage enregistré à la publication, rejoué à
                      // l'identique : même calcul que l'aperçu de création.
                      // Pleine résolution uniquement près de la diapo active
                      // (±1) ; vignette légère ailleurs pour éviter de décoder
                      // tout le carrousel en mémoire d'un coup.
                      <CroppedImage
                        uri={Math.abs(slide - index) <= 1 ? entry.url : (entry.thumbUrl ?? entry.url)}
                        crop={entry.crop}
                        rotation={entry.rotation}
                        mirrored={entry.mirrored}
                        naturalWidth={entry.width}
                        naturalHeight={entry.height}
                        width={mediaWidth}
                        height={mediaHeight}
                        transition={120}
                      />
                    )}
                    {/* Réglages puis filtre choisis à la publication : mêmes
                        calques que l'éditeur, à la même intensité. */}
                    <MediaAdjustmentsOverlay adjustments={entry.adjustments} />
                    <MediaFilterOverlay
                      filterKey={post.mediaFilter}
                      intensity={post.mediaFilterIntensity ?? 100}
                    />
                    {/* Texte incrusté choisi à la publication : au-dessus du
                        filtre, pour qu'il garde son blanc. */}
                    <MediaTextOverlay
                      text={entry.text}
                      width={mediaWidth}
                      scale={entry.textScale}
                      font={entry.textFont}
                      color={entry.textColor}
                      textStyle={entry.textStyle}
                      textAlign={entry.textAlign}
                      x={entry.textX}
                      y={entry.textY}
                      rotation={entry.textRotation}
                      textAnimation={entry.textAnimation}
                      textEffect={entry.textEffect}
                    />
                  </View>
                ))}
              </Reanimated.View>
            </Reanimated.View>

            {total > 1 ? (
              <Animated.View
                pointerEvents="none"
                importantForAccessibility="no-hide-descendants"
                style={[styles.pageIndicator, { opacity: badgeOpacity }]}>
                <ThemedText type="caption" style={styles.pageIndicatorText}>
                  {fr.social.textPageIndicator(index + 1, total)}
                </ThemedText>
              </Animated.View>
            ) : null}

            {currentIsVideo ? (
              <Pressable
                onPress={onToggleMuted}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityState={{ selected: muted }}
                accessibilityLabel={muted ? fr.social.soundOn : fr.social.soundOff}
                style={({ pressed }) => [styles.soundButton, pressed && styles.pressed]}>
                <Icon icon={muted ? VolumeX : Volume2} size={14} color={FeedSurface.onMedia} />
              </Pressable>
            ) : null}

            <HeartBurstOverlay burstKey={chrome.burstKey} point={chrome.burstPoint} />
          </View>
        </GestureDetector>

        {/* Pied : actions, points du carrousel au centre, « Aimé par »,
            commentaires. Masqué sous la feuille de commentaires, et absent en
            plein écran : le pager superpose `FeedActionRail` à la place — les
            points du carrousel restent affichés par le badge « 2/5 » du média
            (voir plus bas), comme sur les Reels. */}
        {interactive && !fullScreen ? (
          <View
            style={styles.footer}
            onLayout={(event) =>
              measure(setFooterHeight, footerHeight)(event.nativeEvent.layout.height)
            }>
            {/* Points du carrousel entre la photo et la barre d'actions,
                comme Instagram — pas après la barre. */}
            {total > 1 ? (
              <View
                style={styles.dots}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={fr.social.photoOf(index + 1, total)}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={(event) =>
                  goTo(event.nativeEvent.actionName === 'increment' ? index + 1 : index - 1)
                }>
                {media.map((entry, dotIndex) => (
                  <View
                    key={entry.id ?? entry.assetId ?? `dot-${dotIndex}`}
                    style={[
                      styles.dot,
                      { backgroundColor: dotIndex === index ? tones.accent : tones.textFaint },
                    ]}
                  />
                ))}
              </View>
            ) : null}
            <PostActionBar
              post={post}
              reacted={state.reacted}
              saved={state.saved}
              reposted={state.reposted}
              likeScale={likeScale}
              onToggleLike={actions.onToggleLike}
              onPickReaction={actions.onPickReaction}
              onOpenComments={actions.onOpenComments}
              onToggleSave={actions.onToggleSave}
              onPickCollection={actions.onPickCollection}
              onToggleRepost={actions.onToggleRepost}
              onShare={actions.onShare}
            />
            <LikedByLine post={post} color={tones.text} />
            {post.counters.comments > 0 ? (
              <Pressable
                onPress={actions.onOpenComments}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={fr.social.viewComments(post.counters.comments)}
                style={({ pressed }) => pressed && styles.pressed}>
                <ThemedText style={[styles.metaLink, { color: tones.textSoft }]}>
                  {fr.social.viewComments(post.counters.comments)}
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Vidéo d'un carrousel : lecture en boucle, son selon le fil, poster tant que
 * la première image n'est pas décodée. Montée seulement pour la page visible
 * du carrousel sur la page active du fil — une seule `VideoView` vivante dans
 * l'app, comme `VideoPage` (conflit natif d'expo-video sinon).
 */
/** Cadence des `timeUpdate` du lecteur du carrousel (révélation du poster). */
const CAROUSEL_TIME_UPDATE_S = 0.25;
/**
 * Effacement du poster du carrousel : la lecture démarre **sous** la couverture
 * et celle-ci ne s'efface qu'une fois la lecture avancée, quand le contenu
 * réel est à l'écran. Le poster étant extrait à ~10 % de la vidéo, les
 * premières images à t=0 sont souvent plus sombres : révélé immédiatement,
 * elles formaient le flash avant la lecture.
 */
const REVEAL_S = 0.4;
const POSTER_FADE_MS = 220;

function CarouselVideo({
  uri,
  posterUrl,
  crop,
  rotation,
  mirrored = false,
  naturalWidth,
  naturalHeight,
  width,
  height,
  muted,
  paused,
}: {
  uri: string;
  posterUrl: string | null;
  crop: MediaCrop | null;
  rotation: number;
  mirrored?: boolean;
  naturalWidth: number | null;
  naturalHeight: number | null;
  width: number;
  height: number;
  muted: boolean;
  paused: boolean;
}) {
  const player = useVideoPlayer({ uri, useCaching: true }, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    // Cadence rapprochée : la révélation du poster (cf. `REVEAL_S`) doit
    // réagir vite au démarrage de la lecture.
    instance.timeUpdateEventInterval = CAROUSEL_TIME_UPDATE_S;
    instance.play();
  });
  const [firstFrame, setFirstFrame] = useState(false);
  // Le poster ne saute pas au premier frame : il couvre le démarrage réel de
  // la lecture et ne s'efface en fondu qu'une fois le contenu réel à l'écran.
  // Le poster est extrait à ~10 % de la vidéo (pour éviter les fondus noirs),
  // donc les premières images à t=0 sont souvent plus sombres que lui —
  // révélé trop tôt, elles formaient le flash avant la lecture.
  const [revealed, setRevealed] = useState(false);
  const [posterGone, setPosterGone] = useState(false);
  const posterOpacity = useMemo(() => new Animated.Value(1), []);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (currentTime >= REVEAL_S && !revealed && firstFrame) {
      setRevealed(true);
    }
  });
  useEffect(() => {
    if (!revealed || posterGone) {
      return;
    }
    const animation = Animated.timing(posterOpacity, {
      toValue: 0,
      duration: POSTER_FADE_MS,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) {
        setPosterGone(true);
      }
    });
    return () => animation.stop();
  }, [posterGone, posterOpacity, revealed]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [muted, player]);
  useEffect(() => {
    if (paused) {
      player.pause();
    } else {
      player.play();
    }
  }, [paused, player]);
  return (
    <MediaFrame
      crop={crop}
      rotation={rotation}
      mirrored={mirrored}
      naturalWidth={naturalWidth}
      naturalHeight={naturalHeight}
      width={width}
      height={height}>
      <View style={StyleSheet.absoluteFill}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          nativeControls={false}
          surfaceType="textureView"
          pointerEvents="none"
          onFirstFrameRender={() => setFirstFrame(true)}
        />
        {!posterGone && posterUrl ? (
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { opacity: posterOpacity }]}>
            <Image
              source={{ uri: posterUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          </Animated.View>
        ) : null}
      </View>
    </MediaFrame>
  );
}

const styles = StyleSheet.create({
  soundButton: {
    position: 'absolute',
    right: Spacing.two,
    bottom: Spacing.two,
    width: 28,
    height: 28,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  page: {
    overflow: 'hidden',
    justifyContent: 'center',
  },
  column: {
    alignSelf: 'stretch',
    gap: COLUMN_GAP,
  },
  top: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    // flex-start : « Suivre » et « ⋯ » se posent sur la ligne du nom,
    // au-dessus de la ligne localisation/date, comme Instagram.
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  authorRow: {
    flexDirection: 'row',
    // flex-start : l'avatar et la première ligne de texte (nom) partagent
    // le même sommet, alignés avec « Suivre » / « ⋯ ».
    alignItems: 'flex-start',
    gap: Spacing.two,
    flexShrink: 1,
  },
  authorText: {
    flexShrink: 1,
  },
  authorLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    flexShrink: 1,
  },
  authorName: {
    ...Type.body,
    fontWeight: '700',
    flexShrink: 1,
  },
  authorMeta: {
    ...Type.caption,
    opacity: 0.8,
  },
  locationInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
    flexShrink: 1,
  },
  locationText: {
    flexShrink: 1,
  },
  // La date ne doit jamais tronquer : c'est le lieu qui s'efface en premier.
  locationDate: {
    flexShrink: 0,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  followText: {
    ...Type.body,
    fontWeight: '700',
  },
  repostedBy: {
    fontWeight: '600',
  },
  media: {
    overflow: 'hidden',
    // Place réservée au média : une teinte de surface, jamais le noir du fil —
    // sinon le bloc occupe l'écran en noir pendant le décodage et se lit comme
    // un écran noir entre le squelette et la publication.
    backgroundColor: FeedSurface.mediaLoading,
  },
  row: {
    flexDirection: 'row',
    height: '100%',
  },
  pageIndicator: {
    position: 'absolute',
    top: Spacing.two,
    right: Spacing.two,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  pageIndicatorText: {
    color: FeedSurface.onMedia,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  footer: {
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.one,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  caption: {
    ...Type.caption,
  },
  token: {
    fontWeight: '700',
  },
  metaLink: {
    ...Type.caption,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.75,
  },
});
