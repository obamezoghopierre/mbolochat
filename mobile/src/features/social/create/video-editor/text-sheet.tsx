import { Keyboard, TextAlignCenter, TextAlignEnd, TextAlignStart } from 'lucide-react-native';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  EditorMetrics,
  FeedSurface,
  PressOpacity,
  Radii,
  Spacing,
} from '@/constants/theme';
import { MAX_OVERLAY_TEXT } from '@/features/social/create/edit-text';
import { normalizeTextColor } from '@/features/social/create/edit-text-color';
import {
  effectiveTextAlign,
  hasTextBackground,
  nextTextAlign,
} from '@/features/social/create/edit-text-style';
import { TextColorPanel } from '@/features/social/create/text-color-panel';
import { TextFontGrid } from '@/features/social/create/text-font-grid';
import { isDefaultTextFont } from '@/features/social/create/text-fonts';
import { TEXT_ANIMATION_PRESETS } from '@/features/social/create/edit-text-animation';
import { TEXT_EFFECT_PRESETS } from '@/features/social/create/edit-text-effect';
import { EffectText } from '@/features/media/media-text-overlay';
import { AnimatedTextSample } from '@/features/media/media-text-animation';
import { fr } from '@/i18n/fr';

import type { MontageText, MontageTextDressing } from './montage';

/** Panneau ouvert sous la rangée d'outils : le clavier, les polices, les couleurs, les animations ou les effets. */
type TextSection = 'keyboard' | 'fonts' | 'color' | 'animation' | 'effects';

/**
 * Feuille de l'outil « Texte » du montage, refaite sur la capture Instagram :
 * une rangée d'outils au-dessus du clavier ou du panneau ouvert, et la
 * frappe en direct sur la scène — le champ de saisie est invisible et
 * focalisé, le texte se lit sur la vidéo, jamais dans un encadré de feuille.
 *
 * Les panneaux polices et couleurs restent ceux de l'éditeur de publication
 * (mêmes tuiles, mêmes curseurs HSL) : un texte réglé ici se retrouve à
 * l'identique dans l'aperçu et dans le fil. La taille se règle au curseur
 * vertical de la scène (« swipe up and down on the left », aide officielle).
 */
