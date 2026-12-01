import BottomSheet, {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetBackgroundProps,
} from "@gorhom/bottom-sheet";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Glass } from "@/components/glass";
import { ThemedText } from "@/components/themed-text";
import { Motion, Radii, Scrim, Spacing, Type } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { fr } from "@/i18n/fr";
import { ConnectionsList, type ConnectionKind } from "./connections-list";

const KINDS: ConnectionKind[] = ["followers", "following"];
const TAB_LABELS: Record<ConnectionKind, string> = {
  followers: fr.social.followers,
  following: fr.social.following,
};
/** Largeur du voyant sous l'onglet actif, calée sur les onglets du fil. */
const TAB_UNDERLINE_WIDTH = 18;

/**
 * Feuille « Abonnés / Abonnements » façon Instagram et TikTok : la même
 * feuille `@gorhom/bottom-sheet` que les commentaires (fond verre, poignée,
 * voile `Scrim`, plein écran), avec les deux onglets côte à côte.
 *
 * Le glissement horizontal entre les pages passe par une `BottomSheetFlatList`
 * horizontale : c'est le scrollable de la feuille, le swipe est donc natif et
 * coordonné avec le drag vertical de fermeture — une `FlatList` classique ou
 * un pan externe sont bloqués par la feuille. Le hook de scroll par défaut de
 * gorhom ne lit que `contentOffset.y` : le nôtre suit `contentOffset.x` pour
 * l'indicateur, sans coordination verticale à gérer sur un pager horizontal.
 * Un seul arrêt à 100 % : tirer vers le bas ferme directement. Montée
 * uniquement quand `userId` est fourni, comme `CommentsSheet` dans le fil.
 */
export function ConnectionsSheet({
  userId,
  initialKind,
  onClose,
}: {
  userId: string;
  initialKind: ConnectionKind;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: pageWidth } = useWindowDimensions();
  const [active, setActive] = useState<ConnectionKind>(initialKind);
  // Position horizontale du pager en « pages » : lue sur le thread UI par
  // l'indicateur, et base de calcul du déplacement pendant le geste.
  const scrollX = useSharedValue(KINDS.indexOf(initialKind) * pageWidth);

  // Hauteur pleine comme la feuille TikTok : la feuille couvre tout l'écran
  // (sous la barre de statut grâce à `topInset`), un drag vers le bas ferme.
  const snapPoints = useMemo(() => ["100%"], []);

  // Voile, fond et poignée identiques à `CommentsSheet` : même verre, même
  // `Scrim`, même barre 40×4 — les feuilles de l'app restent uniformes.
  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        pressBehavior="close"
        opacity={1}
        style={{ backgroundColor: Scrim }}
      />
    ),
    [],
  );

  const renderBackground = useCallback(
    (props: BottomSheetBackgroundProps) => (
      <Glass
        {...props}
        variant="regular"
        fallbackColor={theme.background}
        style={[
          props.style,
          {
            borderTopLeftRadius: Radii.sheet,
            borderTopRightRadius: Radii.sheet,
          },
        ]}
      />
    ),
    [theme.background],
  );

  const renderHandle = useCallback(
    () => (
      <View style={styles.sheetHandleZone}>
        <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
      </View>
    ),
    [theme.border],
  );

  const pagerRef = useRef<ScrollViewInstance | null>(null);

  const goTo = (kind: ConnectionKind) => {
    const index = KINDS.indexOf(kind);
    pagerRef.current?.scrollTo({ x: index * pageWidth, animated: true });
    scrollX.value = index * pageWidth;
    setActive(kind);
  };

  /** Un arrêt du doigt : l'onglet actif suit la page atteinte. */
  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const index = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
      setActive(KINDS[Math.max(0, Math.min(KINDS.length - 1, index))]);
    },
    [pageWidth],
  );

  /**
   * Fonction simple, pas `useCallback` : passer `scrollX` en dépendance d'un
   * hook le rendrait immuable pour React Compiler, alors qu'on doit l'écrire.
   */
  const onPagerScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollX.value = event.nativeEvent.contentOffset.x;
  };

  // Voyant glissant en continu avec le doigt : les centres des deux onglets
  // sont à 1/4 et 3/4 de la feuille, le pas entre eux vaut pageWidth / 2.
  const indicatorStyle = useAnimatedStyle(() => {
    const progress = scrollX.value / pageWidth;
    return {
      transform: [
        {
          translateX:
            pageWidth * 0.25 -
            TAB_UNDERLINE_WIDTH / 2 +
            progress * (pageWidth / 2),
        },
      ],
    };
  });

  return (
    <BottomSheet
      index={0}
      snapPoints={snapPoints}
      topInset={insets.top}
      enablePanDownToClose
      enableDynamicSizing={false}
      /**
       * Le pan de contenu de la feuille captait le geste horizontal du pager :
       * le doigt déplaçait la feuille au lieu de tourner la page. Désactivé,
       * le pager reçoit le glissement ; la feuille se ferme toujours par la
       * poignée et par un tap sur le voile.
       */
      enableContentPanningGesture={false}
      onClose={onClose}
      backdropComponent={renderBackdrop}
      backgroundComponent={renderBackground}
      handleComponent={renderHandle}
      animationConfigs={Motion.spring}
    >
      <View style={styles.content}>
        <View
          style={[styles.tabsRow, { borderBottomColor: theme.border }]}
          accessibilityRole="tablist"
        >
          {KINDS.map((kind) => {
            const isActive = kind === active;
            return (
              <Pressable
                key={kind}
                onPress={() => goTo(kind)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                style={styles.tab}
              >
                <ThemedText
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    {
                      color: isActive ? theme.accentStrong : theme.textSecondary,
                    },
                    isActive && styles.tabLabelActive,
                  ]}
                >
                  {TAB_LABELS[kind]}
                </ThemedText>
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
        <View style={styles.pager}>
          <ScrollView
            ref={pagerRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: KINDS.indexOf(initialKind) * pageWidth, y: 0 }}
            onScroll={onPagerScroll}
            scrollEventThrottle={16}
            onMomentumScrollEnd={onMomentumScrollEnd}
          >
            {KINDS.map((kind) => (
              <View key={kind} style={{ width: pageWidth, flex: 1 }}>
                <ConnectionsList userId={userId} kind={kind} inSheet />
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // Poignée et en-tête calqués sur `comments-sheet` : mêmes dimensions.
  sheetHandleZone: {
    alignItems: "center",
    paddingTop: Spacing.two,
    paddingBottom: Spacing.threeHalf,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: Radii.full,
  },
  content: {
    flex: 1,
  },
  tabsRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: Spacing.two,
  },
  tabLabel: {
    ...Type.body,
    fontWeight: "600",
  },
  tabLabelActive: {
    fontWeight: "700",
  },
  tabIndicator: {
    position: "absolute",
    left: 0,
    bottom: 0,
    height: 2,
    width: TAB_UNDERLINE_WIDTH,
    borderRadius: 1,
  },
  pager: {
    flex: 1,
    overflow: "hidden",
  },
});
