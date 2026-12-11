# Plan — Éditeur vidéo façon Instagram (front-end d'abord)

- **Statut** : v3 — recalage sur la capture de référence de l'utilisateur
  (déc. 2026) : §7 compare la capture à l'existant, §8 pose les étapes de mise
  en parité. v2 recalée après fusion de `origin/master` (25 commits, jusqu'à
  `0081_media_video_trim_cover` et le texte incrusté) ; depuis, la branche
  `feat/mobile-video-trim` a été fusionnée avec `master` (`3d54a6e`, `36ba213`)
  et son écran `/create/trim` est redevenu le routage du sélecteur — l'étape E1
  (§8) restaure l'entrée directe dans l'éditeur.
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

### Étape 5 — Audio (bibliothèque existante) — **fait**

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
| Découpe | écran `create/trim.tsx` dédié (§1.1) | timeline de l'éditeur vidéo | **décidé (capture utilisateur)** : sélection vidéo → éditeur directement ; l'écran `trim` est retiré après portage de ses comportements (E1, §8) |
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

## 7. Recalage sur la capture de référence (utilisateur, déc. 2026)

La capture montre l'éditeur Instagram sur une vidéo 16:9 : carte verticale
centrée, vidéo en letterbox dedans, transport complet, timeline bord à bord,
dock défilant. Constat après la double fusion (§3) : **le squelette est là**
(barre haute, scène, transport, règle, bande de rushes, pistes, dock, lecture
bornée bouclée, découpe à poignées, zoom au pincement, texte incrusté), mais
l'écran n'est pas atteint par le flux réel et plusieurs détails d'habillage
diffèrent. Le tableau ci-dessous est l'inventaire des écarts, élément par
élément.

| Élément de la capture | État actuel | Écart |
| --- | --- | --- |
| Sélection d'une vidéo → éditeur directement | Sélecteur → `/create/trim` → `/create/edit` ; `/create/edits` seulement en démo (`?demo=1`) | **Majeur** : routage à inverser (E1) |
| Barre haute : chevron bas circulaire, pastille logo + nom du projet, bouton bleu « → » | Chevron haut, clapperboard accent, flèche bleue ; nom fixe (« Nouveau montage ») | `renameMontage` existe (pur, testé) mais n'est jamais câblé ; pastille et chevron à aligner (E2) |
| Scène : carte verticale fixe, vidéo centrée en letterbox | La scène épouse le ratio du rush (borné 9/16–1,91) | Découpler le ratio d'affichage du rush : carte fixe, vidéo `contain` dedans (E2) |
| Ouverture en pause à 0:00 | Lecture automatique (`playing = true`) | Ouvrir en pause, comme la capture |
| Transport : boutons lecture/effet pleins sombres, timecode centré | Lecture/effet sur fond `glass`, timecode centré conforme | Remplissages pleins (E2) ; le reste suit les lignes suivantes |
| Effet : anneau dégradé | Anneau accent uni, effet non branché (feuille « arrive ensuite ») | Dégradé absent de la palette native de l'app ; effet sans contrat (E6) |
| Annuler / rétablir pleins et actifs | Présents mais transparents et désactivés en dur (`canUndo = false`) | Historique réel à implémenter (E3) |
| Règle graduée, point central, durée « 5s » de la fenêtre | Présents (repères + durée de fenêtre à droite) | Conforme |
| Bande de rushes : filmstrip bord à bord, poignée de tête carrée blanche posée sur la bande, « + » blanc en surimpression | Vignettes réelles, ombrage hors fenêtre, liseré et poignées de découpe ; mais poignée de tête en haut de la règle, « + » sombre séparé par le padding timeline | Déplacer la poignée sur la bande ; « + » blanc superposé (E2) |
| Piste son original : haut-parleur dans la rangée du filmstrip | Rangée séparée sous la bande (3 rangées au lieu de 2) | Fusionner l'icône dans la bande (E2) |
| Rangées musique/texte tactiles (« Appuyez pour ajouter… ») | Rangées décoratives (`View` non tactiles), libellés fixes | Rendre tactiles, refléter l'état choisi (E4) |
| Tête de lecture : trait continu de la règle au dock | Trait borné à la timeline | Prolongation en surimpression (E2, parité stricte) |
| Dock : pastilles larges, glyphe « Aa », badge NEW sur Voix, défilement horizontal | Pastilles carrées (`toolSize`), icône `Type`, badge et défilement conformes | Proportions des pastilles, glyphe « Aa » en texte stylisé (E2) |

