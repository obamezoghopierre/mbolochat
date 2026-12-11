# Plan — Éditeur vidéo façon Instagram (front-end d'abord)

- **Statut** : proposition, à valider avant la première ligne de code
- **Portée** : `mobile/` uniquement (Expo / React Native). Aucune route d'API nouvelle.
- **Référence visuelle** : capture de l'éditeur « Edits » d'Instagram (barre haute,
  scène 9:16, transport, rushes + tête de lecture, dock d'outils).

## 1. Objectif

Remplacer l'actuel passage obligé par l'éditeur photo (`/create/edit`) pour une vidéo
par un écran dédié qui reprend l'anatomie de la capture : barre haute, scène de
lecture, transport (lecture / effet / timecode / annuler / rétablir), règle du temps,
bande de rushes avec tête de lecture, pistes empilées (audio, texte, superposition) et
dock d'outils (Audio, Texte, Voix, Sous-titres, Superposition).

Le travail se fait en **deux temps** :

1. **UX/UI d'abord** (ce plan) : l'écran complet fonctionne avec un montage local,
   sans réseau. On juge le rendu sur l'émulateur, on ajuste les mesures et les gestes.
2. **Branchement ensuite** : le montage devient une « recette » déclarative envoyée à
   la publication, puis rendue côté serveur (le worker média a déjà `ffmpeg`).

Rien de ce plan ne modifie le flux photo ni le flux de publication existant : à la
sortie de l'éditeur, on dépose `pendingCreation` et on pousse `/create/preview`
comme aujourd'hui.

## 2. Ce que l'app a déjà (à réutiliser, pas à réécrire)

| Brique | Fichier | Usage prévu |
| --- | --- | --- |
| Sélecteur « Créer » | `mobile/src/app/create/index.tsx` | Router une vidéo seule vers le nouvel écran |
| Éditeur photo (cadrage, rotation, filtres, réglages) | `mobile/src/app/create/edit.tsx` | Reste le chemin des photos |
| Aperçu / publication | `mobile/src/app/create/preview.tsx`, `mobile/src/lib/pending-creation.ts` | Recevoir le montage |
| Lecture vidéo | `expo-video` (`VideoView`, `useVideoPlayer`), `pager/video-page.tsx` | Scène + seek |
| Vignettes de film | `expo-video-thumbnails` (déjà utilisé dans `create/index.tsx`) | Bande de rushes |
| Cadre média + gestes | `features/social/create/crop-frame.tsx`, `media-frame.tsx` | Réutilisables pour la scène |
| Son / musique | `features/sound/sound-trim-sheet.tsx`, route `/sounds`, `pending-sound.ts` | Outil « Audio » |
| Voix + forme d'onde | `features/voice-notes/useVoiceRecorder.ts`, `voiceRecordingLevels.ts`, `toWaveform()` | Outil « Voix » |
| Stickers | `features/stickers/` | Outil « Superposition » |
| Thème | `mobile/src/constants/theme.ts` (`FeedSurface`, `EditorMetrics`, `Spacing`, `Radii`, `ACCENT` = `#3C87F7`) | Nouvelles mesures `VideoEditorMetrics` |
| Textes | `mobile/src/i18n/fr.ts` (`fr.social.*`) | Nouvelles clés `edits*` |

Ce qui **manque entièrement** et que ce plan construit : un modèle de montage,
la timeline (règle, rushes, tête de lecture, gestes), la notion de piste temporisée,
l'historique annuler/rétablir, et les feuilles d'outils.

## 3. Anatomie de l'écran cible

De haut en bas, sur une largeur de référence de 390 pt (iPhone 14) :

1. **Barre haute** (~44 pt + inset haut) : cercle translucide « réduire » (chevron) à
   gauche ; au centre, pastille sombre arrondie avec l'icône du montage (dégradé
   rose/orange, comme la capture) et le **nom du montage** (« Tester Edits » chez IG),
   modifiable au tap ; à droite, bouton rond **bleu accent** avec la flèche « Suivant ».
