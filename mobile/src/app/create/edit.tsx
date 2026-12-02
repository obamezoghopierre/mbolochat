import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { Crop, RotateCcw, RotateCw, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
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
import { MediaFilterOverlay } from '@/features/media/media-filter';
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
  patchMedia,
  pristineMedia,
  resetMedia,
  rotateMedia,
  toMediaEdits,
  type EditedMedia,
} from '@/features/social/create/edit-state';
import { FilterStrip } from '@/features/social/create/filter-strip';
import { fr } from '@/i18n/fr';
import { consumePendingCreation, setPendingCreation } from '@/lib/pending-creation';
import type { MediaCrop } from '@/lib/types';

/** Texte alternatif : même borne que le DTO serveur. */
const MAX_ALT_TEXT = 1000;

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
  // Le lot précédent pose la création en attente : on la relit une fois.
  const [creation] = useState(() => consumePendingCreation());
  const assets = useMemo(() => creation?.assets ?? [], [creation]);
  const [filter, setFilter] = useState<string | null>(creation?.filter ?? null);
  const [edits, setEdits] = useState<EditedMedia[]>(() =>
    assets.map((asset) => pristineMedia(asset.uri)),
  );
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState<'edit' | 'filter'>('edit');
  const [cropOpen, setCropOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const [aspect, setAspect] = useState<EditorAspectKey>('original');
  const [area, setArea] = useState({ width: 0, height: 0 });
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

  const goNext = useCallback(() => {
    if (!creation || assets.length === 0) {
      return;
    }
    const mediaEdits = toMediaEdits(edits);
    setPendingCreation({
      ...creation,
      filter,
      // La composition n'est conservée que si un média a réellement changé :
      // un simple passage par l'éditeur ne doit pas marquer la publication.
      ...(hasEdits(edits) ? { mediaEdits } : {}),
    });
    router.push('/create/preview');
  }, [assets.length, creation, edits, filter]);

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
    if (!currentEdit || !current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? rotateMedia(entry) : entry)),
    );
  }, [current, currentEdit]);

  const reset = useCallback(() => {
    if (!current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? resetMedia(entry) : entry)),
    );
    setAspect('original');
  }, [current]);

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
    [current, currentEdit?.crop, currentEdit?.rotation, naturalSizes],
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
    // Le média occupe la place laissée par les barres, la bandelette de
    // vignettes et la barre d'onglets.
    const reservedBottom =
      EditorMetrics.tabBarHeight +
      EditorMetrics.stripThumbSize +
      EditorMetrics.stripPadding * 2 +
      Spacing.three;
    const availableHeight = Math.max(
      0,
      area.height - reservedBottom,
    );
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

  const openCrop = useCallback(() => setCropOpen(true), []);

  if (assets.length === 0 || !current || !currentEdit) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />
        <ActivityIndicator style={styles.loading} color={FeedSurface.accent} />
      </View>
    );
  }

  const altText = currentEdit.altText ?? '';

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />

      {/* Barre haute : retour à gauche, titre centré, « Suivant » à droite. */}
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
          onPress={goNext}
          hitSlop={Spacing.two}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editNext}
          style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
          <ThemedText type="smallBold" style={styles.nextLabel}>
            {fr.social.editNext}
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
            filterKey={filter}
            areaWidth={window.width}
            areaHeight={window.height}
            onCropChange={updateCrop}
            onNaturalSize={onNaturalSize}
          />
        ) : null}

        {assets.length > 1 ? (
          <View style={styles.counterBadge} pointerEvents="none">
            <ThemedText type="micro" style={styles.counterText}>
              {fr.social.editCounter(index + 1, assets.length)}
            </ThemedText>
          </View>
        ) : null}
      </View>

      {/* Bandelette du carrousel : une vignette par média, bordure blanche sur
          celui en cours d'édition, comme Instagram. */}
      {assets.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
          accessibilityLabel={fr.social.editStripLabel}>
          {assets.map((asset, assetIndex) => {
            const active = assetIndex === index;
            return (
              <Pressable
                key={asset.uri}
                onPress={() => {
                  setIndex(assetIndex);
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
                <MediaFilterOverlay filterKey={filter} />
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Contenu de l'onglet actif. */}
      {tab === 'edit' ? (
        <View style={styles.tools} accessibilityLabel={fr.social.editTabEdit}>
          <Pressable
            onPress={openCrop}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editCrop}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
            <Icon icon={Crop} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
            <ThemedText type="micro" style={styles.toolLabel}>
              {fr.social.editCrop}
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={rotate}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editRotate}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
            <Icon icon={RotateCw} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
            <ThemedText type="micro" style={styles.toolLabel}>
              {fr.social.editRotate}
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={() => setAltOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editAltText}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={styles.altGlyph}>
              ALT
            </ThemedText>
            <ThemedText type="micro" style={styles.toolLabel}>
              {fr.social.editAltText}
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={reset}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editReset}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
            <Icon icon={RotateCcw} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
            <ThemedText type="micro" style={styles.toolLabel}>
              {fr.social.editReset}
            </ThemedText>
          </Pressable>
        </View>
      ) : (
        <View style={styles.filterArea} accessibilityLabel={fr.social.editTabFilter}>
          <FilterStrip value={filter} onChange={setFilter} />
        </View>
      )}

      {/* Barre d'onglets : c'est elle qui décide de la barre d'outils. */}
      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, Spacing.two) }]}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {([
            { key: 'edit' as const, label: fr.social.editTabEdit },
            { key: 'filter' as const, label: fr.social.editTabFilter },
          ]).map((entry) => {
            const active = tab === entry.key;
            return (
              <Pressable
                key={entry.key}
                onPress={() => setTab(entry.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={entry.label}
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
                <ThemedText
                  type="smallBold"
                  style={[styles.tabLabel, active ? styles.tabActive : styles.tabIdle]}>
                  {entry.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Choix du format de recadrage, comme la feuille « Recadrer » d'IG. */}
      <BottomSheet
        visible={cropOpen}
        onClose={() => setCropOpen(false)}
        title={fr.social.editCropTitle}
        footer={
          <Pressable
            onPress={() => setCropOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editCropDone}
            style={({ pressed }) => [styles.sheetPrimary, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={styles.sheetPrimaryLabel}>
              {fr.social.editCropDone}
            </ThemedText>
          </Pressable>
        }>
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
                <ThemedText type="caption" style={selected ? styles.aspectActive : styles.aspectIdle}>
                  {label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>

      {/* Texte alternatif : accessibilité du média, par média. */}
      <BottomSheet
        visible={altOpen}
        onClose={() => setAltOpen(false)}
        title={fr.social.editAltText}
        subtitle={fr.social.editAltTextHint}>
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
      </BottomSheet>
    </View>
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
  nextLabel: { color: FeedSurface.accent },
  mediaArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
  stripThumb: {
    width: EditorMetrics.stripThumbSize,
    height: EditorMetrics.stripThumbSize,
    borderRadius: Radii.sm,
    overflow: 'hidden',
    backgroundColor: FeedSurface.thumbPending,
  },
  stripThumbActive: { borderWidth: EditorMetrics.cropBorderWidth, borderColor: FeedSurface.onMedia },
  stripThumbIdle: { opacity: EditorMetrics.stripThumbIdleOpacity },
  tools: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    minHeight: EditorMetrics.touchTarget,
    paddingHorizontal: Spacing.two,
  },
  tool: {
    minWidth: EditorMetrics.touchTarget,
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
  },
  toolLabel: { color: FeedSurface.onMediaFaint },
  altGlyph: { color: FeedSurface.onMedia },
  filterArea: { minHeight: EditorMetrics.touchTarget, justifyContent: 'center' },
  tabBar: {
    backgroundColor: FeedSurface.editorTabBar,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: FeedSurface.onMediaFaint,
  },
  tabs: { flexDirection: 'row', justifyContent: 'center' },
  tab: {
    flex: 1,
    minHeight: EditorMetrics.tabHeight,
    minWidth: EditorMetrics.tabMinWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: { ...Type.smallBold },
  tabActive: { color: FeedSurface.editorTabActive },
  tabIdle: { color: FeedSurface.editorTabIdle },
  sheetPrimary: {
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    backgroundColor: FeedSurface.accent,
  },
  sheetPrimaryLabel: { color: FeedSurface.background },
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