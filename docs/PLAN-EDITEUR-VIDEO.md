# Plan — Éditeur vidéo façon Instagram (front-end d'abord)

- **Statut** : v2, recalé après fusion de `origin/master` (25 commits, jusqu'à
  `0081_media_video_trim_cover` et le texte incrusté)
- **Portée** : `mobile/` pour l'UI, plus le contrat `mediaEdits` déjà en place
  côté API. Aucune route serveur nouvelle.
- **Documents liés** : [`FEUILLE-DE-ROUTE-V1.md`](FEUILLE-DE-ROUTE-V1.md) (§1.1,
  §1.2, §1.5, §1.6 et §3.2), [`TRAVAIL-RESTANT.md`](TRAVAIL-RESTANT.md).
- **Référence visuelle** : capture de l'éditeur « Edits » d'Instagram.

## 1. Ce qui a changé depuis la v1 de ce plan

Le dépôt a pris 25 commits pendant que l'étape 0 était écrite. Trois apports
changent le plan, et **interdisent de refaire ce qui existe** :

| Apport | Où | Conséquence pour l'éditeur vidéo |
| --- | --- | --- |
| **Texte incrusté complet** (texte, taille, police, couleur, style, alignement, position, rotation) | `features/social/create/edit-text*.ts`, `text-font-grid.tsx`, `text-color-panel.tsx`, `text-size-bar.tsx`, `text-selection-chrome.tsx`, `features/media/media-text-overlay.tsx`, migrations `0072`–`0080` | L'outil « Texte » de l'éditeur vidéo **réutilise ce modèle et ce rendu**. Pas de second système de texte. |
| **Découpe + couverture vidéo côté serveur** | `PublicationMediaEdit` (DTO), `media-edit.dto.ts` (`normalizeMediaTrim`), migration `0081`, e2e `publication-trim-cover` | La timeline écrit `trimStartMs`/`trimEndMs` ; la lecture est bornée à la fenêtre partout (§1.2 de la feuille de route). |
| **Éditeur de publication enrichi** | `app/create/edit.tsx`, brouillon d'éditeur (`pending-creation.ts`), `pending-creation.test.ts` | Le remontage de l'éditeur ne perd plus les retouches : l'éditeur vidéo doit suivre le même réflexe (brouillon en mémoire). |