export function TextSheet({
  text,
  onTextChange,
  onDress,
  onAnimationPreset,
}: {
  text: MontageText | null;
  onTextChange: (value: string) => void;
  /** Applique un habillage au texte, sans toucher au texte lui-même. */
  onDress: (patch: MontageTextDressing) => void;
  /** Choisit une animation (et la rejoue sur la scène) ; `null` = aucune. */
  onAnimationPreset: (id: string | null) => void;
}) {
  const [section, setSection] = useState<TextSection>('keyboard');
  const [keyboardShown, setKeyboardShown] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const align = effectiveTextAlign(text?.align);
  const highlighted = hasTextBackground(text?.style);

  // Le clavier est la section d'ouverture : le champ invisible prend le
  // focus dès que sa section revient, comme la frappe directe d'Instagram.
  useEffect(() => {
    if (section === 'keyboard') {
      inputRef.current?.focus();
    }
  }, [section]);

  const toggleKeyboard = useCallback(() => {
    if (section === 'keyboard') {
      if (keyboardShown) {
        inputRef.current?.blur();
      } else {
        inputRef.current?.focus();
      }
    } else {
      setSection('keyboard');
    }
  }, [keyboardShown, section]);

  const chooseFont = useCallback(
    (id: string) => onDress({ font: isDefaultTextFont(id) ? null : id }),
    [onDress],
  );

  const chooseColor = useCallback(
    (hex: string) => onDress({ color: normalizeTextColor(hex) }),
    [onDress],
  );

  const toggleHighlight = useCallback(() => {
    onDress({ style: highlighted ? null : 'background' });
  }, [highlighted, onDress]);

  const chooseEffect = useCallback(
    (preset: { id: string; label: string }) => {
      onDress({ effect: preset.id === 'none' ? null : preset.id });
    },
    [onDress],
  );

  return (
    <View style={styles.root}>
      {/* Rangée d'outils de la capture : clavier, polices, couleurs,
          animation, effets, surlignage, alignement. */}
      <View style={styles.actions} accessibilityLabel={fr.social.editTextOptions}>
        <Pressable
          onPress={toggleKeyboard}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editTextKeyboard}
          accessibilityState={{ selected: section === 'keyboard' && keyboardShown }}
          style={({ pressed }) => [
            styles.action,
            section === 'keyboard' && keyboardShown && styles.actionActive,
            pressed && styles.pressed,
          ]}>
          <Icon icon={Keyboard} size={EditorMetrics.iconSize} color={FeedSurface.onMedia} />
        </Pressable>

        <Pressable
          onPress={() => setSection('fonts')}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editTextFonts}
          accessibilityState={{ selected: section === 'fonts' }}
          style={({ pressed }) => [
            styles.action,
            section === 'fonts' && styles.actionActive,
            pressed && styles.pressed,
          ]}>
          <ThemedText type="smallBold" style={styles.glyph}>
            Aa
          </ThemedText>
        </Pressable>

        <Pressable
          onPress={() => setSection('color')}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editTextColor}
          accessibilityState={{ selected: section === 'color' }}
          style={({ pressed }) => [
            styles.action,
            section === 'color' && styles.actionActive,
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

        <Pressable
          onPress={() => setSection('animation')}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsTextAnimation}
          accessibilityState={{ selected: section === 'animation' }}
          style={({ pressed }) => [
            styles.action,
            section === 'animation' && styles.actionActive,
            pressed && styles.pressed,
          ]}>
          <ThemedText type="smallBold" style={styles.glyphItalic}>
            A
          </ThemedText>
        </Pressable>

        <Pressable
          onPress={() => setSection('effects')}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsTextEffects}
          accessibilityState={{ selected: section === 'effects' }}
          style={({ pressed }) => [
            styles.action,
            section === 'effects' && styles.actionActive,
            pressed && styles.pressed,
          ]}>
          <View style={styles.dottedIcon}>
            <ThemedText type="micro" style={styles.glyph}>
              A
            </ThemedText>
          </View>
        </Pressable>

        <Pressable
          onPress={toggleHighlight}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editsTextHighlight}
          accessibilityState={{ selected: highlighted }}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <View style={[styles.frameIcon, highlighted && styles.frameIconActive]}>
            <ThemedText
              type="micro"
              style={highlighted ? styles.glyphDark : styles.glyph}>
              A
            </ThemedText>
          </View>
        </Pressable>

        <Pressable
          onPress={() => onDress({ align: nextTextAlign(text?.align) })}
          accessibilityRole="button"
          accessibilityLabel={`${fr.social.editTextAlign} : ${
            align === 'left'
              ? fr.social.createAlignLeft
              : align === 'right'
                ? fr.social.createAlignRight
                : fr.social.createAlignCenter
          }`}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <Icon
            icon={
              align === 'left'
                ? TextAlignStart
                : align === 'right'
                  ? TextAlignEnd
                  : TextAlignCenter
            }
            size={EditorMetrics.iconSize}
            color={FeedSurface.onMediaSoft}
          />
        </Pressable>
      </View>

      {section === 'fonts' ? (
        <TextFontGrid selected={text?.font ?? null} onSelect={chooseFont} />
      ) : null}

      {section === 'color' ? (
        <TextColorPanel color={text?.color ?? null} onChange={chooseColor} />
      ) : null}

      {section === 'animation' ? (
        <PresetGrid
          presets={[{ id: 'none', label: fr.social.editStyleNone }, ...TEXT_ANIMATION_PRESETS]}
          selectedId={text?.animation ?? 'none'}
          accessibilityLabel={fr.social.editsTextAnimation}
          gateLoops
          onSelect={(preset) =>
            onAnimationPreset(preset.id === 'none' ? null : preset.id)
          }
          renderLabel={(preset, loop) => (
            <AnimatedTextSample
              animation={preset.id}
              text={preset.label}
              fontSize={EditorMetrics.fontTileSampleSize}
              color={FeedSurface.onMedia}
              fontWeight="700"
              loop={loop}
            />
          )}
        />
      ) : null}

      {section === 'effects' ? (
        <PresetGrid
          presets={[{ id: 'none', label: fr.social.editStyleNone }, ...TEXT_EFFECT_PRESETS]}
          selectedId={text?.effect ?? 'none'}
          accessibilityLabel={fr.social.editsTextEffects}
          onSelect={chooseEffect}
          renderLabel={(preset) => {
            const found = TEXT_EFFECT_PRESETS.find((entry) => entry.id === preset.id);
            return found ? (
              <EffectText
                text={found.label}
                fontSize={EditorMetrics.fontTileSampleSize}
                color={found.previewHex}
                fontWeight="700"
                effect={found.id}
              />
            ) : (
              <ThemedText
                type="smallBold"
                numberOfLines={1}
                style={[styles.tileLabel, styles.tileLabelNone]}>
                {preset.label}
              </ThemedText>
            );
          }}
        />
      ) : null}

      {/* Saisie directe : le champ est invisible et focalisé, le texte se lit
          sur la scène. Il reste monté hors section clavier pour garder la
          valeur entre deux panneaux. */}
      <TextInput
        ref={inputRef}
        value={text?.text ?? ''}
        onChangeText={onTextChange}
        multiline
        maxLength={MAX_OVERLAY_TEXT}
        onFocus={() => setKeyboardShown(true)}
        onBlur={() => setKeyboardShown(false)}
        style={styles.hiddenInput}
        accessibilityLabel={fr.social.editsTextTitle}
      />
    </View>
  );
}

/**
 * Grille des presets d'animation et d'effets, sur le modèle des tuiles de
 * polices : deux colonnes, bordure blanche sur le choix courant. Chaque
 * tuile rend son libellé **dans le preset** (animation en boucle, effet
 * dessiné) : on choisit en voyant, comme la capture.
 *
 * Avec `gateLoops`, au plus six tuiles bouclent à la fois — celles visibles,
 * dans l'ordre de la liste ; les autres jouent une fois à leur montage. Une
 * vingtaine de boucles simultanées coûtait la moitié des images (mesures
 * Perf Monitor de l'étape fluidité).
 */
