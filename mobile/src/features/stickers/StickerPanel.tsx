import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
  useWindowDimensions,
} from 'react-native';

import type { PanelTheme } from '../emoji/EmojiPanel';
import { LiquidGlass } from '@/components/liquid-glass';
import {
  CATALOG_STICKERS,
  entriesForKeys,
  personalEntry,
  searchStickerEntries,
  type StickerEntry,
} from './stickerEntries';
import { pickStickerImage, savePickedSticker, type PickedStickerImage } from './stickerCreation';
import {
  addRecentSticker,
  removePersonalSticker,
  toggleStickerFavorite,
  type PersonalSticker,
} from './stickerLibrary';
import { useStickerLibrary } from './useStickerLibrary';
import { StickerView } from './StickerView';
import { FontWeight, PanelMetrics, PanelText, Radii, ScrimStrong, Spacing } from '@/constants/theme';

type Filter = 'all' | 'favorites' | 'recents' | 'personal';

type Props = {
  /** Hauteur de la section stickers (barre de recherche incluse). */
  height: number;
  theme: PanelTheme;
  onSendRef: (ref: string) => void;
  onSendPersonal: (sticker: PersonalSticker) => void;
  onSearchFocusChange?: (focused: boolean) => void;
};

const SEARCH_H = 48;
const COLUMNS = 4;
/** Gouttière de la grille : même jeton que le reste des panneaux de médias. */
const GRID_PADDING = PanelMetrics.gridPaddingX;

function hapticSelection(): void {
  Haptics.selectionAsync().catch(() => undefined);
}

