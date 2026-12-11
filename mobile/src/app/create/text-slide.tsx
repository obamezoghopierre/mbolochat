import { router, Stack } from 'expo-router';
import {
  ArrowLeft,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedSurface,
  FeedTextPost,
  Gutter,
  Radii,
  Spacing,
  Type,
} from '@/constants/theme';
import { TextCarouselSlide } from '@/features/social/feed/pager/text-carousel-slide';
import { useTextPostTones } from '@/features/social/feed/pager/feed-tokens';
import {
  FEED_TEXT_FONT,
  TEXT_CARD_ASPECT,
  TEXT_CARD_PADDING,
  TEXT_MANUAL_FONT,
  fitFeedTypography,
} from '@/features/social/create/text-card';
import {
  DEFAULT_TEXT_FONT,
  TEXT_ALIGNS,
  TEXT_COLORS,
  TEXT_FONTS,
  textColorByKey,
  textFontByKey,
  textFontStyle,
} from '@/features/social/text-style';
import { fr } from '@/i18n/fr';
import {
  consumePendingTextSlide,
  setPendingTextSlide,
} from '@/lib/pending-text-slide';
import type { TextSlideContent } from '@/lib/types';

/** Le DTO n'accepte que left/center/right pour une diapositive de carrousel. */
const SLIDE_ALIGNS = TEXT_ALIGNS.filter(({ key }) => key !== 'justify');

const SLIDE_ALIGN_ICONS = {
  left: TextAlignStart,
  center: TextAlignCenter,
  right: TextAlignEnd,
} as const;

const BACKGROUND_KEYS = Object.keys(
  FeedTextPost.backgrounds,
) as (keyof typeof FeedTextPost.backgrounds)[];

/** Longueur max du contenu, alignée sur `MAX_TEXT_SLIDE_CONTENT_LENGTH` (API). */
const MAX_SLIDE_CONTENT_LENGTH = 2000;

/**
 * Mini-éditeur d'une carte texte dans un carrousel photo/vidéo, ouvert depuis
 * la bandelette de `/create/edit`. L'aperçu est le vrai rendu du fil
 * (`TextCarouselSlide`) avec une saisie par-dessus ; « Terminé » renvoie le
 * `TextSlideContent` via `pending-text-slide`, comme les autres transferts
 * mono-slot (`pending-creation`, `pending-post-share`).
 */
