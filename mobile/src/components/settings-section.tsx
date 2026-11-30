import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radii, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Bloc de réglages : un titre de section, puis un ou plusieurs groupes.
 *
 * Les réglages de l'app formaient une liste plate où l'on découvrait les
 * écrans par hasard. Une section nomme un domaine (« Confidentialité ») et
 * laisse les lignes parler d'elles-mêmes, comme dans Instagram ou les
 * réglages Android.
 */
export function SettingsSection({
  title,
  note,
  children,
}: {
  /** Titre de section ; absent pour une section sans titre. */
  title?: string;
  /** Explication sous le groupe (conséquence d'un réglage, par exemple). */
  note?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      {title ? (
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.title}>
          {title}
        </ThemedText>
      ) : null}
      {children}
      {note ? (
        <ThemedText type="micro" themeColor="textSecondary" style={styles.note}>
          {note}
        </ThemedText>
      ) : null}
    </View>
  );
}

/**
 * Groupe de lignes collées, à coins arrondis et fond unique.
 *
 * Il marque lui-même la dernière ligne (`last`) : chaque écran répétait sinon
 * `style={styles.lastRow}` et sa propre feuille de styles, avec l'oubli
 * fréquent qui laissait un trait sous le dernier élément.
 */
export function SettingsGroup({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const items = Children.toArray(children);
  return (
    <View style={[styles.group, { backgroundColor: theme.backgroundElement }]}>
      {items.map((child, index) =>
        isValidElement(child)
          ? cloneElement(child as ReactElement<{ last?: boolean }>, {
              last: index === items.length - 1,
            })
          : child,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  title: { paddingHorizontal: Spacing.one },
  note: { paddingHorizontal: Spacing.one },
  group: { borderRadius: Radii.md, overflow: 'hidden' },
});