Fonctionnel déjà en place, à ne pas refaire : lecteur borné à la fenêtre et
bouclé (`editor-screen.tsx`), scrub synchrone, poignées (aimantation 100 ms,
minimum 500 ms, plafond 3 min, haptique), zoom pincement ×8 avec suivi,
vignettes réelles (`expo-video-thumbnails`), texte incrusté (feuille +
superposition, module pur `montage.ts` testé), « Suivant » → `/create/preview`
avec `trimStartMs`/`trimEndMs` et champs `text*` dans `mediaEdits`.

## 8. Étapes de mise en parité avec la capture

Chaque étape : `tsc`, `expo lint`, `npm test` verts, puis vérification visuelle
sur Waydroid/appareil (démo `mbolochat://create/edits?demo=1` et flux réel
Galerie → vidéo). Aucune valeur littérale dans les composants : tout nouveau
mesurage passe par `VideoEditorMetrics`/`FeedSurface` dans `theme.ts`.
**Ordre décidé (utilisateur)** : parité visuelle avec la capture d'abord (E2),
puis développement incrémental (E1, E3, E4…) ; la caméra est hors périmètre
jusqu'à son chantier.

### E1 — Entrée directe : sélection vidéo → éditeur

- `app/create/index.tsx` (les deux sites) : une vidéo seule →
  `/create/edits` ; le reste inchangé vers `/create/edit`. Restaure le routage
  de `master` écarté lors de la résolution du merge.
- **Fait** : routage basculé aux deux sites du sélecteur, fenêtre initiale
  plafonnée portée dans `montage.ts` (`initialTrim`, utilisée par
  `createMontage` et par l'extension de `setClipDuration`, testée), écran
  `trim` et module `video-trim*` retirés avec le champ `videoTrim` de
  `pending-creation.ts`, sa consommation dans `edit.tsx`, ses clés i18n
  `trim*` et ses jetons `videoTrim*`. La restauration d'une fenêtre déjà
  choisie n'a pas été portée : sans écran `trim`, plus aucun écrivain de
  `videoTrim` — la fenêtre vit désormais dans le montage et part dans
  `mediaEdits` au « Suivant ».
- Caméra : **différé (décision utilisateur, déc. 2026)** — la vidéo filmée
  sera traitée quand on attaquera la caméra. D'ici là, la caméra garde son
  arrivée directe dans `/create/edit` ; seul le sélecteur bascule (ci-dessus).
- **Acceptation** : Galerie → 1 vidéo → l'éditeur s'ouvre sur le rush, fenêtre
  ≤ 3 min ; photo et carrousel inchangés ; retour arrière = sélecteur.

### E2 — Habillage fidèle à la capture (aucun comportement nouveau)

- Scène en carte fixe : nouveau jeton `stageAspect` dans `VideoEditorMetrics`,
  vidéo `contain` centrée dedans, quel que soit le ratio du rush.
- Ouverture en pause (`playing` initial à `false`).
- Barre haute : chevron bas ; pastille rendue éditable (tap → saisie du nom,
  câblage de `renameMontage`).
- Timeline : poignée de tête posée sur la bande de rushes ; « + » blanc
  superposé à droite de la bande (`videoEditorAdd` devient plein) ; icône de
  la piste son dans la bande, suppression de la rangée « Son original »
  séparée ; trait de tête prolongé sur le dock en surimpression si la parité
  stricte est recherchée.
- Dock : pastilles larges (jetons `toolWidth`/`toolHeight`), glyphe « Aa » en
  texte stylisé plutôt qu'icône.
- Transport : remplissages pleins sombres pour annuler/rétablir (toujours
  grisés jusqu'à E3).
- Corriger les erreurs `react-hooks/refs` de `timeline.tsx` (callbacks de gestes
  construits pendant le rendu, même patron que `seekExactly`, déjà commenté
  dans `editor-screen.tsx`).
- **Acceptation** : capture comparative Waydroid (démo) contre la référence —
  mêmes proportions, mêmes places.
- **Statut** : premier incrément livré (carte fixe, pause à l'ouverture,
  chevron bas, poignée sur la bande, « + » blanc superposé, son dans la bande,
  pastilles larges + « Aa », transport plein, lint `refs` corrigé). Reste :
  trait de tête prolongé jusqu'au dock, nom éditable, anneau dégradé de
  l'effet (E6).

### E3 — Historique annuler / rétablir

- Pile d'états `Montage` pure et testée dans `montage.ts` (profondeur bornée),
  alimentée par toutes les mutations (découpe, texte, habillages, renommage)
  depuis un point unique dans `editor-screen.tsx` ; `canUndo`/`canRedo`
  réels dans `transport-bar.tsx`.
- **Acceptation** : découper → annuler → rétablir restaure la fenêtre ;
  boutons grisés aux bornes de l'historique.
- **Statut** : fait (pile bornée à 50 dans `montage.ts`, frappe fusionnée en
  une étape via `replacePresent`, durée réelle synchronisée hors historique ;
  le renommage n'existe pas encore dans l'écran — il entrera dans
  l'historique quand la pastille sera éditable, reste d'E2).

### E4 — Rangées tactiles + Audio (étape 5 du §4)

- Les rangées musique et texte deviennent des `Pressable` : musique → feuille
  Audio de l'étape 5 (`/sounds` en choix, `pending-sound`, aperçu coupant le
  son original) ; texte → feuille existante. La rangée reflète l'état (texte
  posé, titre du son choisi) au lieu du libellé d'appel permanent.
