import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Settings } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { CustomTabBar } from '@/components/navigation/custom-tab-bar';
import { useAuth } from '@/lib/auth-context';
import { fr } from '@/i18n/fr';
import { ProfileMetrics, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Navigation principale du produit fusionné (plan §10) :
 * Fil · Réels · Activité · Messages · Profil.
 *
 * Les écrans restent des fichiers de route ordinaires : le groupe `(tabs)`
 * n'apparaît pas dans l'URL, donc `/chats` et `/profile` gardent leur chemin et
 * les liens existants continuent de fonctionner.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      // « Accueil » (le fil, index.tsx) est l'onglet principal : premier écran
      // du navigateur, c'est donc la route initiale qui s'ouvre au lancement.
      // Barre maison (src/components/navigation/custom-tab-bar.tsx) : animations
      // Reanimated et transparence sur le fil.
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        // La barre gère elle-même couleurs et typographie ; ces options ne sont
        // là que pour les consommateurs qui lisent le thème du navigateur.
        tabBarActiveTintColor: theme.accentStrong,
        tabBarInactiveTintColor: theme.textSecondary,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: fr.tabs.feed,
        }}
      />
      <Tabs.Screen
        name="reels"
        options={{
          title: fr.tabs.reels,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: fr.tabs.notifications,
        }}
      />
      {/*
        Créer n'est pas un onglet : sa place est prise par les notifications.
        Le hub vit dans `app/create/` (hors des onglets) et s'ouvre via
        `router.push('/create')` depuis le bouton + du fil.
      */}
      <Tabs.Screen
        name="chats"
        options={{
          title: fr.tabs.chats,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          // Sans `title`, la barre d'onglets retombait sur le nom de route :
          // l'onglet affichait « profile », en anglais et en minuscules.
          title: fr.tabs.profile,
          // La barre porte le @pseudo centré : le nom complet et le badge
          // vérifié restent dans l'en-tête du profil, sous la couverture.
          // L'icône Paramètres reste à droite. Barre opaque et réduite
          // (statut bar + 48 px) pour laisser respirer la couverture.
          headerShown: true,
          headerShadowVisible: false,
          headerStyle: {
            backgroundColor: theme.background,
            height: insets.top + ProfileMetrics.headerBarHeight,
          },
          headerTitleAlign: 'center',
          headerTitle: () => <ProfileHeaderTitle />,
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={8}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel={fr.tabs.settings}>
              <Icon icon={Settings} size={22} color={theme.text} />
            </Pressable>
          ),
        }}
      />
    </Tabs>
  );
}

/** @pseudo centré dans la barre du haut de l'onglet Profil. */
function ProfileHeaderTitle() {
  const { user } = useAuth();
  return (
    <ThemedText type="sectionTitle" numberOfLines={1}>
      {user?.username ? `@${user.username}` : ''}
    </ThemedText>
  );
}

// La hauteur et la surface de la barre vivent dans `constants/theme.ts`
// (`TabBarHeight`, `TabBarSurface`), avec le contenu plein écran posé dessus.

const styles = StyleSheet.create({
  // Sans marge, l'icône vient coller au bord droit alors que le titre garde
  // 16 px à gauche : l'en-tête paraît déséquilibré.
  headerButton: {
    marginRight: Spacing.three,
  },
});
