import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { MediaSurface } from '@/constants/theme';

/**
 * Dégradé de lisibilité en bas de la vidéo.
 *
 * Rendu avec `react-native-svg` (déjà embarqué) plutôt qu'en bandes empilées :
 * le dégradé est continu pixel par pixel — les bandes fines produisaient un
 * léger effet rayé sur les vidéos claires — et `expo-linear-gradient` reste
 * écarté car l'APK de développement ne l'embarque pas.
 *
 * L'opacité suit une progression quadratique : quasi nulle en haut, elle
 * n'atteint ~55 % qu'au tout dernier pixel, donc la vidéo reste claire.
 *
 * Il vit dans la page vidéo, SOUS la barre de progression : posé par-dessus, il
 * assombrissait le trait, son curseur et son minuteur.
 */
/** Hauteur du dégradé au-dessus de la ligne de progression. */
const SCRIM_HEIGHT = 220;
const SCRIM_MAX_OPACITY = 0.55;

/** Paliers intermédiaires : 5 arrêts suffisent à suivre la quadratique sans palier visible. */
const SCRIM_STOPS = [0, 0.25, 0.5, 0.75, 1] as const;

export function OverlayScrim({ inset = 0 }: { inset?: number }) {
  // Identifiant unique par instance : plusieurs pages vidéo du pager sont
  // montées en même temps et un `id` partagé mélangerait leurs dégradés.
  const gradientId = `overlay-scrim-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <View pointerEvents="none" style={[styles.container, { height: SCRIM_HEIGHT + inset }]}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            {SCRIM_STOPS.map((offset) => (
              <Stop
                key={offset}
                offset={offset}
                stopColor={MediaSurface.scrimBase}
                stopOpacity={offset * offset * SCRIM_MAX_OPACITY}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});