- **Acceptation** : taper une rangée fait exactement ce que fait l'outil du
  dock sur le même sujet.
- **Statut** : fait (rangées `Pressable` reflétant l'état — titre de la piste,
  texte posé, retrait par ✕ ; l'outil Audio du dock ouvre la même
  bibliothèque ; la piste choisie part dans `pending-sound` au « Suivant » et
  `preview` garde la découpe de l'extrait. Pré-écoute en boucle pendant la
  lecture, rush muté dès qu'une piste est posée, comme dans `preview`).

### E5 — Couverture et geste du texte (reste des étapes 3–4 du §4)

- `cover-sheet.tsx` : film de vignettes de la fenêtre, capture à l'image
  choisie, `coverAssetId` différé (§4 étape 3).
- Déplacement et rotation au doigt du texte sur la scène (le modèle porte
  déjà `x`/`y`/`rotation` ; seul le geste manque).
- **Acceptation** : inchangées (§4 étapes 3–4).
- **Statut** : geste du texte fait (§9, T3) ; couverture (`cover-sheet`)
  reste à faire.

### E6 — Outils sans contrat serveur : Effet, Voix, Sous-titres, Superposition, « + »

- La capture les montre ; aucun contrat n'existe (§2 décisions 4–5). Arbitrage
  à prendre avant tout code : **parité visuelle avec feuille d'annonce**
  (comportement actuel) ou **masquage** (décision v2 « pas de bouton mort »).
  Recommandation : garder la parité visuelle demandée, annonces explicites,
  et ne câbler qu'avec un contrat — multi-extraits d'abord (modèle `clips[]`
  prêt ; sélecteur multi-vidéos et hypothèse mono-extrait de l'écran à lever).
- **Acceptation** : aucun bouton ne promet ce que le serveur ne stocke pas.

### E7 — Lecture bornée partout (étape 7 du §4, B9/P0) — bloquante pour E1

- Inchangée : les lecteurs du fil et de `preview` doivent jouer la fenêtre
  publiée. Sans elle, la découpe validée dans l'éditeur est invisible après
  publication, et E1 ne se vérifie pas de bout en bout.
- **Acceptation** : §4 étape 7.

## 9. Texte — parité avec la capture Instagram (captures en attente)

La capture envoyée par l'utilisateur montre le mode d'édition de texte
d'Instagram Edits : vidéo plein écran assombrie, texte en pastille blanche
(« Ghkj ») sur la scène, bouton « Terminé » en haut à droite, feuille sombre
en bas avec une rangée d'outils — clavier, « Aa », roue arc-en-ciel, « A »
penché, « A » en pointillés, « A » encadré, alignement — juste au-dessus du
clavier système. Aucun champ de saisie visible : on tape, le texte vit sur la
scène.

Recherche (Help Center officiel, « Add text to Edits ») : on tape son texte,
puis outils police/style, couleur, animation, effet, alignement, surlignage ;
**taille = glissement vertical sur le côté gauche** pendant l'édition ;
**déplacer = appui prolongé sur le texte puis glisser** ; **terminer =
« Done » en haut à droite**. La rotation et le pincement à deux doigts sont
le comportement historique du texte Instagram.

Existant réutilisable (ne pas refaire) : modèle complet
(`scale`/`font`/`color`/`style`/`align`/`x`/`y`/`rotation` ; styles
`background`, `background-soft`, `outline`, `shadow` — la pastille blanche de
la capture est `background` avec une couleur blanche), pastille par ligne
déjà rendue « comme Instagram » dans `media-text-overlay.tsx`, panneaux
polices/couleurs de l'éditeur de publication, feuille déjà clavier-aware
(`BottomSheet`), et gestes du texte déjà implémentés pour l'éditeur de
publication (`gestureHandlers` + chrome de sélection dans `edit.tsx`) —
l'éditeur vidéo ne les branche pas encore (texte inerte dans `PreviewStage`),
ce qui est le reste connu de l'étape 4 du §4.

Écarts avec la capture :

1. Pas de mode plein écran : la feuille actuelle se pose sur l'éditeur
   (scène non assombrie, pas de « Terminé », barre haute/transport/timeline
   toujours visibles).
2. Saisie dans un champ visible de la feuille, contre la frappe directe sur
   la scène de la capture.
3. Rangée d'outils : 5 actions actuelles (3 sections + 2 cycles) contre
   7 icônes ; notre cycle « A » unique couvre les 4 styles, Instagram sépare
   les icônes (le sens exact des icônes penchée/pointillés reste à confirmer
   par captures — animation ? effet ?).
4. Gestes sur la scène non branchés : déplacement, pincement (taille),
   deux doigts (rotation).
5. Taille par curseur horizontal dans la feuille, contre le glissement
   vertical à gauche.

Captures demandées à l'utilisateur (mode édition de texte, une par panneau) :

1. Appui sur « Aa » — le panneau des polices.
2. Appui sur la roue arc-en-ciel — le panneau des couleurs.
3. Appui sur le « A » penché (4e icône) — ce qu'elle ouvre ou change.
4. Appui sur le « A » en pointillés (5e icône) — idem.
5. Appui sur le « A » encadré (6e icône) — le surlignage : cycle ou panneau ?
6. Appui sur l'icône d'alignement (à droite) — gauche/centre/droite.
7. Clavier fermé (icône clavier touchée) — la feuille en grand.
8. Texte sélectionné après « Terminé » (toucher le texte) — cadre de
   sélection et curseur de taille à gauche, s'ils existent.
9. Juste après l'appui sur « Texte » dans le dock, avant de taper — l'état
   initial.

Plan d'implémentation (après réception des captures) :

- **T1 — Mode plein écran** : scène assombrie et « Terminé » quand la feuille
  texte est ouverte ; barre haute/transport/timeline masqués ; retour à
  l'éditeur au « Terminé » (la feuille se referme sans valider autre chose
  que le texte déjà écrit à chaque frappe).
- **T2 — Rangée à 7 icônes et saisie directe** : clavier (montrer/masquer par
  le focus d'un champ invisible focalisé, le texte rendu sur la scène),
  polices et couleurs (panneaux existants réhabillés selon les captures
  1–2), styles séparés et alignement selon les captures 3–6.
- **T3 — Gestes sur la scène** : brancher déplacement/pincement/rotation de
  l'éditeur de publication dans `PreviewStage` (bornes par la taille mesurée
  du bloc, `x`/`y` persistés au relâchement) ; taille par glissement vertical
  à gauche selon la capture 8.
- **T4 — Vérification** : démo et flux réel sur Waydroid, captures
  comparatives avec les références ; `tsc`, lint, tests inchangés.
- **Statut** : T1–T3 faits (déc. 2026) — mode plein écran assombri +
  « Terminé », feuille de texte **intégrée** (une fenêtre modale avalerait les
  gestes sur la scène : vérifié sur appareil), rangée 7 icônes avec saisie
  directe par champ invisible focalisé, panneaux polices/couleurs existants,
  surlignage en bascule, alignement en cycle, gestes scène branchés
  (déplacement au doigt natif, pincement/rotation en aperçu puis commit
  unique au relâchement, bornes par bloc mesuré), curseur de taille vertical
  à gauche, tap sur le texte pour rouvrir l'édition. Animation et effets :
  **faits** (amendement ci-dessous) — migration `0082`
  (`text_animation`/`text_effect` + CHECK), DTO et normalisation, catalogues
  purs, rendu partagé (effets en copies empilées, animations Reanimated +
  révélations JS typewriter/par mots), tuiles qui jouent leur preset en
  boucle, sélection qui rejoue sur la scène et persiste dans le fil. Vérifié
  sur Waydroid : tuiles animées en boucle, rejeu Pop, effets appliqués (Hard
  Shadow, Shimmer, Neon), frappe directe, surlignage, drag, slider,
  tap-texte, retour par « Terminé » ; pincement/rotation non rejoués au
  doigt (deux doigts non simulables en adb) — mêmes règles pures que
  l'éditeur photo, déjà éprouvées.

L'étape 5 du §8 (couverture) est indépendante et inchangée.

### Amendement (déc. 2026) — animations et effets réels, avant la suite

Décision utilisateur : on ne passe pas aux étapes suivantes tant que le texte
n'est pas terminé, animations et effets compris, **avec des aperçus qui se
jouent** dans les panneaux (pas des étiquettes statiques). Les captures
envoyées confirment : « A » penché = **Animation** (grille Aucun, Typewriter,
Pop, Jump, Step by Step, Step Fade, Fade, Zoom, suite défilante inconnue) ;
« A » en pointillés = **Effets** (Aucun, Hard Shadow, Block Offset, Neon,
Halo, Shimmer, Digital, Dreamy, suite inconnue) ; chaque tuile montre
l'animation/effet en direct, en boucle, pour choisir en voyant.

Le contrat actuel ne le permet pas : `publication_media.text_style` est
borné par CHECK à `background/background-soft/outline/shadow`, et aucun
champ animation/effet n'existe (DTO `media-edit.dto.ts`, types mobiles
`PublicationMediaEdit`). Il faut donc, dans l'ordre :

