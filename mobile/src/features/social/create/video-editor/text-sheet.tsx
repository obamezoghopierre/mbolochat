import { Keyboard, TextAlignCenter, TextAlignEnd, TextAlignStart } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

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
import { MAX_OVERLAY_TEXT, clampTextScale } from '@/features/social/create/edit-text';
import { normalizeTextColor } from '@/features/social/create/edit-text-color';
import {
  effectiveTextAlign,
  nextTextAlign,
  nextTextStyle,
  textStyleLabel,
} from '@/features/social/create/edit-text-style';
import { TextColorPanel } from '@/features/social/create/text-color-panel';
import { TextFontGrid } from '@/features/social/create/text-font-grid';
import { isDefaultTextFont } from '@/features/social/create/text-fonts';
import { ValueSlider } from '@/features/social/create/value-slider';
import { fr } from '@/i18n/fr';

import type { MontageText, MontageTextDressing } from './montage';

/** Panneau ouvert sous la saisie : le clavier, le catalogue de polices ou les couleurs. */
type TextSection = 'keyboard' | 'fonts' | 'color';

/**
 * Feuille de l'outil « Texte » du montage.
 *
 * Elle ne réécrit rien : la grille des polices, le sélecteur de couleur et ses
 * curseurs HSL sont ceux de l'éditeur de publication, donc un texte réglé ici se
 * retrouve à l'identique dans l'aperçu et dans le fil. La scène reste visible
 * au-dessus de la feuille : on juge le réglage sur la vidéo, pas dans un menu.
 *
 * Le style et l'alignement sont des cycles (bouton « A » et icône d'alignement),
 * comme sur Instagram : un appui change le rendu, sans ouvrir de sous-menu.
 */
export function TextSheet({
  text,
  onTextChange,
  onDress,
  onClear,
}: {
  text: MontageText | null;
  onTextChange: (value: string) => void;
  /** Applique un habillage au texte, sans toucher au texte lui-même. */
  onDress: (patch: MontageTextDressing) => void;
  onClear: () => void;
}) {
  const [section, setSection] = useState<TextSection>('keyboard');

  // La taille est une fraction de la largeur du média : le curseur la montre en
  // pourcentage, la même échelle que la barre de l'éditeur de publication.
  const defaultPercent = Math.round(EditorMetrics.textOverlayRatio * 100);
  const percent = Math.round((text?.scale ?? EditorMetrics.textOverlayRatio) * 100);
  const align = effectiveTextAlign(text?.align);
  const hasText = (text?.text ?? '').length > 0;

  const changeScale = useCallback(
    (next: number) => {
      // Revenir à la taille par défaut n'est pas un choix : rien n'est stocké.
      onDress({
        scale: next === defaultPercent ? null : clampTextScale(next / 100, EditorMetrics),
      });
    },
    [defaultPercent, onDress],
  );

  const chooseFont = useCallback(
    (id: string) => onDress({ font: isDefaultTextFont(id) ? null : id }),
    [onDress],
  );

  const chooseColor = useCallback(
    (hex: string) => onDress({ color: normalizeTextColor(hex) }),
    [onDress],
  );

  return (
    <View style={styles.root}>
      {/* Rangée des cinq actions, dans l'ordre de l'éditeur de publication. */}
      <View style={styles.actions} accessibilityLabel={fr.social.editTextOptions}>
        <Pressable
          onPress={() => setSection('keyboard')}
          accessibilityRole="button"
          accessibilityLabel={fr.social.editTextKeyboard}
          accessibilityState={{ selected: section === 'keyboard' }}
          style={({ pressed }) => [
            styles.action,
            section === 'keyboard' && styles.actionActive,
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
          onPress={() => onDress({ style: nextTextStyle(text?.style) })}
          accessibilityRole="button"
          accessibilityLabel={`${fr.social.editTextStyle} : ${textStyleLabel(text?.style)}`}
          accessibilityState={{ selected: text?.style !== null && text?.style !== undefined }}
          style={({ pressed }) => [
            styles.action,
            text?.style !== null && text?.style !== undefined && styles.actionActive,
            pressed && styles.pressed,
          ]}>
          <View style={styles.frameIcon}>
            <ThemedText type="micro" style={styles.glyph}>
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
          accessibilityState={{ selected: text?.align !== null && text?.align !== undefined }}
          style={({ pressed }) => [
            styles.action,
            text?.align !== null && text?.align !== undefined && styles.actionActive,
            pressed && styles.pressed,
          ]}>
          <View style={styles.frameIcon}>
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
          </View>
        </Pressable>
      </View>

      {/* Taille du texte : la fraction de largeur du média, en pourcentage. */}
      <View style={styles.sizeRow}>
        <ThemedText type="caption" style={styles.sizeLabel}>
          {fr.social.editTextSize}
        </ThemedText>
        <View style={styles.sizeSlider}>
          <ValueSlider
            value={percent}
            min={Math.round(EditorMetrics.textScaleMin * 100)}
            max={Math.round(EditorMetrics.textScaleMax * 100)}
            onChange={changeScale}
            accessibilityLabel={fr.social.editTextSize}
          />
        </View>
      </View>

      {section === 'fonts' ? (
        <TextFontGrid selected={text?.font ?? null} onSelect={chooseFont} />
      ) : null}

      {section === 'color' ? (
        <TextColorPanel color={text?.color ?? null} onChange={chooseColor} />
      ) : null}

      {section === 'keyboard' ? (
        <View style={styles.inputBlock}>
          <TextInput
            value={text?.text ?? ''}
            onChangeText={onTextChange}
            placeholder={fr.social.editsTextPlaceholder}
            placeholderTextColor={FeedSurface.onMediaFaint}
            multiline
            maxLength={MAX_OVERLAY_TEXT}
            cursorColor={FeedSurface.accent}
            selectionColor={FeedSurface.accent}
            style={styles.input}
            accessibilityLabel={fr.social.editsTextTitle}
          />
          {hasText ? (
            <Pressable
              onPress={onClear}
              accessibilityRole="button"
              accessibilityLabel={fr.social.editsTextClear}
              style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
              <ThemedText type="smallBold" style={styles.clearLabel}>
                {fr.social.editsTextClear}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingBottom: Spacing.two },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: EditorMetrics.textPanelActionGap,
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
  /** Cadre carré autour du « A » (style) et de l'icône d'alignement. */
  frameIcon: {
    width: EditorMetrics.iconSize,
    height: EditorMetrics.iconSize,
    borderRadius: Radii.xs,
    borderWidth: EditorMetrics.cropBorderWidth,
    borderColor: FeedSurface.onMediaFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  sizeLabel: { color: FeedSurface.onMediaSoft },
  sizeSlider: { flex: 1 },
  inputBlock: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  input: {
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
  clear: {
    minHeight: EditorMetrics.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: FeedSurface.onMediaFaint,
  },
  clearLabel: { color: FeedSurface.onMediaSoft },
  pressed: { opacity: PressOpacity },
});
