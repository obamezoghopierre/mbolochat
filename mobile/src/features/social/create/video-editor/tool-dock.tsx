import { Captions, Layers, Mic, Music2, Type } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import {
  FeedSurface,
  PressOpacity,
  Spacing,
  VideoEditorMetrics,
} from '@/constants/theme';
import { fr } from '@/i18n/fr';

interface ToolDockProps {
  insetBottom: number;
  /** Outil choisi : sa clé décide de la feuille à ouvrir, son libellé la nomme. */
  onSelect: (tool: { key: ToolKey; label: string }) => void;
}

/**
 * Dock d'outils de l'éditeur, comme la barre basse d'Instagram : une pastille
 * large et sombre par outil, le libellé dessous.
 *
 * Il défile horizontalement : les outils hors capture (découpe, filtre,
 * vitesse) viendront s'y ajouter sans réorganiser la rangée.
 */
const TOOLS = [
  { key: 'audio', icon: Music2, label: fr.social.editsToolAudio },
  { key: 'text', icon: Type, label: fr.social.editsToolText },
  { key: 'voice', icon: Mic, label: fr.social.editsToolVoice },
  { key: 'captions', icon: Captions, label: fr.social.editsToolCaptions },
  { key: 'overlay', icon: Layers, label: fr.social.editsToolOverlay },
] as const;

/** Clés des outils du dock : l'écran s'en sert pour router vers la bonne feuille. */
export type ToolKey = (typeof TOOLS)[number]['key'];

export function ToolDock({ insetBottom, onSelect }: ToolDockProps) {
  return (
    <View style={[styles.dock, { paddingBottom: Math.max(insetBottom, Spacing.two) }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel={fr.social.editsTools}>
        {TOOLS.map((tool) => (
          <Pressable
            key={tool.key}
            onPress={() => onSelect({ key: tool.key, label: tool.label })}
            accessibilityRole="button"
            accessibilityLabel={tool.label}
            style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
            <View style={styles.tile}>
              {tool.key === 'text' ? (
                <ThemedText type="smallBold" style={styles.glyph}>
                  {fr.social.editsToolTextGlyph}
                </ThemedText>
              ) : (
                <Icon
                  icon={tool.icon}
                  size={VideoEditorMetrics.toolIcon}
                  color={FeedSurface.onMedia}
                />
              )}
            </View>
            <ThemedText type="micro" numberOfLines={1} style={styles.label}>
              {tool.label}
            </ThemedText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: FeedSurface.videoEditorTrack,
    backgroundColor: FeedSurface.editorTabBar,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VideoEditorMetrics.toolGap,
    paddingHorizontal: Spacing.three,
  },
  tool: {
    width: VideoEditorMetrics.toolWidth,
    alignItems: 'center',
    gap: Spacing.half,
  },
  tile: {
    width: VideoEditorMetrics.toolWidth,
    height: VideoEditorMetrics.toolHeight,
    borderRadius: VideoEditorMetrics.toolRadius,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FeedSurface.videoEditorTool,
  },
  glyph: {
    fontSize: VideoEditorMetrics.toolGlyphSize,
    color: FeedSurface.onMedia,
  },
  label: {
    color: FeedSurface.videoEditorToolLabel,
    fontSize: VideoEditorMetrics.toolLabelSize,
    textAlign: 'center',
  },
  pressed: { opacity: PressOpacity },
});