1. **Captures d'inventaire** (utilisateur) : listes Animation et Effets
   défilées jusqu'au bout — l'énumération serveur doit être complète en une
   migration. Plus le panneau d'alignement (cycle supposé jusque-là).
2. **Backend** (`database-architect`/`backend-architect`) : migration 0082 —
   colonnes `text_animation`/`text_effect` nullables avec CHECK sur les ids
   du catalogue, `normalizeMediaTextAnimation`/`Effect` dans le DTO (même
   patron que le style : `null` sans texte), passage par les compositions
   normalisées (création, mise à jour, diapositives), tests DTO/e2e.
3. **Mobile — modèle et rendu** (`ui-ux-designer`) : champs dans
   `MontageText` + `toMediaTextEdit` ; catalogues purs
   `edit-text-animation.ts`/`edit-text-effect.ts` (ids, recettes d'effets en
   couches, durées d'animation) testés ; `MediaTextOverlay` gagne
   `textAnimation`/`textEffect` — effets en copies empilées (ombre dure
   décalée, halo/neon en halos multi-couches, shimmer animé), animations
   d'entrée Reanimated (fade, zoom, pop élastique, jump, typewriter en
   révélation de caractères, step-by-step/step-fade par mots), rejouées
   quand le preset change dans l'éditeur, jouées au montage dans le fil.