Manques confirmés côté mobile : `PublicationMediaEdit` dans `lib/api.ts` n'expose
pas encore `trimStartMs`/`trimEndMs`/`coverAssetId` (ajouté par ce lot), aucun
lecteur ne respecte la fenêtre de découpe (§1.2, bloquant B9), et il n'existe
**aucun** écran `/create/trim` (le lot mobile annoncé en §0.1 de la feuille de
route n'est pas dans le dépôt).

## 2. Décisions prises pour cette v2

1. **L'éditeur vidéo remplace `/create/trim`** pour une vidéo seule : la
   timeline porte la découpe. On évite deux écrans qui découpent la même chose.
   Les photos et les carrousels gardent `/create/edit`.
2. **Un texte par média, pas de pistes multiples temporisées.** Le serveur ne
   stocke qu'un texte par média (`media_text*`). La capture d'Instagram montre
   plusieurs calques temporisés : c'est un écart assumé, à lever seulement si un
   contrat serveur multi-textes est décidé (sinon on promet l'impossible).
3. **Une piste musicale par publication**, comme aujourd'hui (`soundId` +
   `soundStartMs`). L'outil « Audio » ouvre la bibliothèque existante
   (`app/sounds`), il ne crée pas de piste dans le montage.
4. **Voix et sous-titres hors périmètre v1** : aucun contrat serveur (pas de
   piste audio secondaire, pas de cue de sous-titres). Les boutons ne sont pas
   affichés tant que ça n'existe pas — règle « pas de bouton mort » (§1.6).
5. **Superposition (stickers) hors périmètre** : phase 3.2 de la feuille de
   route, même modèle déclaratif que le texte.
6. **La lecture bornée à la fenêtre est dans ce lot** : elle manque partout
   (§1.2) et l'éditeur en est le premier lecteur.

## 3. État livré par l'étape 0 (déjà sur `master`)

- `app/create/edits.tsx` + `features/social/create/video-editor/` : barre
  haute, scène, transport, timeline (règle, rushes avec vignettes réelles,
  poignées, `+`, pistes), dock d'outils, mode démo `?demo=1`.
- `montage.ts` / `montage-time.ts` purs et testés, `VideoEditorMetrics` et
  couleurs dans `theme.ts`, clés `fr.social.edits*`.
- Une vidéo seule part vers `/create/edits` depuis le sélecteur.
- **Ce lot-ci ajoute** : `trimStartMs`/`trimEndMs`/`coverAssetId` dans
  `PublicationMediaEdit`, lecture bornée à la fenêtre dans l'éditeur, envoi de
  la fenêtre dans `mediaEdits` au « Suivant ».

## 4. Étapes révisées

Chaque étape se termine par `tsc`, `expo lint`, `npm test` verts et un écran
utilisable. On ne passe à la suivante qu'après vérification sur émulateur.

### Étape 1 — Timeline : zoom et suivi — **fait**

- Pincement pour zoomer (×1 à ×8, sans reconstruire les vignettes), la vue suit
  la poignée en cours de découpe, sinon la tête de lecture ; elle est figée
  pendant un glissement de la tête pour que le geste ne « coure » pas après la
  vue. Pas de geste de défilement séparé : c'est ce qui évite le conflit entre
  glisser et faire défiler.
- **Fichiers** : `video-editor/timeline.tsx`, `timelineMaxZoom` dans `theme.ts`.
- **Acceptation** : un rush de 3 min reste manipulable, une seconde de rush
  occupe assez de place pour poser une coupe précise, et le pincement ne
  déplace jamais la tête de lecture.

### Étape 2 — Découpe réglable (remplace `/create/trim`) — **fait**

- Poignées de découpe déplaçables sur la bande de rushes, aimantation à 100 ms,
  durée de fenêtre affichée (le « 5s » de la capture), hors-fenêtre assombri ;
  bornes `MIN_TRIM_MS` (500 ms) et `MAX_TRIM_WINDOW_MS` (3 min, le plafond de
  publication).
- Écrit `montage.trims`, envoyé au serveur par `toMediaTrimEdit` ; la lecture
  reprend au début du nouvel extrait et le timecode affiche la durée de la
  fenêtre, plus celle du fichier.
- **Fichiers** : `timeline.tsx` (un seul geste : poignée ou tête de lecture),
  `montage.ts` (`trimFromHandle`, pur et testé), `editor-screen.tsx`.
- **Reste** : l'aperçu de publication (`preview.tsx`) joue encore le fichier
  entier — couvert par l'étape 7 (§1.2 de la feuille de route).

### Étape 3 — Couverture (à la création, puis après publication)

- Pastille « Modifier la couverture » sur la scène : bande de vignettes de la
  fenêtre + curseur ; envoi différé comme décrit en §1.3 de la feuille de route
  (`coverAssetId`, repli sans couverture si l'upload échoue).
- **Fichiers** : `video-editor/cover-sheet.tsx` (nouveau),
  `create/preview.tsx` (envoi), `edit-state.ts` (`coverLocalUri`,
  `coverTimeMs` locaux).

### Étape 4 — Texte incrusté (réutilisation, pas réécriture) — **en cours**

- **Fait** : la scène rend le texte avec `MediaTextOverlay` (même composant que le
  fil et l'aperçu de publication) ; l'outil « Texte » ouvre une feuille de saisie
  (multiligne, `MAX_OVERLAY_TEXT`) qui réutilise les panneaux de l'éditeur de
  publication — grille de polices (`text-font-grid`), couleurs et curseurs HSL
  (`text-color-panel`), cycle de style « A », cycle d'alignement, et curseur de
  taille en fraction de la largeur du média. Un bouton retire le texte, et le
  « Suivant » écrit les champs `text*` de `mediaEdits` (`toMediaTextEdit`). Un
  texte vide ne part pas ; les habillages réglés avant d'écrire sont conservés ;
  police, couleur, alignement et taille par défaut ne sont pas stockés.
- **Reste** : le déplacement et la rotation du texte au doigt sur la scène
  (position `x`/`y` déjà portée par le modèle et le rendu, geste à brancher).
- **Fichiers** : `video-editor/text-sheet.tsx` (feuille de l'outil),
  `video-editor/preview-stage.tsx`, `video-editor/editor-screen.tsx`,
  `video-editor/montage.ts` (`setMontageText`, `dressMontageText`,
  `toMediaTextEdit`, testés).
- **Acceptation** : un texte posé dans l'éditeur vidéo apparaît à l'identique
  dans l'aperçu puis dans le fil.

### Étape 5 — Audio (bibliothèque existante)

- « Audio » ouvre `/sounds` en mode choix, dépose la piste via `pending-sound`
  (déjà utilisé par `preview.tsx`), et l'aperçu coupe le son de la vidéo comme
  aujourd'hui.
- **Acceptation** : la piste choisie est la même que celle publiée ; aucun
  second lecteur audio.

### Étape 6 — Finitions

- Haptique sur découpe/aimantation, états vides et d'erreur (rush illisible),
  accessibilité (libellés FR, cibles ≥ 44 pt), petits écrans.
- Bandeau « hors ligne » et reprise : la création en attente reste en mémoire de
  module, comme le brouillon d'éditeur (§1.3 de la feuille de route).

### Étape 7 — Lecture bornée partout (B9, P0)

- Hors éditeur : `post-media-carousel.tsx`, `pager/video-page.tsx`,
  `pager/image-page.tsx`, `create/preview.tsx` doivent lire la fenêtre
  (module pur `features/media/playback-window.ts`, testé) et le signal de vue
  doit compter la fenêtre, pas le fichier.

## 5. Écarts avec la feuille de route, à trancher

| Point | Feuille de route | Ce lot | Décision |
| --- | --- | --- | --- |
| Découpe | écran `create/trim.tsx` dédié (§1.1) | timeline de l'éditeur vidéo | **à confirmer** : un seul écran, ou reprise du découpage en écran séparé ? |
| Superposition | bouton visible, désactivé (§1.6) | absent du dock | masqué jusqu'à la phase 3.2 |
| Sous-titres | non prévu | absent | hors v1 |
| Multi-textes temporisés | non prévu (un texte par média) | un texte par clip | assumé, à documenter |

## 6. Vérifications

1. `cd mobile && npx tsc --noEmit && npx expo lint && npm test`
2. `npm run android`, puis **Créer → Vidéo → un clip** ; et le mode démo
   `npx uri-scheme open "mbolochat://create/edits?demo=1" --android`.
3. Sur appareil : lire, mettre en pause, glisser la tête, découper, publier,
   puis vérifier que le fil joue la fenêtre (étape 7).

Le chat n'a ni shell ni émulateur : `tsc`, `lint` et les tests restent à lancer
sur le poste, et la vérification visuelle est la tienne.