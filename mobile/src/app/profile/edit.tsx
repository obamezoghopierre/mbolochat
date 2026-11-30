import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FontWeight, ProfileMetrics, Spacing, Type } from '@/constants/theme';
import { useUserSettings } from '@/features/settings/useUserSettings';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { cache } from '@/lib/cache';

/** Plafonds alignés sur `UpdateMeDto` : le serveur reste l'autorité. */
const NAME_MAX_LENGTH = 48;
const BIO_MAX_LENGTH = 200;

/**
 * Page « Modifier le profil » : les textes ici, les deux photos sur leur propre
 * écran (`/profile/photos`), accessible d'une ligne.
 */
export default function EditProfileScreen() {
  const { token, user, setUser } = useAuth();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const router = useRouter();
  const params = useLocalSearchParams<{ displayName?: string; bio?: string }>();
  const { settings } = useUserSettings();

  const [displayName, setDisplayName] = useState(params.displayName ?? user?.displayName ?? '');
  const [bio, setBio] = useState(params.bio ?? user?.bio ?? '');
  /** Valeurs d'ouverture : sert à savoir s'il reste quelque chose à enregistrer. */
  const [initial] = useState(() => ({
    displayName: params.displayName ?? user?.displayName ?? '',
    bio: params.bio ?? user?.bio ?? '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);

  // Android réduit la fenêtre sous le clavier mais ne fait jamais défiler le
  // champ focus dans la vue : on l'amène nous-mêmes, une fois le resize posé.
  const scrollToBio = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 350);
  }, []);

  const trimmedName = displayName.trim();
  const nameIsEmpty = trimmedName.length === 0;
  /**
   * Une valeur passée en paramètre vient d'un autre écran (« enregistrer ce
   * nom sur mon profil ») : elle est déjà une intention, donc enregistrable
   * sans retouche.
   */
  const prefilled = params.displayName !== undefined || params.bio !== undefined;
  const dirty =
    prefilled || trimmedName !== initial.displayName.trim() || bio.trim() !== initial.bio.trim();
  /** Rien à envoyer ni en cours : « Enregistrer » reste sans effet. */
  const canSave = dirty && !saving && !nameIsEmpty;

  const save = useCallback(async () => {
    if (!token || !user || !canSave) {
      return;
    }
    setSaving(true);
    setError(null);
    setNameError(null);
    try {
      const updated = await api.updateProfile(token, {
        displayName: trimmedName,
        bio: bio.trim(),
      });
      setUser(updated);
      // Le profil en cache est mis à jour avant le retour : l'onglet Profil
      // affiche la nouvelle identité sans repasser par l'ancienne.
      cache.patchProfile(user.id, { displayName: updated.displayName, bio: updated.bio });
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fr.profile.saveError);
    } finally {
      setSaving(false);
    }
  }, [bio, canSave, router, setUser, token, trimmedName, user]);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const city = settings.city ?? fr.location.unknownCity;

  return (
    <ThemedView
      style={[styles.container, keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}>
        <Stack.Screen
          options={{
            title: fr.profile.editTitle,
            headerRight: () => (
              <Pressable
                onPress={() => void save()}
                hitSlop={8}
                disabled={!canSave}
                accessibilityRole="button"
                accessibilityLabel={fr.common.save}
                accessibilityState={{ disabled: !canSave, busy: saving }}
                style={({ pressed }) => [styles.headerAction, pressed && { opacity: 0.6 }]}>
                {saving ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : (
                  <ThemedText
                    style={[
                      styles.headerActionLabel,
                      { color: canSave ? theme.accent : theme.textSecondary },
                    ]}>
                    {fr.common.save}
                  </ThemedText>
                )}
              </Pressable>
            ),
          }}
        />
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.five }]}
          keyboardShouldPersistTaps="handled">
          <Pressable
            onPress={() => router.push('/profile/photos')}
            accessibilityRole="button"
            accessibilityLabel={fr.profile.photosTitle}
            style={({ pressed }) => [
              styles.photoRow,
              { borderBottomColor: theme.border },
              pressed && { opacity: 0.6 },
            ]}>
            <Avatar
              name={user.displayName}
              uri={user.avatarUrl}
              size={ProfileMetrics.avatarThumb}
              gender={user.gender}
            />
            <ThemedText style={styles.photoLabel}>{fr.profile.photosTitle}</ThemedText>
            <Icon icon={ChevronRight} size={16} color={theme.textSecondary} />
          </Pressable>

          <View>
            <View style={[styles.row, { borderBottomColor: theme.border }]}>
              <ThemedText style={styles.rowLabel}>{fr.profile.nameLabel}</ThemedText>
              <TextInput
                value={displayName}
                onChangeText={(value) => {
                  setDisplayName(value.slice(0, NAME_MAX_LENGTH));
                  setNameError(null);
                }}
                onFocus={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
                onBlur={() => setNameError(nameIsEmpty ? fr.profile.nameRequired : null)}
                placeholder={fr.profile.namePlaceholder}
                placeholderTextColor={theme.textSecondary}
                maxLength={NAME_MAX_LENGTH}
                returnKeyType="done"
                accessibilityLabel={fr.profile.nameLabel}
                style={[styles.rowInput, { color: theme.text }]}
              />
            </View>

            <View style={[styles.row, { borderBottomColor: theme.border }]}>
              <ThemedText style={styles.rowLabel}>{fr.profile.usernameLabel}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.rowValue}>
                @{user.username}
              </ThemedText>
            </View>

            <Pressable
              onPress={() => router.push('/settings/location')}
              accessibilityRole="button"
              accessibilityLabel={fr.profile.cityLabel}
              style={({ pressed }) => [
                styles.row,
                styles.rowLast,
                pressed && { opacity: 0.6 },
              ]}>
              <ThemedText style={styles.rowLabel}>{fr.profile.cityLabel}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.rowValue}>
                {city}
              </ThemedText>
              <Icon icon={ChevronRight} size={16} color={theme.textSecondary} />
            </Pressable>
          </View>

          {nameError ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {nameError}
            </ThemedText>
          ) : null}

          <View style={styles.bioBlock}>
            <ThemedText style={styles.rowLabel}>{fr.profile.bioLabel}</ThemedText>
            <TextInput
              value={bio}
              onChangeText={(value) => {
                setBio(value.slice(0, BIO_MAX_LENGTH));
                requestAnimationFrame(() =>
                  scrollRef.current?.scrollToEnd({ animated: false }),
                );
              }}
              onFocus={scrollToBio}
              placeholder={fr.profile.bioPlaceholder}
              placeholderTextColor={theme.textSecondary}
              maxLength={BIO_MAX_LENGTH}
              multiline
              accessibilityLabel={fr.profile.bioLabel}
              style={[styles.bioInput, { color: theme.text, borderBottomColor: theme.border }]}
            />
            <ThemedText type="small" themeColor="textSecondary" style={styles.counter}>
              {bio.length}/{BIO_MAX_LENGTH}
            </ThemedText>
          </View>

          {error ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  headerAction: { minWidth: ProfileMetrics.headerAction, alignItems: 'flex-end' },
  headerActionLabel: { ...Type.body, fontWeight: FontWeight.semibold },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Spacing.five + Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: Spacing.three,
  },
  photoLabel: { ...Type.body, flex: 1, fontWeight: FontWeight.semibold },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: Spacing.five + Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
  },
  rowLast: { borderBottomWidth: 0 },
  rowLabel: { ...Type.body, width: ProfileMetrics.editLabelWidth },
  rowInput: { ...Type.body, flex: 1, textAlign: 'right', paddingVertical: Spacing.one },
  rowValue: { flex: 1, textAlign: 'right' },
  bioBlock: { gap: Spacing.one },
  bioInput: {
    ...Type.body,
    minHeight: Spacing.six + Spacing.five,
    textAlignVertical: 'top',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
  },
  counter: { textAlign: 'right' },
});