function PresetGrid({
  presets,
  selectedId,
  onSelect,
  accessibilityLabel,
  renderLabel,
  gateLoops = false,
}: {
  presets: readonly { id: string; label: string }[];
  selectedId: string;
  onSelect: (preset: { id: string; label: string }) => void;
  accessibilityLabel: string;
  renderLabel?: (preset: { id: string; label: string }, loop: boolean) => ReactNode;
  gateLoops?: boolean;
}) {
  const [visibleIds, setVisibleIds] = useState<readonly string[]>(() =>
    gateLoops ? presets.slice(0, 6).map((preset) => preset.id) : [],
  );
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: readonly { item: unknown }[] }) => {
      setVisibleIds(viewableItems.map((token) => (token.item as { id: string }).id));
    },
    [],
  );
  const viewabilityConfig = useMemo(() => ({ itemVisiblePercentThreshold: 50 }), []);
  const loopingIds = useMemo(() => {
    if (!gateLoops) {
      return null;
    }
    const visible = presets.filter((preset) => visibleIds.includes(preset.id));
    return new Set(visible.slice(0, 6).map((preset) => preset.id));
  }, [gateLoops, presets, visibleIds]);

  return (
    <FlatList
      data={presets}
      keyExtractor={(preset) => preset.id}
      numColumns={2}
      style={styles.gridScroll}
      contentContainerStyle={styles.grid}
      showsVerticalScrollIndicator={false}
      accessibilityLabel={accessibilityLabel}
      onViewableItemsChanged={gateLoops ? onViewableItemsChanged : undefined}
      viewabilityConfig={gateLoops ? viewabilityConfig : undefined}
      renderItem={({ item: preset }) => {
        const active = preset.id === selectedId;
        const loop = !gateLoops || (loopingIds?.has(preset.id) ?? false);
        return (
          <View style={styles.cell}>
            <Pressable
              onPress={() => onSelect(preset)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={preset.label}
              style={({ pressed }) => [
                styles.tile,
                active && styles.tileActive,
                pressed && styles.pressed,
              ]}>
              {renderLabel ? (
                renderLabel(preset, loop)
              ) : (
                <ThemedText type="smallBold" numberOfLines={1} style={styles.tileLabel}>
                  {preset.label}
                </ThemedText>
              )}
            </Pressable>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  root: { paddingBottom: Spacing.two },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    minHeight: EditorMetrics.touchTarget,
  },
  action: {
    width: EditorMetrics.textPanelActionSize,
    height: EditorMetrics.textPanelActionSize,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionActive: { backgroundColor: FeedSurface.editorTextAction },
  glyph: { color: FeedSurface.onMedia },
  glyphItalic: { color: FeedSurface.onMedia, fontStyle: 'italic' },
  glyphDark: { color: FeedSurface.editorBackground },
  /** Pastille multicolore du sélecteur de couleur, comme dans l'éditeur photo. */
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
  /** Cadre carré du surlignage (rempli quand il est actif, comme la capture). */
  frameIcon: {
    width: EditorMetrics.iconSize,
    height: EditorMetrics.iconSize,
    borderRadius: Radii.xs,
    borderWidth: EditorMetrics.cropBorderWidth,
    borderColor: FeedSurface.onMediaFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameIconActive: {
    backgroundColor: FeedSurface.onMedia,
    borderColor: FeedSurface.onMedia,
  },
  /** Cercle pointillé des effets, comme le « A » en pointillés de la capture. */
  dottedIcon: {
    width: EditorMetrics.iconSize,
    height: EditorMetrics.iconSize,
    borderRadius: Radii.full,
    borderWidth: EditorMetrics.cropBorderWidth,
    borderColor: FeedSurface.onMediaFaint,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Champ invisible focalisé : le clavier s'ouvre, la frappe rend sur la scène. */
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    width: StyleSheet.hairlineWidth,
    height: StyleSheet.hairlineWidth,
  },
  gridScroll: { maxHeight: EditorMetrics.fontGridMaxHeight },
  grid: {
    paddingHorizontal: Spacing.three - EditorMetrics.fontTileGap / 2,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  cell: {
    width: '50%',
    padding: EditorMetrics.fontTileGap / 2,
  },
  tile: {
    height: EditorMetrics.fontTileHeight,
    borderRadius: Radii.md,
    backgroundColor: FeedSurface.editorFontTile,
    borderWidth: EditorMetrics.fontTileBorderWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileActive: { borderColor: FeedSurface.onMedia },
  tileLabel: {
    color: FeedSurface.onMedia,
    fontSize: EditorMetrics.fontTileSampleSize,
    textAlign: 'center',
  },
  tileLabelNone: { color: FeedSurface.onMediaFaint },
  pressed: { opacity: PressOpacity },
});
