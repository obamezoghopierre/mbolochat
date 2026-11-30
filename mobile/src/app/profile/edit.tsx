import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radii, Spacing } from '@/constants/theme';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { useTheme } from '@/hooks/use-theme';
import { fr } from '@/i18n/fr';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useUserSettings } from '@/features/settings/useUserSettings';

const BIO_MAX_LENGTH = 160;
// Bornes alignées sur UpdateMeDto (api/src/users/dto/update-me.dto.ts).
const ABOUT_MAX_LENGTH = {
  pronouns: 60,
  work: 100,
  education: 100,
  relationship: 60,
  website: 200,
} as const;

/** Page « Modifier le profil ». */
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
  const [pronouns, setPronouns] = useState(user?.pronouns ?? '');
  const [work, setWork] = useState(user?.work ?? '');
  const [education, setEducation] = useState(user?.education ?? '');
  const [relationship, setRelationship] = useState(user?.relationship ?? '');
  const [website, setWebsite] = useState(user?.website ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Une seule opération média à la fois.
  const mediaBusy = uploading || deleting;

  const scrollRef = useRef<ScrollViewInstance>(null);

  // Android réduit la fenêtre sous le clavier mais ne fait jamais défiler le
  // champ focus dans la vue : on l'amène nous-mêmes, une fois le resize posé.
  const scrollToBio = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 350);
  }, []);

  const save = useCallback(async () => {
    if (!token || !user) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateProfile(token, {
        displayName: displayName.trim() || user.displayName,
        bio: bio.trim(),
        pronouns: pronouns.trim(),
        work: work.trim(),
        education: education.trim(),
        relationship: relationship.trim(),
        website: website.trim(),
      });
      setUser(updated);
      router.back();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }, [
    token,
    user,
    displayName,
    bio,
    pronouns,
    work,
    education,
    relationship,
    website,
    setUser,
    router,
  ]);

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const pickAvatar = async () => {
    if (mediaBusy) {
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Permission refusée pour la galerie.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]?.base64) {
      return;
    }
    const asset = result.assets[0];
    if (!asset.base64) {
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const updated = await api.uploadAvatar(token, asset.base64, asset.mimeType ?? 'image/jpeg');
      setUser(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload impossible.');
    } finally {
      setUploading(false);
    }
  };

  const removeAvatar = async () => {
    if (!token || !user?.avatarUrl || mediaBusy) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const updated = await api.deleteAvatar(token);
      setUser(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteAvatar = () => {
    if (!user?.avatarUrl || mediaBusy) {
      return;
    }
    Alert.alert(
      'Supprimer la photo ?',
      'Ton avatar par défaut sera affiché à la place.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Supprimer', style: 'destructive', onPress: () => void removeAvatar() },
      ],
    );
  };

  return (
    <ThemedView
      style={[
        styles.container,
        keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
      ]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}>
        <Stack.Screen
          options={{
            title: 'Modifier le profil',
            headerRight: () => (
              <Pressable
                onPress={() => void save()}
                hitSlop={8}
                disabled={saving || mediaBusy}>
                <ThemedText style={[styles.save, { color: theme.accent }]}>
                  {saving ? '…' : 'Enregistrer'}
                </ThemedText>
              </Pressable>
            ),
          }}
        />
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + Spacing.four },
          ]}
          keyboardShouldPersistTaps="handled">
          <View style={styles.photoRow}>
            <Avatar
              name={user.displayName}
              uri={user.avatarUrl}
              size={86}
              gender={user.gender}
            />
            <View style={styles.photoActions}>
              <Pressable
                onPress={() => void pickAvatar()}
                disabled={mediaBusy}>
                <ThemedText style={[styles.changePhoto, { color: theme.accent }]}>
                  {uploading ? 'Envoi…' : 'Changer la photo'}
                </ThemedText>
              </Pressable>
              {user.avatarUrl ? (
                <Pressable
                  onPress={confirmDeleteAvatar}
                  disabled={mediaBusy}
                  hitSlop={6}>
                  <ThemedText style={[styles.deletePhoto, { color: theme.danger }]}>
                    {deleting ? 'Suppression…' : 'Supprimer la photo'}
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.field}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Nom
            </ThemedText>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              onFocus={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
              placeholder="Ton nom"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.backgroundElement, color: theme.text },
              ]}
            />
          </View>

          <View style={styles.field}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Nom d&apos;utilisateur
            </ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={[
                styles.input,
                styles.readonly,
                { backgroundColor: theme.backgroundElement, color: theme.textSecondary },
              ]}>
              @{user.username}
            </ThemedText>
          </View>

          <View style={styles.field}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Ville
            </ThemedText>
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={[
                styles.input,
                styles.readonly,
                { backgroundColor: theme.backgroundElement, color: theme.textSecondary },
              ]}>
              {settings.city ?? fr.location.unknownCity}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {fr.location.automatic}
            </ThemedText>
          </View>

          <View style={styles.field}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Biographie
            </ThemedText>
            <TextInput
              value={bio}
              onChangeText={(value) => {
                setBio(value.slice(0, BIO_MAX_LENGTH));
                requestAnimationFrame(() =>
                  scrollRef.current?.scrollToEnd({ animated: false }),
                );
              }}
              onFocus={scrollToBio}
              placeholder="Parle un peu de toi"
              placeholderTextColor={theme.textSecondary}
              multiline
              numberOfLines={4}
              style={[
                styles.input,
                styles.bioInput,
                { backgroundColor: theme.backgroundElement, color: theme.text },
              ]}
            />
            <ThemedText type="small" themeColor="textSecondary">
              {bio.length}/{BIO_MAX_LENGTH}
            </ThemedText>
          </View>

          <EditField
            label={fr.profile.fieldPronouns}
            placeholder={fr.profile.fieldPronounsPlaceholder}
            value={pronouns}
            onChangeText={setPronouns}
            maxLength={ABOUT_MAX_LENGTH.pronouns}
          />
          <EditField
            label={fr.profile.fieldWork}
            placeholder={fr.profile.fieldWorkPlaceholder}
            value={work}
            onChangeText={setWork}
            maxLength={ABOUT_MAX_LENGTH.work}
          />
          <EditField
            label={fr.profile.fieldEducation}
            placeholder={fr.profile.fieldEducationPlaceholder}
            value={education}
            onChangeText={setEducation}
            maxLength={ABOUT_MAX_LENGTH.education}
          />
          <EditField
            label={fr.profile.fieldRelationship}
            placeholder={fr.profile.fieldRelationshipPlaceholder}
            value={relationship}
            onChangeText={setRelationship}
            maxLength={ABOUT_MAX_LENGTH.relationship}
          />
          <EditField
            label={fr.profile.fieldWebsite}
            placeholder={fr.profile.fieldWebsitePlaceholder}
            value={website}
            onChangeText={setWebsite}
            maxLength={ABOUT_MAX_LENGTH.website}
            keyboardType="url"
          />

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

/** Champ texte simple de la fiche « À propos » (libellé + input borné). */
function EditField({
  label,
  placeholder,
  value,
  onChangeText,
  maxLength,
  keyboardType,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
  maxLength: number;
  keyboardType?: 'default' | 'url';
}) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      <TextInput
        value={value}
        onChangeText={(next) => onChangeText(next.slice(0, maxLength))}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        keyboardType={keyboardType}
        autoCapitalize="none"
        style={[
          styles.input,
          { backgroundColor: theme.backgroundElement, color: theme.text },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
    paddingBottom: Spacing.two,
  },
  photoActions: {
    flex: 1,
    gap: Spacing.two,
  },
  changePhoto: {
    fontWeight: '700',
    fontSize: 15,
  },
  deletePhoto: {
    fontWeight: '600',
    fontSize: 14,
  },
  field: {
    gap: Spacing.one,
  },
  input: {
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    fontSize: 16,
  },
  readonly: {
    opacity: 0.8,
  },
  bioInput: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  save: {
    fontWeight: '700',
    fontSize: 16,
  },
});