export function StickerPanel({
  height,
  theme,
  onSendRef,
  onSendPersonal,
  onSearchFocusChange,
}: Props) {
  const { width } = useWindowDimensions();
  const library = useStickerLibrary();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [searchFocused, setSearchFocused] = useState(false);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<PickedStickerImage | null>(null);
  const listRef = useRef<FlatList<StickerEntry>>(null);
  const searchRef = useRef<TextInputInstance>(null);

  const cellSize = (width - GRID_PADDING * 2) / COLUMNS;
  const artSize = Math.round(cellSize - 14);
  const favorites = useMemo(() => new Set(library.favorites), [library.favorites]);
  const personalEntries = useMemo(
    () => library.personal.map(personalEntry),
    [library.personal],
  );
  const allEntries = useMemo(
    () => [...CATALOG_STICKERS, ...personalEntries],
    [personalEntries],
  );
  const favoriteEntries = useMemo(
    () => entriesForKeys(library.favorites, library),
    [library],
  );
  const recentEntries = useMemo(
    () => entriesForKeys(library.recents, library),
    [library],
  );

  const baseEntries =
    filter === 'favorites'
      ? favoriteEntries
      : filter === 'recents'
        ? recentEntries
        : filter === 'personal'
          ? personalEntries
          : allEntries;
  const visible = useMemo(
    () => searchStickerEntries(baseEntries, query),
    [baseEntries, query],
  );

  const handleSearchFocus = useCallback(() => {
    setSearchFocused(true);
    onSearchFocusChange?.(true);
  }, [onSearchFocusChange]);

  const handleSearchBlur = useCallback(() => {
    setSearchFocused(false);
    onSearchFocusChange?.(false);
  }, [onSearchFocusChange]);

  const chooseFilter = useCallback((next: Filter) => {
    setFilter(next);
    setQuery('');
    void Haptics.selectionAsync().catch(() => undefined);
  }, []);

  const send = useCallback(
    (entry: StickerEntry) => {
      hapticSelection();
      void addRecentSticker(entry.key).catch(() => undefined);
      if (entry.kind === 'catalog') onSendRef(entry.key);
      else onSendPersonal(entry.personal);
    },
    [onSendPersonal, onSendRef],
  );

  const toggleFavorite = useCallback((entry: StickerEntry) => {
    hapticSelection();
    void toggleStickerFavorite(entry.key).catch(() =>
      Alert.alert('Favoris indisponibles', "Impossible d'enregistrer ce favori."),
    );
  }, []);

  const deletePersonal = useCallback((entry: StickerEntry) => {
    if (entry.kind !== 'personal') return;
    Alert.alert(
      'Supprimer ce sticker ?',
      'Le retirer de « Mes stickers » le supprimera aussi de cet appareil.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => {
            void removePersonalSticker(entry.key).catch(() =>
              Alert.alert('Suppression impossible', 'Réessaie dans un instant.'),
            );
          },
        },
      ],
    );
  }, []);

  const openOptions = useCallback(
    (entry: StickerEntry) => {
      if (entry.kind === 'catalog') {
        toggleFavorite(entry);
        return;
      }
      hapticSelection();
      Alert.alert(entry.name, undefined, [
        {
          text: favorites.has(entry.key) ? 'Retirer des favoris' : 'Ajouter aux favoris',
          onPress: () => toggleFavorite(entry),
        },
        {
          text: 'Supprimer le sticker',
          style: 'destructive',
          onPress: () => deletePersonal(entry),
        },
        { text: 'Annuler', style: 'cancel' },
      ]);
    },
    [deletePersonal, favorites, toggleFavorite],
  );

  const beginCreate = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const picked = await pickStickerImage();
      if (picked) setPreview(picked);
    } catch (error) {
      Alert.alert(
        'Création impossible',
        error instanceof Error ? error.message : 'Impossible de choisir cette image.',
      );
    } finally {
      setCreating(false);
    }
  }, [creating]);

  const savePreview = useCallback(async () => {
    if (!preview || creating) return;
    setCreating(true);
    try {
      await savePickedSticker(preview);
      setPreview(null);
      setQuery('');
      setFilter('personal');
      requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
      hapticSelection();
    } catch (error) {
      Alert.alert(
        'Enregistrement impossible',
        error instanceof Error ? error.message : 'Impossible de créer ce sticker.',
      );
    } finally {
      setCreating(false);
    }
  }, [creating, preview]);

  const chips: { id: Filter; label: string }[] = useMemo(
    () => [
      { id: 'all', label: 'Tous' },
      { id: 'favorites', label: 'Favoris' },
      { id: 'recents', label: 'Récents' },
      {
        id: 'personal',
        label: personalEntries.length > 0 ? `Mes stickers · ${personalEntries.length}` : 'Mes stickers',
      },
    ],
    [personalEntries.length],
  );

  const emptyLabel = query.trim()
    ? 'Aucun sticker trouvé'
    : filter === 'favorites'
      ? 'Aucun favori — appui long sur un sticker'
      : filter === 'recents'
        ? 'Aucun sticker récent'
        : filter === 'personal'
          ? 'Aucun sticker personnel — crée le tien'
          : 'Aucun sticker';

  const header = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}>
      {chips.map((chip) => {
        const active = filter === chip.id && !query.trim();
        return (
          <Pressable
            key={chip.id}
            onPress={() => chooseFilter(chip.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.chip,
              {
                backgroundColor: active ? theme.tabActiveBg : 'transparent',
                borderColor: active ? theme.accent : theme.border,
              },
            ]}>
            <Text
              style={[
                styles.chipText,
                { color: active ? theme.accent : theme.subtle },
                active && styles.chipTextActive,
              ]}>
              {chip.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  return (
    <View style={{ height, backgroundColor: theme.panelBg }}>
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: theme.tabBg,
              borderColor: searchFocused ? theme.accent : theme.border,
            },
          ]}>
          <MaterialCommunityIcons name="magnify" size={18} color={theme.subtle} />
          <TextInput
            ref={searchRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Rechercher un sticker"
            placeholderTextColor={theme.subtle}
            style={[styles.searchInput, { color: theme.text }]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            onFocus={handleSearchFocus}
            onBlur={handleSearchBlur}
            accessibilityLabel="Rechercher un sticker"
          />
          {query ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Effacer la recherche">
              <MaterialCommunityIcons name="close-circle" size={18} color={theme.subtle} />
            </Pressable>
          ) : null}
          {searchFocused ? (
            <Pressable
              onPress={() => {
                setQuery('');
                searchRef.current?.blur();
                onSearchFocusChange?.(false);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Quitter la recherche">
              <MaterialCommunityIcons name="chevron-left" size={20} color={theme.subtle} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => void beginCreate()}
          disabled={creating}
          accessibilityRole="button"
          accessibilityLabel="Créer un sticker depuis la galerie"
          style={({ pressed }) => [
            styles.createPill,
            { backgroundColor: theme.tabBg, borderColor: theme.border },
            pressed && { opacity: 0.65 },
          ]}>
          {creating ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <>
              <MaterialCommunityIcons name="plus" size={18} color={theme.accent} />
              <Text style={[styles.createPillText, { color: theme.accent }]}>Créer</Text>
            </>
          )}
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={visible}
        keyExtractor={(item) => item.key}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.row}
        contentContainerStyle={[
          styles.grid,
          visible.length === 0 && { minHeight: Math.max(120, height - SEARCH_H - 80) },
        ]}
        style={{ height: Math.max(80, height - SEARCH_H) }}
        ListHeaderComponent={query.trim() ? undefined : header}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons name="sticker-emoji" size={30} color={theme.subtle} />
            <Text style={[styles.emptyText, { color: theme.subtle }]}>{emptyLabel}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const favorite = favorites.has(item.key);
          return (
            <Pressable
              onPress={() => send(item)}
              onLongPress={() => openOptions(item)}
              delayLongPress={300}
              accessibilityRole="button"
              accessibilityLabel={`Sticker ${item.name}${favorite ? ', favori' : ''}`}
              accessibilityHint="Envoyer ce sticker ; appui long pour les options"
              style={({ pressed }) => [
                styles.cell,
                { width: cellSize, height: cellSize },
                pressed && { opacity: 0.6, transform: [{ scale: 0.94 }] },
              ]}>
              {item.kind === 'catalog' ? (
                <StickerView sticker={item.sticker} size={artSize} />
              ) : (
                <Image
                  source={{ uri: item.personal.uri }}
                  style={{ width: artSize, height: artSize }}
                  contentFit="contain"
                  transition={100}
                  recyclingKey={item.key}
                  accessibilityIgnoresInvertColors
                />
              )}
              {favorite ? (
                <View style={[styles.favoriteBadge, { backgroundColor: theme.accent }]}>
                  <MaterialCommunityIcons name="star" size={11} color={theme.accentText} />
                </View>
              ) : null}
            </Pressable>
          );
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        windowSize={5}
        extraData={favorites}
      />

      <PreviewModal
        preview={preview}
        busy={creating}
        theme={theme}
        onCancel={() => setPreview(null)}
        onSave={() => void savePreview()}
      />
    </View>
  );
}

type PreviewProps = {
  preview: PickedStickerImage | null;
  busy: boolean;
  theme: PanelTheme;
  onCancel: () => void;
  onSave: () => void;
};

function PreviewModal({ preview, busy, theme, onCancel, onSave }: PreviewProps) {
  return (
    <Modal
      visible={preview !== null}
      transparent
      animationType="fade"
      onRequestClose={onCancel}>
      <View style={styles.modalBackdrop}>
        <View style={[styles.modalCard, { backgroundColor: theme.panelBg, borderColor: theme.border }]}>
          <Text style={[styles.modalTitle, { color: theme.text }]}>Aperçu du sticker</Text>
          <Text style={[styles.modalHint, { color: theme.subtle }]}>
            Il sera enregistré dans « Mes stickers » sur cet appareil.
          </Text>
          <Checkerboard>
            {preview ? (
              <Image
                source={{ uri: preview.uri }}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
              />
            ) : null}
          </Checkerboard>
          <View style={styles.modalActions}>
            <Pressable
              onPress={onCancel}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Annuler la création"
              style={[
                styles.modalButton,
                styles.modalButtonPlain,
                { backgroundColor: theme.panelBg, borderColor: theme.border },
              ]}>
              <Text style={{ color: theme.text, fontWeight: FontWeight.semibold }}>Annuler</Text>
            </Pressable>
            <Pressable
              onPress={onSave}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Enregistrer le sticker"
              style={styles.modalButton}>
              <LiquidGlass radius={Radii.button} style={styles.modalButtonGlass}>
                {busy ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <Text style={{ color: theme.text, fontWeight: FontWeight.bold }}>Enregistrer</Text>
                )}
              </LiquidGlass>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Checkerboard({ children }: { children: React.ReactNode }) {
  const size = 216;
  const squares = 8;
  const cell = size / squares;
  return (
    <View style={[styles.checker, { width: size, height: size }]}>
      {Array.from({ length: squares * squares }, (_, index) => {
        const row = Math.floor(index / squares);
        const column = index % squares;
        return (
          <View
            key={index}
            style={{
              position: 'absolute',
              left: column * cell,
              top: row * cell,
              width: cell,
              height: cell,
              backgroundColor: (row + column) % 2 === 0 ? PanelMetrics.checkerLight : PanelMetrics.checkerDark,
            }}
          />
        );
      })}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: PanelMetrics.inlineGap,
    paddingHorizontal: Spacing.two,
    marginTop: Spacing.one,
    marginBottom: Spacing.one,
  },
  searchBar: {
    flex: 1,
    height: PanelMetrics.searchBarHeight,
    paddingHorizontal: PanelMetrics.searchPaddingX,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: PanelMetrics.inlineGap,
  },
  searchInput: {
    flex: 1,
    height: PanelMetrics.searchInputHeight,
    ...PanelText.input,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  grid: { paddingHorizontal: PanelMetrics.gridPaddingX, paddingBottom: PanelMetrics.gridPaddingBottom },
  row: { gap: 0 },
  createPill: {
    height: PanelMetrics.pillHeight,
    paddingHorizontal: PanelMetrics.pillPaddingX,
    borderRadius: Radii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: PanelMetrics.pillGap,
  },
  createPillText: { ...PanelText.pill },
  chips: {
    paddingHorizontal: Spacing.two,
    paddingVertical: PanelMetrics.chipRowPaddingY,
    gap: PanelMetrics.inlineGap,
  },
  chip: {
    height: PanelMetrics.chipHeight,
    paddingHorizontal: PanelMetrics.chipPaddingX,
    borderRadius: Radii.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { ...PanelText.chip },
  chipTextActive: { ...PanelText.chipActive },
  cell: { alignItems: 'center', justifyContent: 'center' },
  favoriteBadge: {
    position: 'absolute',
    right: PanelMetrics.badgeRight,
    bottom: PanelMetrics.badgeBottom,
    width: PanelMetrics.badgeSize,
    height: PanelMetrics.badgeSize,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: PanelMetrics.emptyGap,
    paddingTop: Spacing.five,
  },
  emptyText: { ...PanelText.empty, textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: ScrimStrong,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  modalCard: {
    width: '100%',
    maxWidth: PanelMetrics.modalCardMaxWidth,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: PanelMetrics.modalCardPadding,
    gap: Spacing.threeHalf,
    alignItems: 'center',
  },
  modalTitle: { ...PanelText.modalTitle },
  modalHint: { ...PanelText.hint, textAlign: 'center' },
  checker: { borderRadius: Radii.md, overflow: 'hidden', backgroundColor: PanelMetrics.checkerDark },
  modalActions: {
    flexDirection: 'row',
    gap: PanelMetrics.searchPaddingX,
    alignSelf: 'stretch',
    marginTop: Spacing.one,
  },
  modalButton: {
    flex: 1,
    height: PanelMetrics.modalButtonHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalButtonPlain: {
    borderRadius: Radii.button,
    borderWidth: StyleSheet.hairlineWidth,
  },
  modalButtonGlass: {
    flex: 1,
    alignSelf: 'stretch',
    borderRadius: Radii.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
