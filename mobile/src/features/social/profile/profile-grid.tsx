import { Image } from "expo-image";

import { resolveMediaUrl } from "@/lib/media-url";
import {
  Bookmark,
  Clapperboard,
  Eye,
  Heart,
  Images,
  Image as ImageIcon,
  LayoutGrid,
  MessageCircle,
  Pin,
  Play,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/icon";
import { ThemedText } from "@/components/themed-text";
import {
  FeedSurface,
  MediaSurface,
  Motion,
  ProfileMetrics,
  Radii,
  Spacing,
  TabBarHeight,
  Type,
} from "@/constants/theme";
import { MediaAdjustmentsOverlay } from "@/features/media/media-adjustments-overlay";
import { MediaTextOverlay } from "@/features/media/media-text-overlay";
import { MediaFilterOverlay } from "@/features/media/media-filter";
import { CroppedImage } from "@/features/social/create/cropped-media";
import { useTheme } from "@/hooks/use-theme";
import { fr } from "@/i18n/fr";
import { formatCompactCount } from "@/lib/format";
import type { FeedPost, PublicationMedia } from "@/lib/types";
import {
  extraMediaCount,
  primaryMedia,
} from "@/features/social/feed/pager/feed-media";
import type {
  GridTabKey,
  ProfileGridPages,
  TabPageState,
} from "./use-profile-grid-pages";

/** Colonnes de la grille, comme la grille de profil Instagram. */
const COLUMNS = 3;
/** Distance au bord avant de charger la page suivante. */
const LOAD_MORE_THRESHOLD = 240;
/**
 * Vignettes chauffées par onglet après le chargement de la première page.
 * Une page en compte une vingtaine : on ne précharge pas au-delà, la suite
 * arrive au défilement.
 */
const THUMBNAIL_PREFETCH_LIMIT = 20;

interface TabConfig {
  key: GridTabKey;
  icon: LucideIcon;
  label: string;
  /** Réservé au propriétaire : ses enregistrements et ses publications aimées. */
  ownOnly: boolean;
}

const TABS: TabConfig[] = [
  {
    key: "posts",
    icon: LayoutGrid,
    label: fr.social.publicationsTitle,
    ownOnly: false,
  },
  {
    key: "photos",
    icon: ImageIcon,
    label: fr.social.photosTitle,
    ownOnly: false,
  },
  {
    key: "videos",
    icon: Clapperboard,
    label: fr.social.videosTitle,
    ownOnly: false,
  },
  { key: "saved", icon: Bookmark, label: fr.social.savedTitle, ownOnly: true },
  { key: "liked", icon: Heart, label: fr.social.likedTitle, ownOnly: true },
];

function thumbnail(post: FeedPost): {
  uri: string | null;
  media: PublicationMedia | null;
} {
  const media = primaryMedia(post);
  if (!media) {
    return { uri: null, media: null };
  }
  // L'API sert des chemins relatifs signés (`/social-cdn/…`) : résolus vers
  // l'origine API de l'appareil (voir `resolveMediaUrl`), sinon l'image ne
  // charge jamais hors du réseau du serveur.
  const raw = media.kind === "video" ? media.posterUrl : (media.thumbUrl ?? media.url);
  return { uri: resolveMediaUrl(raw), media };
}

/** Vignette de grille : média carré, pastilles vidéo/carrousel/épinglé. */
function GridCell({
  post,
  width,
  height,
  onPress,
}: {
  post: FeedPost;
  width: number;
  height: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { uri, media } = thumbnail(post);
  const extras = extraMediaCount(post);

  // Compteurs de la vignette, comme Instagram et TikTok : j'aime, commentaires,
  // vues. Un compteur à zéro est masqué (une vignette presque vide de chiffres
  // n'apprend rien) — un compte qui masque ses j'aime renvoie déjà 0.
  const stats = [
    post.counters.likes > 0
      ? {
          key: "likes",
          icon: Heart,
          value: post.counters.likes,
          label: fr.social.gridLikes(post.counters.likes),
        }
      : null,
    post.counters.comments > 0
      ? {
          key: "comments",
          icon: MessageCircle,
          value: post.counters.comments,
          label: fr.social.gridComments(post.counters.comments),
        }
      : null,
    post.counters.views > 0
      ? {
          key: "views",
          icon: Eye,
          value: post.counters.views,
          label: fr.social.gridViews(post.counters.views),
        }
      : null,
  ].filter((stat) => stat !== null);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        stats.length > 0
          ? `${fr.social.postTitle}, ${stats.map((stat) => stat.label).join(", ")}`
          : fr.social.postTitle
      }
      style={({ pressed }) => [
        styles.cell,
        { width, height, backgroundColor: theme.backgroundElement },
        pressed && styles.pressed,
      ]}
    >
      {uri ? (
        <>
          <CroppedImage
            uri={uri}
            crop={media?.crop}
            rotation={media?.rotation}
            mirrored={media?.mirrored}
            naturalWidth={media?.width}
            naturalHeight={media?.height}
            width={width}
            height={height}
            transition={120}
            accessibilityLabel={media?.altText ?? fr.social.postTitle}
          />
          <MediaAdjustmentsOverlay adjustments={media?.adjustments} />
          <MediaFilterOverlay
            filterKey={post.mediaFilter}
            intensity={post.mediaFilterIntensity ?? 100}
          />
          {/* Texte incrusté : la vignette montre la composition publiée. */}
          <MediaTextOverlay
            text={media?.text}
            width={width}
            scale={media?.textScale}
            font={media?.textFont}
            color={media?.textColor}
            textStyle={media?.textStyle}
            textAlign={media?.textAlign}
            x={media?.textX}
            y={media?.textY}
            rotation={media?.textRotation}
            textAnimation={media?.textAnimation}
            textEffect={media?.textEffect}
          />
        </>
      ) : (
        <View style={styles.textPost}>
          <ThemedText numberOfLines={4} style={styles.textCaption}>
            {post.caption ?? ""}
          </ThemedText>
        </View>
      )}

      {post.pinned ? (
        <View style={[styles.badge, styles.badgeTopLeft]}>
          <Icon icon={Pin} size={11} color={FeedSurface.onMedia} />
        </View>
      ) : null}
      {media?.kind === "video" ? (
        // En haut à droite : le bas de la vignette est occupé par les compteurs.
        <View style={[styles.badge, styles.badgeTopRight]}>
          <Icon
            icon={Play}
            size={11}
            color={FeedSurface.onMedia}
            fill={FeedSurface.onMedia}
          />
        </View>
      ) : extras > 0 ? (
        <View style={[styles.badge, styles.badgeTopRight]}>
          <Icon icon={Images} size={11} color={FeedSurface.onMedia} />
        </View>
      ) : null}

      {/* Compteurs en bas de la vignette : une bande sombre d'un seul tenant
          garde les chiffres lisibles sur les photos claires, comme Instagram. */}
      {stats.length > 0 ? (
        <View style={styles.stats} accessibilityElementsHidden>
          {stats.map((stat) => (
            <View key={stat.key} style={styles.stat}>
              <Icon icon={stat.icon} size={11} color={FeedSurface.onMedia} />
              <ThemedText style={styles.statValue}>
                {formatCompactCount(stat.value)}
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

/** Contenu d'un onglet : grille paginée, défilement propre à l'onglet. */
const GridTab = memo(function GridTab({
  kind,
  active,
  page,
  onNeedLoad,
  onLoadMore,
  onOpenPost,
}: {
  kind: GridTabKey;
  active: boolean;
  page: TabPageState;
  onNeedLoad: (kind: GridTabKey) => void;
  onLoadMore: (kind: GridTabKey) => void;
  onOpenPost: (kind: GridTabKey, index: number) => void;
}) {
  const [gridWidth, setGridWidth] = useState(0);
  const insets = useSafeAreaInsets();
  const items = page.items;
  const cursor = page.cursor;
  const loadingMore = page.loadingMore;

  const onGridLayout = useCallback((event: LayoutChangeEvent) => {
    setGridWidth(event.nativeEvent.layout.width);
  }, []);

  // Chargement différé au premier affichage de l'onglet.
  useEffect(() => {
    if (active && items === null) {
      onNeedLoad(kind);
    }
  }, [active, items, onNeedLoad, kind]);

  const onScroll = useCallback(
    (event: {
      nativeEvent: {
        contentOffset: { y: number };
        contentSize: { height: number };
        layoutMeasurement: { height: number };
      };
    }) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      if (
        cursor &&
        !loadingMore &&
        contentOffset.y + layoutMeasurement.height >=
          contentSize.height - LOAD_MORE_THRESHOLD
      ) {
        onLoadMore(kind);
      }
    },
    [cursor, loadingMore, onLoadMore, kind],
  );

  if (items === null) {
    return <View style={styles.empty} />;
  }
  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <ThemedText type="small" themeColor="textSecondary">
          {fr.social.gridEmpty}
        </ThemedText>
      </View>
    );
  }

  const cellWidth = gridWidth > 0 ? gridWidth / COLUMNS : 0;
  // Hauteur 3:4 explicite : plus fiable que aspectRatio dans une grille
  // flexWrap (le ratio seul laissait les cellules carrées sur certains
  // rendus).
  const cellHeight =
    cellWidth > 0 ? cellWidth / ProfileMetrics.gridCellAspectRatio : 0;

  return (
    <ScrollView
      style={styles.tabScroll}
      contentContainerStyle={[
        styles.grid,
        // La barre d'onglets du bas recouvre le bas de la grille : on réserve
        // sa place pour que la dernière rangée reste accessible.
        { paddingBottom: TabBarHeight + insets.bottom + Spacing.two },
      ]}
      onLayout={onGridLayout}
      onScroll={onScroll}
      scrollEventThrottle={200}
      // Pas de nestedScrollEnabled : le geste reste à la grille jusqu'au
      // bout. Pour défiler la page, le doigt doit être hors de la zone
      // vignettes (zone d'infos ou rangée d'onglets).
      showsVerticalScrollIndicator={false}
    >
      {cellWidth > 0
        ? items.map((post, index) => (
            <GridCell
              key={post.id}
              post={post}
              width={cellWidth}
              height={cellHeight}
              onPress={() => onOpenPost(kind, index)}
            />
          ))
        : null}
      {loadingMore ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.more}>
          …
        </ThemedText>
      ) : null}
    </ScrollView>
  );
});

/**
 * Grille de profil façon Instagram : onglets Publications / Photos / Vidéos
 * (+ Enregistrés / Aimés sur son propre profil). Occupant
 * `ProfileMetrics.gridHeightRatio` de l'écran, placée en dernier élément du
 * flux : elle suit le scroll des infos puis défile indépendamment.
 *
 * Les données des onglets viennent de `useProfileGridPages` (appelé par
 * l'écran) : la même liste alimente la visionneuse plein écran montée par
 * l'écran via `onOpenPost` — les actions prises dedans (like, save…)
 * mettent à jour les vignettes au retour.
 */
export function ProfileGrid({
  grid,
  isOwn,
  onOpenPost,
  onContentTouchChange,
}: {
  /** Pages des onglets, partagé avec la visionneuse de l'écran. */
  grid: ProfileGridPages;
  /** Affiche les onglets « Enregistrés » et « Aimés » (propriétaire seul). */
  isOwn: boolean;
  /** Tap sur une vignette : l'écran ouvre la visionneuse à cet index. */
  onOpenPost: (kind: GridTabKey, index: number) => void;
  /**
   * Signale qu'un geste a commencé/fini dans la zone vignettes : l'écran
   * doit alors geler le scroll de la page, la grille gardant le geste.
   */
  onContentTouchChange?: (inside: boolean) => void;
}) {
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const translateX = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const dragIndex = useSharedValue(0);

  const tabs = TABS.filter((tab) => isOwn || !tab.ownOnly);
  const safeIndex = Math.min(
    Math.max(activeIndex, 0),
    Math.max(tabs.length - 1, 0),
  );

  // Chaque onglet ne chargeait sa première page qu'en devenant actif : passer
  // sur « Photos » ou « Vidéos » montrait une zone vide le temps du réseau.
  // Ici les premières pages partent toutes ensemble au montage du profil ;
  // `needLoad` déduplique déjà les appels et ne demande que la page 1.
  const prefetchedTabs = useRef(false);
  useEffect(() => {
    if (prefetchedTabs.current) {
      return;
    }
    prefetchedTabs.current = true;
    for (const tab of tabs) {
      grid.needLoad(tab.key);
    }
    // Au montage uniquement : relancer à chaque rendu relancerait les requêtes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Miniatures de ces premières pages : sans elles, l'onglet s'affichait tout
  // de suite mais les vignettes se remplissaient une à une pendant le
  // défilement. `expo-image` garde le résultat dans son cache disque.
  const prefetchedThumbnails = useRef(new Set<string>());
  const firstPageCount = tabs.reduce(
    (total, tab) => total + (grid.pageOf(tab.key).items?.length ?? 0),
    0,
  );
  useEffect(() => {
    if (firstPageCount === 0) {
      return;
    }
    const uris = new Set<string>();
    for (const tab of tabs) {
      const items = grid.pageOf(tab.key).items;
      if (!items) continue;
      for (const post of items.slice(0, THUMBNAIL_PREFETCH_LIMIT)) {
        const { uri } = thumbnail(post);
        if (uri && !prefetchedThumbnails.current.has(uri)) {
          prefetchedThumbnails.current.add(uri);
          uris.add(uri);
        }
      }
    }
    if (uris.size > 0) {
      void Image.prefetch([...uris]).catch(() => undefined);
    }
    // Dépend du nombre d'éléments chargés : l'effet rejoue quand une page arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstPageCount]);

  // Balayage horizontal entre onglets, façon Instagram. Deux réglages font la
  // fluidité :
  // - des seuils bas (12 px horizontal, 18 px vertical) pour que le pan gagne
  //   vite face au scroll vertical du profil ; à 24/24 le geste était souvent
  //   déjà capté par le parent, d'où l'impression de « ne pas vouloir pager » ;
  // - un arrêt **projeté** dans `onEnd` : un coup de doigt rapide change de
  //   page même sans parcourir la moitié de l'écran (Instagram fait pareil).
  // L'onglet actif n'est mis à jour qu'à l'arrêt : le mettre à jour pendant le
  // geste re-rendait les cinq grilles à chaque page franchie.
  const pageCount = tabs.length;
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-12, 12])
        .failOffsetY([-18, 18])
        .onStart(() => {
          "worklet";
          // eslint-disable-next-line react-hooks/immutability
          dragStartX.value = translateX.value;
        })
        .onUpdate((event) => {
          "worklet";
          if (pageWidth <= 0) {
            return;
          }
          const max = -(pageCount - 1) * pageWidth;
          let next = dragStartX.value + event.translationX;
          if (next > 0) {
            next = 0;
          } else if (next < max) {
            next = max;
          }
          // eslint-disable-next-line react-hooks/immutability
          translateX.value = next;
        })
        .onEnd((event) => {
          "worklet";
          if (pageWidth <= 0) {
            return;
          }
          // Position projetée : la vitesse prolonge le geste sur ~15 % de sa
          // course, ce qui suffit à faire basculer un coup de doigt court.
          const projected = -translateX.value - event.velocityX * 0.15;
          const index = Math.min(
            pageCount - 1,
            Math.max(0, Math.round(projected / pageWidth)),
          );
          // eslint-disable-next-line react-hooks/immutability
          translateX.value = withSpring(-index * pageWidth, Motion.pageSpring);
          // eslint-disable-next-line react-hooks/immutability
          dragIndex.value = index;
          runOnJS(setActiveIndex)(index);
        }),
    [pageCount, pageWidth, translateX, dragStartX, dragIndex],
  );

  const goToIndex = (index: number) => {
    const target = Math.min(Math.max(index, 0), pageCount - 1);
    // eslint-disable-next-line react-hooks/immutability
    dragIndex.value = target;
    setActiveIndex(target);
    if (pageWidth > 0) {
      // eslint-disable-next-line react-hooks/immutability
      translateX.value = withSpring(-target * pageWidth, Motion.spring);
    }
  };

  // Voyant sous l'onglet actif, piloté directement par translateX : il suit
  // le doigt en continu pendant le glissement et l'animation de ressort,
  // exactement comme le pager. progression = -translateX / pageWidth donne
  // la position fractionnaire (0 … pageCount - 1) ; le centre de l'onglet i
  // est à (i + 0.5) / pageCount de la largeur de la barre.
  const indicatorStyle = useAnimatedStyle(() => {
    if (pageWidth <= 0 || pageCount <= 1 || tabBarWidth <= 0) {
      return { opacity: 0 };
    }
    const progress = -translateX.value / pageWidth;
    const slot = tabBarWidth / pageCount;
    return {
      opacity: 1,
      transform: [
        {
          translateX:
            progress * slot +
            slot / 2 -
            ProfileMetrics.gridTabIndicatorWidth / 2,
        },
      ],
    };
  });

  const pagesStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View
      style={[
        styles.panel,
        {
          height: windowHeight * ProfileMetrics.gridHeightRatio,
          backgroundColor: theme.background,
        },
      ]}
    >
      <View
        style={[styles.tabBar, { borderBottomColor: theme.border }]}
        onLayout={(event) => setTabBarWidth(event.nativeEvent.layout.width)}
      >
        {tabs.map((tab, index) => {
          const isActive = index === safeIndex;
          return (
            <Pressable
              key={tab.key}
              onPress={() => goToIndex(index)}
              accessibilityRole="button"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isActive }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <Icon
                icon={tab.icon}
                size={22}
                color={isActive ? theme.accentStrong : theme.textSecondary}
              />
            </Pressable>
          );
        })}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tabIndicator,
            { backgroundColor: theme.accent },
            indicatorStyle,
          ]}
        />
      </View>
      {/* Uniquement la zone vignettes : la rangée d'onglets au-dessus reste
          « dehors » et continue de défiler la page. Toutes les pages sont
          montées côte à côte : le pan les fait glisser par translateX. */}
      <GestureDetector gesture={pan}>
        <View
          style={styles.tabContent}
          collapsable={false}
          onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}
          onTouchStart={() => onContentTouchChange?.(true)}
          onTouchEnd={() => onContentTouchChange?.(false)}
          onTouchCancel={() => onContentTouchChange?.(false)}
        >
          <Animated.View style={[styles.pagesRow, pagesStyle]}>
            {tabs.map((tab, index) => (
              <View key={tab.key} style={{ width: pageWidth }}>
                <GridTab
                  kind={tab.key}
                  active={index === safeIndex}
                  page={grid.pageOf(tab.key)}
                  onNeedLoad={grid.needLoad}
                  onLoadMore={grid.requestLoadMore}
                  onOpenPost={onOpenPost}
                />
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderTopLeftRadius: Radii.lg,
    borderTopRightRadius: Radii.lg,
    overflow: "hidden",
  },
  tabBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingVertical: Spacing.one,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  tabIndicator: {
    position: "absolute",
    left: 0,
    bottom: 0,
    height: ProfileMetrics.gridTabIndicatorHeight,
    width: ProfileMetrics.gridTabIndicatorWidth,
    borderRadius: Radii.full,
  },
  tabContent: {
    flex: 1,
    overflow: "hidden",
  },
  pagesRow: {
    flex: 1,
    flexDirection: "row",
  },
  tabScroll: {
    flex: 1,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    // Hauteur fixée par l'appelant (cellWidth / gridCellAspectRatio) :
    // tuiles 3:4 jointives, sans rayon — le « mur » d'Instagram.
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.8,
  },
  badge: {
    position: "absolute",
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: FeedSurface.glassStrong,
    borderRadius: Radii.full,
  },
  badgeTopRight: {
    top: Spacing.one,
    right: Spacing.one,
  },
  stats: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: ProfileMetrics.gridStatHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.one,
    backgroundColor: MediaSurface.overlay,
  },
  stat: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.half,
  },
  statValue: {
    ...Type.meta,
    color: FeedSurface.onMedia,
    fontWeight: "700",
  },
  badgeTopLeft: {
    top: Spacing.one,
    left: Spacing.one,
  },
  textPost: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.two,
  },
  textCaption: {
    textAlign: "center",
  },
  more: {
    width: "100%",
    textAlign: "center",
    paddingVertical: Spacing.two,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
