import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Redirect, Stack, useRouter } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import { Image as ImageIcon, ImagePlus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { CoverEdgeFades } from "@/components/profile-view";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import {
  Gutter,
  Motion,
  ProfileMetrics,
  Radii,
  Scrim,
  Spacing,
} from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { fr } from "@/i18n/fr";
import { ApiError, api } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { useAuth } from "@/lib/auth-context";

/**
 * Page dédiée à la photo de couverture du profil : aperçu contextuel (la
 * couverture telle qu'elle apparaît, avatar et nom en dessous), « Changer »
 * ouvre la galerie puis l'ajusteur `/profile/cover`, « Supprimer » retire la
 * photo.
 */
export default function CoverEditScreen() {
  const { token, user, setUser } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coverUri = user?.coverUrl
    ? user.coverUrl.startsWith("http") || user.coverUrl.startsWith("data:")
      ? user.coverUrl
      : `${API_URL}${user.coverUrl}`
    : null;

  if (!token || !user) {
    return <Redirect href="/login" />;
  }

  const pickCover = async () => {
    if (deleting) {
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError("Permission refusée pour la galerie.");
      return;
    }
    // Pas de recadrage système : l'ajusteur `/profile/cover` montre le cadre
    // exact du profil et laisse glisser/pincer avant l'envoi, comme Facebook.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 1,
    });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset?.uri) {
      return;
    }
    router.push({ pathname: "/profile/cover", params: { uri: asset.uri } });
  };

  const removeCover = async () => {
    if (!token || !user.coverUrl || deleting) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      const updated = await api.deleteCover(token);
      setUser(updated);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Suppression impossible.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteCover = () => {
    if (!user.coverUrl || deleting) {
      return;
    }
    Alert.alert(fr.profile.coverDeleteTitle, fr.profile.coverDeleteBody, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: () => void removeCover(),
      },
    ]);
  };

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: fr.profile.coverTitle }} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + Spacing.four },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Aperçu contextuel : la couverture bord à bord comme sur le profil,
            l'avatar qui la chevauche et le nom en dessous — on voit le rendu
            exact avant de choisir une image. */}
        <View>
          <Pressable
            onPress={() => void pickCover()}
            disabled={deleting}
            accessibilityRole="button"
            accessibilityLabel={fr.profile.coverTitle}
            style={({ pressed }) => [
              styles.coverArea,
              { backgroundColor: theme.backgroundElement },
              pressed && styles.pressed,
            ]}
          >
            {coverUri ? (
              <Image
                source={{ uri: coverUri }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="disk"
                recyclingKey={coverUri}
                transition={Motion.fast}
              />
            ) : (
              <View style={styles.coverEmpty}>
                <Icon icon={ImageIcon} size={28} color={theme.textSecondary} />
                <ThemedText type="small" themeColor="textSecondary">
                  {fr.profile.coverEmpty}
                </ThemedText>
              </View>
            )}
            <CoverEdgeFades color={theme.background} />
            {deleting ? (
              <View style={styles.coverBusy} pointerEvents="none">
                <ActivityIndicator color={theme.onAccent} />
              </View>
            ) : null}
          </Pressable>

          <View style={styles.previewIdentity}>
            <Avatar
              name={user.displayName}
              uri={user.avatarUrl}
              size={ProfileMetrics.coverPreviewAvatar}
            />
            <View style={styles.previewText}>
              <ThemedText
                type="body"
                numberOfLines={1}
                style={styles.previewName}
              >
                {user.displayName}
              </ThemedText>
              <ThemedText
                type="small"
                themeColor="textSecondary"
                numberOfLines={1}
              >
                @{user.username}
              </ThemedText>
            </View>
          </View>
        </View>

        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          {fr.profile.coverEditHint}
        </ThemedText>

        <View style={styles.actions}>
          <CoverButton
            label={
              coverUri ? fr.profile.changeCoverShort : fr.profile.addCoverShort
            }
            icon={ImagePlus}
            onPress={() => void pickCover()}
            primary
          />
          {coverUri ? (
            <CoverButton
              label={fr.profile.removeCoverShort}
              icon={Trash2}
              onPress={confirmDeleteCover}
              danger
              loading={deleting}
            />
          ) : null}
        </View>

        {error ? (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

/** Bouton fin de la page couverture : pilule compacte, icône + libellé. */
function CoverButton({
  label,
  icon,
  onPress,
  primary = false,
  danger = false,
  loading = false,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  loading?: boolean;
}) {
  const theme = useTheme();
  const tint = primary ? theme.onAccent : danger ? theme.danger : theme.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? theme.accent : theme.backgroundElement,
          borderColor: danger ? theme.danger : "transparent",
          opacity: pressed || loading ? 0.7 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={primary ? theme.onAccent : theme.danger}
        />
      ) : (
        <>
          <Icon icon={icon} size={15} color={tint} />
          <ThemedText
            type="small"
            numberOfLines={1}
            style={{ color: tint, fontWeight: "600" }}
          >
            {label}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  coverArea: {
    height: ProfileMetrics.coverHeight,
    marginHorizontal: -Gutter,
    overflow: "hidden",
  },
  coverEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.one,
  },
  coverBusy: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Scrim,
  },
  previewIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    marginTop: -(ProfileMetrics.coverPreviewAvatar / 2),
    paddingBottom: Spacing.two,
  },
  previewText: { flex: 1, minWidth: 0 },
  previewName: { fontWeight: "700" },
  hint: { marginTop: Spacing.half },
  actions: { flexDirection: "row", gap: Spacing.two },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.one,
    minHeight: Spacing.five + Spacing.one,
    paddingHorizontal: Spacing.two,
    borderRadius: Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
});