2. **Scène** (flex, fond noir) : vidéo au ratio 9:16, coins arrondis (~20 pt), largeur
   ≈ 87 % de l'écran. Tap = lecture/pause avec badge central. En bas à gauche de la
   vidéo, petite pastille d'effet (étoile/cœur de la capture).
3. **Barre de transport** (~48 pt) : lecture/pause (cercle 44 pt) ; bouton « effet »
   (cercle avec anneau dégradé) ; **timecode** `0:00 / 0:28` centré, chiffres
   tabulaires ; à droite, **annuler** et **rétablir** (grisés quand la pile est vide).
4. **Timeline** (~34 % de la hauteur) :
   - **en-tête** : point de coupe, durée du clip sélectionné (`5s` à droite) ;
   - **règle** : graduations secondes + libellés, défile horizontalement avec le contenu ;
   - **bande de rushes** : vignettes du clip, poignées de découpe aux deux bords,
     bouton **+** (ajouter un clip) posé à droite ;
   - **pistes** empilées sous les rushes : audio (haut-parleur), texte
     (« Appuyez pour ajouter du texte »), superposition ; hauteur ~40 pt chacune ;
   - **tête de lecture** : trait blanc vertical traversant règle + rushes + pistes,
     poignée carrée blanche en haut, draggable (scrub) et **solidaire de la lecture**.
5. **Dock d'outils** (~92 pt + inset bas) : boutons arrondis horizontaux, icône +
   libellé — **Audio, Texte, Voix (badge NOUVEAU), Sous-titres, Superposition**, puis
   les outils hors capture (Découper, Filtre, Vitesse) qui défileront.

Chaque outil ouvre une **feuille basse** (`components/bottom-sheet`) qui ne masque
jamais complètement la scène : le montage reste visible et jouable pendant le réglage.

## 4. Architecture front-end

### Route

- Nouvelle route `mobile/src/app/create/edits.tsx` (écran mince, il compose les blocs).
- `create/index.tsx` : si la sélection est **une seule vidéo**, `router.push('/create/edits')`
  au lieu de `/create/edit`. Le reste (photos, carrousels mixtes) ne bouge pas.
- Sur « Suivant », l'écran dépose `pendingCreation` (assets + montage) et pousse
  `/create/preview` : le flux actuel continue de fonctionner pendant toute la phase UI.
- Accès de développement pour la vérification visuelle sans passer par la galerie :
  `/create/edits?demo=1` (voir §7).

### Module

```
mobile/src/features/social/create/video-editor/
  editor-screen.tsx        composition : scène, transport, timeline, dock
  editor-top-bar.tsx       réduire / nom du montage / suivant
  preview-stage.tsx        scène 9:16, lecture, pastille d'effet, overlays rendus
  transport-bar.tsx        lecture, timecode, annuler/rétablir
  timeline/
    timeline.tsx           conteneur : largeur totale, zoom, défilement
    timeline-ruler.tsx     graduations et libellés
    clip-strip.tsx         vignettes, poignées de découpe, bouton +
    track-row.tsx          une piste temporisée (audio, texte, superposition)
    playhead.tsx           trait + poignée, position animée
    timeline-gestures.ts   pan / pinch (Reanimated), conversion px ↔ ms
  tool-dock.tsx            les outils et le badge NOUVEAU
  sheets/
    audio-sheet.tsx        bibliothèque /sounds + extrait (SoundTrimSheet)
    text-sheet.tsx         saisie, style, couleur, alignement
    voice-sheet.tsx        enregistrement (useVoiceRecorder) + aperçu
    captions-sheet.tsx     liste des sous-titres éditables
    overlay-sheet.tsx      stickers / images superposées
  montage.ts               types + invariants (pur)
  montage-time.ts          ms ↔ px, graduations, format `m:ss` (pur)
  montage-state.ts         commandes (ajout, découpe, déplacement, suppression) (pur)
  montage-history.ts       piles annuler/rétablir bornées (pur)
```