export default function CreateTextSlideScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const tones = useTextPostTones();
  // Zone d'aperçu mesurée : la carte s'y inscrit sans déborder sur les
  // barres — et rétrécit quand le clavier reduce la fenêtre (adjustResize).
  const [area, setArea] = useState({ width: 0, height: 0 });
  // Le slot pending sert dans les deux sens : `edit.tsx` y dépose la diapositive
  // à éditer avant de pousser cet écran ; on le consomme une seule fois ici.
  const [editing] = useState(() => consumePendingTextSlide());
  const editingId = editing?.id ?? null;
  const [slide, setSlide] = useState<TextSlideContent>(() => {
    const initial = editing?.content;
    if (!initial) {
      return { content: '', align: 'center' };
    }
    // Les champs `undefined` explicites (ex. `color` revenue à « auto ») ne
    // doivent pas écraser les défauts : on ne garde que les valeurs posées.
    const defined = Object.fromEntries(
      Object.entries(initial).filter(([, value]) => value !== undefined),
    ) as Partial<TextSlideContent>;
    return { content: '', align: 'center', ...defined };
  });

  // La carte ne dépasse jamais la hauteur de la zone : avant mesure (`area`
  // à zéro) on prend la largeur d'écran, le layout corrige au premier passage.
  const cardWidth =
    area.height > 0
      ? Math.min(windowWidth, area.height * TEXT_CARD_ASPECT)
      : windowWidth;
  const cardHeight = cardWidth / TEXT_CARD_ASPECT;

  const fontSpec = textFontByKey(slide.font) ?? textFontByKey(DEFAULT_TEXT_FONT);
  const align =
    slide.align === 'left' || slide.align === 'right' ? slide.align : 'center';
  const color = slide.color ? textColorByKey(slide.color)?.color : undefined;
  const pickerFont = slide.font && textFontByKey(slide.font) ? slide.font : null;
  const pickerColor = slide.color ?? 'auto';
  const pickerBackground = slide.background ?? null;
  const pickerSize = slide.size ?? null;

  // Même calcul d'auto-fit que la diapositive rendue : la saisie superposée
  // reprend exactement la taille et l'interligne du texte publié.
  const fit = useMemo(
    () =>
      fitFeedTypography(
        [{ title: '', body: slide.content }],
        cardWidth - TEXT_CARD_PADDING * 2,
        cardHeight - TEXT_CARD_PADDING * 2,
        fontSpec?.charRatio,
        slide.size ?? FEED_TEXT_FONT.max,
      ),
    [cardWidth, cardHeight, fontSpec?.charRatio, slide.content, slide.size],
  );

  const canFinish = slide.content.trim().length > 0;

  const patchSlide = (patch: Partial<TextSlideContent>) => {
    setSlide((previous) => ({ ...previous, ...patch }));
  };

  const stepSize = (direction: 1 | -1) => {
    const base = pickerSize ?? TEXT_MANUAL_FONT.min;
    const next = Math.min(
      TEXT_MANUAL_FONT.max,
      Math.max(TEXT_MANUAL_FONT.min, base + direction * TEXT_MANUAL_FONT.step),
    );
    patchSlide({ size: next });
  };

  const finish = () => {
    if (!canFinish) {
      return;
    }
    setPendingTextSlide({ id: editingId, content: slide });
    router.back();
  };

  return (
    // Même parti pris que le compositeur texte : écran sombre pour que
    // l'aperçu colle au rendu du fil.
    <View style={[styles.screen, { backgroundColor: FeedSurface.background }]}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Barre haute : retour à gauche, titre, « Terminé » à droite. */}
        <View
          style={[
            styles.topBar,
            {
              paddingTop: insets.top + Spacing.two,
              borderBottomColor: FeedSurface.onMediaFaint,
            },
          ]}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={Spacing.two}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editBack}
            style={({ pressed }) => [styles.topButton, pressed && styles.pressed]}>
            <Icon icon={ArrowLeft} size={22} color={FeedSurface.onMedia} />
          </Pressable>
          <ThemedText
            type="smallBold"
            style={[styles.topTitle, { color: FeedSurface.onMedia }]}
            numberOfLines={1}>
            {fr.social.textSlideTitle}
          </ThemedText>
          <Pressable
            onPress={finish}
            disabled={!canFinish}
            hitSlop={Spacing.two}
            accessibilityRole="button"
            accessibilityLabel={fr.social.editTextDone}
            accessibilityState={{ disabled: !canFinish }}
            style={({ pressed }) => [
              styles.topButton,
              !canFinish && styles.topButtonDisabled,
              pressed && styles.pressed,
            ]}>
            <ThemedText
              type="smallBold"
              style={[styles.doneLabel, { color: FeedSurface.onMedia }]}>
              {fr.social.editTextDone}
            </ThemedText>
          </Pressable>
        </View>

        {/* Aperçu : le vrai rendu du carrousel, avec la saisie par-dessus. */}
        <View
          style={styles.previewArea}
          onLayout={(event) =>
            setArea({
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            })
          }>
          <View style={{ width: cardWidth, height: cardHeight }}>
            <TextCarouselSlide textSlide={slide} width={cardWidth} height={cardHeight} />
            <TextInput
              value={slide.content}
              onChangeText={(content) => patchSlide({ content })}
              placeholder={fr.social.textSlidePlaceholder}
              placeholderTextColor={FeedSurface.onMediaFaint}
              multiline
              autoFocus
              scrollEnabled={false}
              maxLength={MAX_SLIDE_CONTENT_LENGTH}
              style={[
                styles.slideInput,
                {
                  color: color ?? tones.textSoft,
                  textAlign: align,
                  ...textFontStyle(fontSpec, Platform.OS),
                  ...(fit
                    ? { fontSize: fit.bodySize, lineHeight: fit.bodyLineHeight }
                    : null),
                },
              ]}
            />
          </View>
        </View>

        {/* Barre de formatage : polices en pastilles « Aa », alignement
            segmenté et taille — même pattern que le compositeur texte. */}
        <View
          style={[
            styles.formatBar,
            { borderTopColor: FeedSurface.onMediaFaint },
          ]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.fonts}>
            {TEXT_FONTS.map((spec) => {
              const specStyle = textFontStyle(spec, Platform.OS);
              const selected = spec.key === pickerFont;
              const label =
                fr.social[
                  spec.labelKey.split('.')[1] as keyof typeof fr.social
                ] as string;
              return (
                <Pressable
                  key={spec.key}
                  onPress={() => patchSlide({ font: spec.key })}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.fontChip,
                    selected && styles.fontChipSelected,
                    pressed && styles.pressed,
                  ]}>
                  <ThemedText
                    style={[
                      styles.fontPreview,
                      specStyle,
                      { color: FeedSurface.onMedia },
                    ]}>
                    Aa
                  </ThemedText>
                  <ThemedText
                    numberOfLines={1}
                    style={[
                      Type.micro,
                      styles.fontName,
                      {
                        color: selected
                          ? FeedSurface.onMedia
                          : FeedSurface.onMediaFaint,
                      },
                    ]}>
                    {label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.alignGroup} accessibilityLabel={fr.social.createAlign}>
            {SLIDE_ALIGNS.map(({ key, labelKey }) => {
              const selected = key === align;
              const AlignIcon = SLIDE_ALIGN_ICONS[key as keyof typeof SLIDE_ALIGN_ICONS];
              const label =
                fr.social[labelKey.split('.')[1] as keyof typeof fr.social] as string;
              return (
                <Pressable
                  key={key}
                  onPress={() => patchSlide({ align: key })}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.alignChip,
                    selected && styles.alignChipSelected,
                    pressed && styles.pressed,
                  ]}>
                  <Icon
                    icon={AlignIcon}
                    size={17}
                    color={
                      selected ? FeedSurface.onMedia : FeedSurface.onMediaSoft
                    }
                  />
                </Pressable>
              );
            })}
          </View>
          {/* Taille manuelle : « Auto » = ajustement au contenu ; sinon ±2
              borné comme le compositeur texte. */}
          <View style={styles.sizeGroup} accessibilityLabel={fr.social.createTextSize}>
            <Pressable
              onPress={() => stepSize(-1)}
              accessibilityRole="button"
              accessibilityLabel={fr.social.createTextSizeDown}
              style={({ pressed }) => [styles.sizeChip, pressed && styles.pressed]}>
              <ThemedText style={[Type.body, styles.sizeChipText]}>A−</ThemedText>
            </Pressable>
            <Pressable
              onPress={() => patchSlide({ size: undefined })}
              accessibilityRole="button"
              accessibilityLabel={
                pickerSize === null
                  ? fr.social.createTextSizeAuto
                  : fr.social.createTextSizeReset(pickerSize)
              }
              style={({ pressed }) => [styles.sizeValue, pressed && styles.pressed]}>
              <ThemedText style={[Type.micro, styles.sizeValueText]}>
                {pickerSize === null ? fr.social.createTextSizeAuto : `${pickerSize}`}
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => stepSize(1)}
              accessibilityRole="button"
              accessibilityLabel={fr.social.createTextSizeUp}
              style={({ pressed }) => [styles.sizeChip, pressed && styles.pressed]}>
              <ThemedText style={[Type.body, styles.sizeChipText]}>A+</ThemedText>
            </Pressable>
          </View>
        </View>

        {/* Couleur du texte : « auto » suit le thème, les pastilles
            appliquent la teinte telle quelle. */}
        <View
          style={[
            styles.colorBar,
            { borderTopColor: FeedSurface.onMediaFaint },
          ]}>
          <ThemedText type="caption" style={styles.barLabel}>
            {fr.social.createTextColor}
          </ThemedText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.colorDots}>
            <Pressable
              onPress={() => patchSlide({ color: undefined })}
              accessibilityRole="button"
              accessibilityLabel={fr.social.createColorAuto}
              accessibilityState={{ selected: pickerColor === 'auto' }}
              style={({ pressed }) => [
                styles.colorFrame,
                pickerColor === 'auto' && styles.colorFrameSelected,
                pressed && styles.pressed,
              ]}>
              <View style={[styles.colorDot, styles.colorDotAuto]}>
                <ThemedText style={styles.colorDotAutoLabel}>A</ThemedText>
              </View>
            </Pressable>
            {TEXT_COLORS.map((spec) => {
              const selected = pickerColor === spec.key;
              const label =
                fr.social[spec.labelKey.split('.')[1] as keyof typeof fr.social] as string;
              return (
                <Pressable
                  key={spec.key}
                  onPress={() => patchSlide({ color: spec.key })}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.colorFrame,
                    selected && styles.colorFrameSelected,
                    pressed && styles.pressed,
                  ]}>
                  <View style={[styles.colorDot, { backgroundColor: spec.color }]} />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Fonds de carte : pastilles avec aperçu « Aa ». */}
        <View
          style={[
            styles.backgroundBar,
            {
              borderTopColor: FeedSurface.onMediaFaint,
              paddingBottom: insets.bottom + Spacing.two,
            },
          ]}>
          <ThemedText type="caption" style={styles.barLabel}>
            {fr.social.createBackground}
          </ThemedText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.swatches}>
            {BACKGROUND_KEYS.map((key) => {
              const selected = key === pickerBackground;
              return (
                <Pressable
                  key={key}
                  onPress={() => patchSlide({ background: key })}
                  accessibilityRole="button"
                  accessibilityLabel={fr.social.createBackgroundName(key)}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.swatchFrame,
                    selected && styles.swatchFrameSelected,
                    pressed && styles.pressed,
                  ]}>
                  <View
                    style={[
                      styles.swatch,
                      { backgroundColor: FeedTextPost.backgroundSwatch(key) },
                    ]}>
                    <ThemedText type="smallBold" style={styles.swatchLabel}>
                      Aa
                    </ThemedText>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Gutter,
    paddingBottom: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topButton: {
    minWidth: 48,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topButtonDisabled: { opacity: 0.4 },
  topTitle: { fontWeight: '700' },
  doneLabel: { fontWeight: '700' },
  previewArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  slideInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    padding: TEXT_CARD_PADDING,
    textAlignVertical: 'center',
  },
  formatBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingLeft: Spacing.two,
  },
  fonts: { gap: Spacing.two, paddingRight: Spacing.two, alignItems: 'flex-end' },
  fontChip: {
    alignItems: 'center',
    gap: Spacing.half,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
    borderRadius: Radii.md,
    minWidth: 52,
  },
  fontChipSelected: { backgroundColor: FeedSurface.glass },
  fontPreview: { fontSize: 20, fontWeight: '600' },
  fontName: { maxWidth: 64 },
  alignGroup: {
    flexDirection: 'row',
    marginLeft: 'auto',
    marginRight: Spacing.two,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.glass,
    padding: 3,
    gap: Spacing.half,
  },
  alignChip: {
    width: 34,
    height: 30,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alignChipSelected: { backgroundColor: FeedSurface.glassStrong },
  sizeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: Spacing.two,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.glass,
    padding: 3,
    gap: Spacing.half,
  },
  sizeChip: {
    minWidth: 30,
    height: 30,
    paddingHorizontal: Spacing.one,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeChipText: { color: FeedSurface.onMedia, fontWeight: '700' },
  sizeValue: {
    minWidth: 34,
    height: 30,
    paddingHorizontal: Spacing.one,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.glassStrong,
  },
  sizeValueText: { color: FeedSurface.onMedia, fontWeight: '700' },
  colorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Gutter,
    paddingTop: Spacing.one,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  colorDots: { gap: Spacing.two, paddingRight: Gutter, alignItems: 'center' },
  colorFrame: {
    borderRadius: Radii.full,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: Spacing.half,
  },
  colorFrameSelected: { borderColor: FeedSurface.onMedia },
  colorDot: {
    width: 26,
    height: 26,
    borderRadius: Radii.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: FeedSurface.onMediaFaint,
  },
  colorDotAuto: {
    backgroundColor: FeedSurface.glassStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDotAutoLabel: { color: FeedSurface.onMedia, fontSize: 13, fontWeight: '800' },
  backgroundBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Gutter,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barLabel: { color: FeedSurface.onMediaSoft, fontWeight: '600' },
  swatches: { gap: Spacing.two, paddingRight: Gutter },
  swatchFrame: {
    borderRadius: Radii.md,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  swatchFrameSelected: { borderColor: FeedSurface.onMedia },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: Radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchLabel: { color: FeedSurface.onMedia, fontWeight: '700' },
  pressed: { opacity: 0.72 },
});