4. **Mobile — panneaux** : les tuiles Animation jouent leur animation en
   boucle sur leur libellé (aperçu vivant) ; les tuiles Effets rendent leur
   recette sur le libellé ; toucher un preset l'applique au texte de la scène
   et le rejoue. « Aucun » efface le champ.
5. **Vérification** : specs API + tests mobiles, démo Waydroid (tuiles
   animées, rejeu sur scène), flux complet publication → fil avec animation
   et effet persistés.

Les presets sans rendu fidèle possible en React Native (dégradés animés
complexes type Shimmer/Digital) seront approchés par couches semi-
transparentes animées et signalés comme approximations dans le statut.

**Statut de l'amendement** : fait — backend (migration `0082` appliquée et
prouvée sur la base de dev, DTO testé), rendu et panneaux vérifiés sur
appareil (tuiles animées en boucle, rejeu sur scène à la sélection, effets
appliqués). Refonte fluidité ensuite (`media-text-animation.tsx` réécrit) :
entrées Reanimated accordées (squash & stretch de Jump/Hop, overshoot de
Zoom, ressort Pop, courbes exp, letter-spacing animé de Headline),
typewriter piloté par rAF horodaté, mots Step animés en natif un par un,
boucle des tuiles par horloge maîtresse synchronisée, pulsation
sinusoïdale des copies d'effets, sautillement par pas francs (Stop
Motion/Digital) et étincelles désynchronisées. Approximations assumées :
halos/nénons par copies translucides (pas de flou réel sur `Text`),
Shimmer/Digital par pulsation et sautillement, Pixel sans police
pixelisée. Le preset « Slide Left » est
inféré de la capture (tuile en plein vol entre Loud et Fall), en attente de
confirmation visuelle.