Tout ce qui est **pur** vit hors React et est testé sous Vitest (`*.test.ts`), comme
`edit-state.ts` / `edit-crop.ts` aujourd'hui. Les tests ne montent aucun composant
(contrainte du dépôt) : la géométrie du temps et les réductions d'état sont testées,
le rendu est validé à l'œil sur l'émulateur.

### Modèle de montage

```ts
interface VideoClip {
  id: string;
  uri: string;
  /** Durée native, lue par expo-video (`sourceLoad`) ou par l'asset. */
  durationMs: number;
  width: number;
  height: number;
}

interface Trim { startMs: number; endMs: number }

interface TextOverlay {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  /** Position relative au cadre vidéo (0–1), taille relative à sa largeur. */
  x: number;
  y: number;
  scale: number;
  rotation: number;
  style: TextOverlayStyle;
}

interface AudioTrack { soundId: string; title: string; startMs: number; durationMs: number; sourceStartMs: number }
interface VoiceTrack { id: string; uri: string; startMs: number; durationMs: number; waveform: number[] }

interface Montage {
  name: string;
  clips: VideoClip[];
  trims: Record<string, Trim>;
  texts: TextOverlay[];
  overlays: Overlay[];
  audio: AudioTrack | null;
  voices: VoiceTrack[];
  captions: CaptionCue[];
}
```

Invariants vérifiés par test : clips ordonnés et non vides, `0 ≤ start < end ≤ durée`,
overlays et pistes bornés à la durée totale, ids stables, **aucune valeur dérivée
stockée** (durée totale, largeur de timeline et position de la tête de lecture sont
calculées).

v1 : **un seul clip**, mais le modèle en accepte N — c'est le montage qui limite, pas
le type. Le backend Reels reste mono-vidéo pour l'instant.

## 5. Étapes

Chaque étape se termine par un écran utilisable et vérifiable ; on ne passe pas à la
suivante tant que `tsc`, `lint` et les tests ne sont pas verts.

### Étape 0 — Coquille visuelle

- Route + `editor-screen`, `editor-top-bar`, `preview-stage`, `transport-bar`,
  `timeline` et `tool-dock` **statiques** (données de démonstration).
- `VideoEditorMetrics` dans `theme.ts`, clés `fr.social.edits*` dans `fr.ts`.
- Écran entièrement noir, insets respectés, aucun débordement sur petit écran.
- **Accepté quand** : la capture et l'écran se superposent zone par zone (barre haute,
  scène, transport, timeline, dock) et le dock défile au doigt.

### Étape 1 — Lecture et transport

- `useVideoPlayer` sur le clip, boucle sur l'extrait découpé, `timeUpdate` à 0,25 s.
- Lecture/pause, badge central, timecode `m:ss / m:ss` (tabulaire), tap sur la scène.
- Annuler/rétablir branchés sur `montage-history` (vides au départ, grisés).
- **Accepté quand** : lire, mettre en pause, revenir au début et voir le timecode suivre
  sans à-coup ; quitter l'écran libère le lecteur.

### Étape 2 — Timeline et tête de lecture

- Vignettes générées par `expo-video-thumbnails` (une toutes les 0,5 s), cache LRU,
  génération à la demande pendant le défilement.
- Règle (graduations + libellés), bande de rushes, tête de lecture synchronisée sur
  `timeUpdate`, scrub au doigt (pause pendant le geste, seek précis au relâchement,
  reprise ensuite).
- Pinch pour changer l'échelle (px/s) avec bornes ; le zoom garde la tête de lecture
  sous le doigt.
- **Accepté quand** : glisser la tête déplace la vidéo exactement, le zoom ne fait pas
  sauter la position, et rien ne saccade à 60 fps.

### Étape 3 — Découpe et clips

- Poignées de découpe aux extrémités du rush, aimantation douce sur les bords.
- Bouton **+** : ajoute un clip (v1 : remplacement demandé, multi-clips en option).
- Piste vidéo réordonnable (appui long), suppression par appui long → confirmation.
- **Accepté quand** : découper un clip met la durée totale et le timecode à jour, et
  la lecture s'arrête à la fin de l'extrait.

