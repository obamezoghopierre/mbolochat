import { Platform, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  FEED_TEXT_FONT,
  TEXT_CARD_PADDING,
  fitFeedTypography,
} from '@/features/social/create/text-card';
import {
  textColorByKey,
  textFontByKey,
  textFontStyle,
} from '@/features/social/text-style';
import type { TextSlideContent } from '@/lib/types';
import { useTextPostTones } from './feed-tokens';
import { TextPostBackdrop } from './text-backdrop';
import { MULTIPAGE_BODY_MAX_LINES } from './text-page';

/**
 * Diapositive texte d'un carrousel mixte (`slideKind = 'text'`) : même rendu
 * qu'une page de post texte — fond dégradé du catalogue, police/alignement/
 * couleur par clés, taille manuelle en points ou auto-fit — mais sans le
 * pager ni les jetons cliquables : c'est une carte de carrousel, pas un post
 * texte multi-pages.
 */
export function TextCarouselSlide({
  textSlide,
  width,
  height,
}: {
  textSlide: TextSlideContent;
  width: number;
  height: number;
}) {
  const tones = useTextPostTones();
  const fontSpec = textFontByKey(textSlide.font);
  const align =
    textSlide.align === 'left' ||
    textSlide.align === 'center' ||
    textSlide.align === 'right'
      ? textSlide.align
      : 'center';
  const color = textSlide.color
    ? textColorByKey(textSlide.color)?.color
    : undefined;
  const fit = fitFeedTypography(
    [{ title: '', body: textSlide.content }],
    width - TEXT_CARD_PADDING * 2,
    height - TEXT_CARD_PADDING * 2,
    fontSpec?.charRatio,
    textSlide.size ?? FEED_TEXT_FONT.max,
  );
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <TextPostBackdrop backgroundKey={textSlide.background ?? null} />
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          // Même marge que le compositeur et les pages de post texte : un
          // texte justifié ne colle pas les bords du visuel.
          padding: TEXT_CARD_PADDING,
        }}>
        <ThemedText
          style={[
            { color: tones.textSoft },
            {
              ...textFontStyle(fontSpec, Platform.OS),
              textAlign: align,
              ...(color ? { color } : {}),
            },
            fit
              ? { fontSize: fit.bodySize, lineHeight: fit.bodyLineHeight }
              : null,
          ]}
          numberOfLines={MULTIPAGE_BODY_MAX_LINES}>
          {textSlide.content}
        </ThemedText>
      </View>
    </View>
  );
}
