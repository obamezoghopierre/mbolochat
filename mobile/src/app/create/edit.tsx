import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import {
  Crop,
  FlipHorizontal2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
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
import {
  ADJUSTMENT_SPECS,
  adjustmentCount,
  type AdjustmentField,
} from '@/features/media/media-adjustments';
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
import { consumePendingCreation, setPendingCreation } from '@/lib/pending-creation';
import type { MediaCrop } from '@/lib/types';

/** Texte alternatif : même borne que le DTO serveur. */
const MAX_ALT_TEXT = 1000;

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
  // Le lot précédent pose la création en attente : on la relit une fois.
  const [creation] = useState(() => consumePendingCreation());
  const assets = useMemo(() => creation?.assets ?? [], [creation]);
  const [filter, setFilter] = useState<string | null>(creation?.filter ?? null);
  const [filterIntensity, setFilterIntensity] = useState(
    creation?.filterIntensity ?? 100,
  );
  const [edits, setEdits] = useState<EditedMedia[]>(() =>
    assets.map((asset) => pristineMedia(asset.uri)),
  );
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState<'edit' | 'filter'>('edit');
  const [cropOpen, setCropOpen] = useState(false);
  const [altOpen, setAltOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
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
      // L'intensité ne part qu'avec un filtre : sans lui elle n'a pas d'objet,
      // et le serveur la remettrait de toute façon à 100.
      ...(filter ? { filterIntensity } : {}),
      // La composition n'est conservée que si un média a réellement changé :
      // un simple passage par l'éditeur ne doit pas marquer la publication.
      ...(hasEdits(edits) ? { mediaEdits } : {}),
    });
    router.push('/create/preview');
  }, [assets.length, creation, edits, filter, filterIntensity]);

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

  const mirror = useCallback(() => {
    if (!current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? mirrorMedia(entry) : entry)),
    );
  }, [current]);

  const reset = useCallback(() => {
    if (!current) {
      return;
    }
    setEdits((previous) =>
      previous.map((entry) => (entry.assetId === current.uri ? resetMedia(entry) : entry)),
    );
    setAspect('original');
  }, [current]);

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
  const appliedAdjustments = adjustmentCount(currentEdit.adjustments);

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
            mirrored={currentEdit.mirrored}
            filterKey={filter}
            filterIntensity={filterIntensity}
            adjustments={currentEdit.adjustments}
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
                <MediaFilterOverlay filterKey={filter} intensity={filterIntensity} />
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Contenu de l'onglet actif. */}
      {tab === 'edit' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tools}
          accessibilityLabel={fr.social.editTabEdit}>
          <Tool icon={Crop} label={fr.social.editCrop} onPress={openCrop} />
          <Tool icon={RotateCw} label={fr.social.editRotate} onPress={rotate} />
          <Tool
            icon={FlipHorizontal2}
            label={fr.social.editMirror}
            onPress={mirror}
            active={currentEdit.mirrored}
          />
          <Tool
            icon={SlidersHorizontal}
            label={
              appliedAdjustments > 0
                ? fr.social.adjustCount(appliedAdjustments)
                : fr.social.adjustTitle
            }
            onPress={() => setAdjustOpen(true)}
            active={appliedAdjustments > 0}
          />
          <Tool
            glyph="ALT"
            label={fr.social.editAltText}
            onPress={() => setAltOpen(true)}
            active={altText.trim().length > 0}
          />
          <Tool icon={RotateCcw} label={fr.social.editReset} onPress={reset} />
        </ScrollView>
      ) : (
        <View style={styles.filterArea} accessibilityLabel={fr.social.editTabFilter}>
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

      {/* Réglages photo : les six curseurs que le modèle déclaratif sait
          rejouer dans le fil. « Structure » et « Netteté » d'Instagram
          demandent un retraitement serveur : absents plutôt que factices. */}
      <BottomSheet
        visible={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title={fr.social.adjustTitle}
        subtitle={fr.social.adjustHint}
        footer={
          <Pressable
            onPress={() => {
              reset();
              setAdjustOpen(false);
            }}
            accessibilityRole="button"
            accessibilityLabel={fr.social.adjustReset}
            style={({ pressed }) => [styles.sheetSecondary, pressed && styles.pressed]}>
            <ThemedText type="smallBold" style={styles.sheetSecondaryLabel}>
              {fr.social.adjustReset}
            </ThemedText>
          </Pressable>
        }>
        {ADJUSTMENT_SPECS.map((spec) => {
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
        })}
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

/**
 * Un outil de la barre « Éditer ». `active` marque un réglage en place — miroir
 * retourné, réglages appliqués, texte alternatif renseigné — pour que l'auteur
 * voie d'un coup d'œil ce qui n'est plus neutre.
 */
function Tool({
  icon,
  glyph,
  label,
  onPress,
  active = false,
}: {
  icon?: typeof Crop;
  glyph?: string;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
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
      <ThemedText type="micro" style={styles.toolLabel} numberOfLines={2}>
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
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    minHeight: EditorMetrics.touchTarget,
  },
  tool: {
    width: EditorMetrics.stripThumbSize,
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
  },
  toolGlyph: { color: FeedSurface.onMedia },
  toolGlyphActive: { color: FeedSurface.accent },
  toolLabel: { color: FeedSurface.onMediaFaint, textAlign: 'center' },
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
  sheetSecondary: {
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: FeedSurface.onMediaFaint,
  },
  sheetSecondaryLabel: { color: FeedSurface.onMediaSoft },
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