### Étape 4 — Texte et superposition

- Feuille texte : saisie, style (taille, couleur, fond, alignement), apparition
  au moment de la tête de lecture.
- Overlay rendu sur la scène, déplaçable / pivotable / redimensionnable (gestes
  Reanimated déjà utilisés par `CropFrame`), bornes du cadre.
- Ligne dédiée dans la timeline, déplaçable en temps, sélectionnable.
- **Accepté quand** : un texte posé à 3 s n'apparaît qu'à partir de 3 s, et un texte
  déplacé ne bouge pas quand on change de clip.

### Étape 5 — Audio et voix

- **Audio** : ouvre la bibliothèque `/sounds`, applique `SoundTrimSheet` pour l'extrait,
  affiche la piste et sa forme d'onde (hypothétique côté client en attendant le rendu).
- **Voix** : `useVoiceRecorder` (max 60 s), aperçu, forme d'onde via `toWaveform`,
  insertion à la tête de lecture.
- Une seule piste musicale (comme la publication actuelle), voix multiples.
- **Accepté quand** : enregistrer puis réécouter une voix la place au bon endroit, et
  couper la musique ne coupe pas la voix.

### Étape 6 — Sous-titres

- Liste de cues (début, fin, texte) éditables, rendues sur la scène et sur une piste.
- **Pas d'ASR** à ce stade (aucun moteur embarqué) : saisie manuelle, import `.srt`
  possible plus tard. Le bouton n'est pas affiché s'il ne fait rien d'utile.

### Étape 7 — Finitions

- Haptique légère (découpe, aimantation), transitions d'ouverture des feuilles,
  états vides et d'erreur (vidéo illisible, permission micro refusée).
- Accessibilité : libellés FR, cibles ≥ 44 pt, `accessibilityState` sur les boutons
  bascules, respect de « Réduire les animations ».
- Perf : pas de rendu React par image de geste, vignettes mises en cache, écran testé
  sur un petit Android (360 × 640).
- **Accepté quand** : parcours complet créer → éditer → publier sans régression, et
  la checklist §7 passe.

### Étape 8 — Branchement (hors périmètre immédiat)

- `Montage` sérialisé dans `PendingCreation` (à côté de `mediaEdits`).
- Rendu serveur : le worker média (`api/src/social-media/`) reçoit la recette et
  compose avec `ffmpeg` (coupes, concat, `drawtext`, mix audio) ; le client n'envoie
  jamais de vidéo rendue.
