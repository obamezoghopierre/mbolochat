import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { Fonts, FontWeight, Type, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTextScale } from '@/lib/text-scale';

export type ThemedTextProps = TextProps & {
  type?:
    | 'default'
    | 'title'
    | 'subtitle'
    | 'screenTitle'
    | 'sectionTitle'
    | 'body'
    | 'small'
    | 'smallBold'
    | 'caption'
    | 'micro'
    | 'link'
    | 'linkPrimary'
    | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const { factor } = useTextScale();
  const color = type === 'linkPrimary' ? theme.accentStrong : theme[themeColor ?? 'text'];
  const base = styles[type] as TextStyle;
  const scaled: TextStyle =
    factor === 1
      ? base
      : {
          ...base,
          ...(typeof base.fontSize === 'number' ? { fontSize: base.fontSize * factor } : null),
          ...(typeof base.lineHeight === 'number'
            ? { lineHeight: base.lineHeight * factor }
            : null),
        };

  return <Text style={[{ color }, scaled, style]} {...rest} />;
}

/**
 * Échelle typographique : chaque entrée pointe sur `Type`, aucune valeur locale.
 * Les noms de clés sont ceux de `ThemedTextProps['type']`, pas ceux de `Type`.
 */
const styles = StyleSheet.create({
  small: Type.small,
  smallBold: Type.smallBold,
  default: Type.text,
  screenTitle: Type.screenTitle,
  sectionTitle: Type.sectionTitle,
  body: Type.body,
  caption: Type.caption,
  micro: Type.micro,
  title: Type.display,
  subtitle: Type.displaySmall,
  link: Type.link,
  linkPrimary: Type.link,
  code: {
    ...Type.sender,
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: FontWeight.bold }) ?? FontWeight.medium,
  },
});