- Aucune ligne de cette étape n'est écrite maintenant ; l'étape 0–7 ne doit pas la
  rendre plus difficile (d'où le modèle déclaratif dès le départ).

## 6. Décisions techniques

1. **Rendu final côté serveur, pas sur le téléphone.** `ffmpeg-kit` est une
   dépendance native lourde et un risque de build ; le worker média a déjà `ffmpeg`.
   Le client n'envoie qu'une recette, comme `mediaEdits` aujourd'hui.
2. **Aucune dépendance nouvelle** pour la phase UI : `expo-video`,
   `expo-video-thumbnails`, `expo-audio`, `react-native-gesture-handler`,
   `react-native-reanimated` et `expo-haptics` couvrent tout.
3. **Un seul écran, des feuilles.** Pas de routes par outil : l'état du montage reste
   en mémoire et la scène reste visible pendant le réglage (c'est ce qui distingue
   l'éditeur d'un formulaire).
4. **Le temps est la source de vérité.** La timeline ne stocke que des millisecondes ;
   les pixels sont dérivés (`px = ms × échelle`). Aucune position en pixels dans l'état.
5. **Gestes sur le thread UI.** Pan/pinch de la timeline et overlays en worklets
   Reanimated, remontée à React au relâchement — même approche que `CropFrame`, et
   compatible avec les règles du React Compiler du dépôt (pas de ref lue au rendu).

## 7. Vérification visuelle sur ton PC

1. `cd mobile && npx tsc --noEmit && npx expo lint && npm test`
2. `npm run android` (build de développement, pas Expo Go : modules natifs requis).
3. Ouvrir l'écran de deux façons :
   - par le flux réel : **Créer → Vidéo → choisir un clip** ;
   - par le mode démo : deep link `mbolochat://create/edits?demo=1`, qui joue un petit
     MP4 embarqué (`mobile/assets/video/sample-10s.mp4`, 10 s, paysage — la scène
     prend le ratio du rush) et remplit la timeline avec des vignettes réelles —
     indispensable pour juger sans dépendre de la galerie du téléphone.
4. Checklist, comparée à la capture :
   - barre haute : pastille centrée, bouton bleu à droite, chevron à gauche ;
   - scène : ratio, arrondis, marges, tap lecture/pause, pastille d'effet ;
   - transport : timecode centré et tabulaire, annuler/rétablir grisés à vide ;
   - timeline : règle lisible, vignettes jointives, poignées, « + », tête de lecture
     qui traverse toutes les pistes, hauteur totale cohérente ;
   - dock : 5 outils visibles, badge NOUVEAU sur Voix, défilement horizontal ;
   - aucun texte tronqué, aucun élément sous l'encoche ni sous la barre système.

Cette vérification est la tienne : le chat n'a ni shell ni émulateur, il ne peut
garantir que `tsc`, `lint` et les tests purs. Chaque étape est livrée avec ces trois
contrôles verts, et c'est toi qui valides le rendu.

## 8. Risques et parades

| Risque | Parade |
| --- | --- |
| Vignettes coûteuses (CPU, mémoire) sur un long clip | une toutes les 0,5 s, cache LRU, génération pendant le défilement, jamais toutes d'un coup |
| Conflit geste de timeline / défilement | un seul `Gesture.Pan` sur la timeline, `ScrollView` désactivé pendant le scrub |
| `expo-video` recrée son lecteur | `VideoView` remontée par clé (déjà géré dans `video-page.tsx`), à reprendre ici |
| Décalage audio / vidéo après un seek | seek précis (`seekTolerance = 0`), reprise différée de 60 ms (helpers existants) |
| Écran trop dense sur petits Android | timeline à 30–34 % de la hauteur, dock scrollable, scène qui rétrécit d'abord |
| Le montage ne survit pas à la navigation | état dans l'écran, feuilles en `BottomSheet` (pas de route), sortie = `pendingCreation` |

## 9. À trancher avant l'étape 0

1. **Un clip ou plusieurs ?** Défaut proposé : l'UI affiche un seul rush (comme la
   publication Reels actuelle), le bouton « + » prévu et branché à l'étape 3.
2. **Le bouton « effet magique » de la capture** : maquette inerte (défaut) ou masqué
   tant qu'aucun moteur n'existe.
3. **Sous-titres** : saisie manuelle (défaut), l'ASR viendra plus tard.
4. **Superposition** : réutiliser le catalogue de stickers existant (défaut).
5. **Le nom dans la pastille** : nom du montage, modifiable, défaut « Nouveau montage »
   (défaut), plutôt qu'un titre figé.
6. **Éditeur photo** : inchangé ; seule la vidéo passe par le nouvel écran (défaut).

## 10. Ordre de livraison

| Étape | Contenu | Ce que tu vois à l'écran |
| --- | --- | --- |
| 0 | coquille + démo | l'écran de la capture, inerte mais fidèle |
| 1 | lecture + transport | la vidéo joue, le timecode suit, annuler marche |
| 2 | timeline | règle, vignettes, tête de lecture, zoom |
| 3 | découpe | extraits, durée totale, ajout de clip |
| 4 | texte / superposition | overlays déplaçables posés dans le temps |
| 5 | audio / voix | musique et voix sur leurs pistes |
| 6 | sous-titres | cues éditables |
| 7 | finitions | gestes, haptique, états limites |