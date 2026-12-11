# Travail restant — MboloChat

> Backlog daté : les éléments sont traités par ordre de priorité produit.

État au 1er novembre 2026, après la bibliothèque musicale et les lots 0–1 de
l'éditeur de publication (socle back-end et éditeur unique photo/vidéo).

## 1. Vérification matérielle des appels vocaux (bloquant avant la suite)

L'audit vocal a été corrigé et couvert par des tests unitaires, mais le scénario
manuel n'a pas pu être rejoué : la session Waydroid s'est retrouvée déconnectée
après les redémarrages de l'API.

À rejouer sur **Galaxy (3 boutons et gestes)** et **Waydroid**, avec deux comptes :

- [ ] appel un à un : décroché, qualité, haut-parleur, raccrocher ;
- [ ] appel de groupe à 3 : grille, anneau de parole, quitter sans couper ;
- [ ] coupure du Wi-Fi en plein appel : « Reconnexion… » puis retour ;
- [ ] passage Wi-Fi → 4G : redémarrage ICE sans couper ;
- [ ] branchement / débranchement d'un casque filaire ;
- [ ] appel GSM entrant pendant un appel (comportement attendu ci-dessous) ;
- [ ] mode audio seul et plafond audio 8.

## 2. Corrections vocales restantes

| Réf. | Sujet | Pourquoi c'est en attente |
|---|---|---|
| C1 | Interruption GSM / perte de focus audio : pause affichée « Audio interrompu » | Nécessite un callback natif de focus audio (`AudioManager`) — lot natif |
| C8 | Détection de changement de réseau → redémarrage ICE immédiat | `@react-native-community/netinfo` est un module natif — lot natif |
| C9 | Écoute des pistes distantes `mute`/`ended` (micro distant perdu) | JS seul, petit chantier, non commencé |
| C10 | Suivi des changements de route casque / Bluetooth | L'événement `WiredHeadset` d'InCallManager n'est pas encore branché |

Le verrou d'écran (`expo-keep-awake`) est en place ; le capteur de proximité
éteint l'écran à l'oreille comme prévu.

## 3. Tranche 6 — persistance des appels

- [ ] migration `0024_call_sessions.sql` : `call_sessions` + `call_participants`
      (mode, média, état, démarré par, début/fin, durée ; arrivée/départ par
      participant) ;
- [ ] `calls.repository.ts` en écriture **fire-and-forget**, partagé par
      `CallsService` et `GroupCallsService` ;
- [ ] tests e2e : un appel de groupe laisse la session et ses participants en base ;
- [ ] vérification du message système final (`Appel terminé · durée`) après
      redémarrage du serveur en cours d'appel.

## 4. Tranche 7 — lot natif (un seul rebuild EAS, à lancer par Bruneel)

- [ ] service de premier plan Android (`MICROPHONE` / `PHONE_CALL`) avec
      notification permanente « Appel en cours » et bouton raccrocher ;
- [ ] appel entrant groupe : notification plein écran pour les groupes (le push
      actuel ne concerne que le 1:1) ;
- [ ] `@react-native-community/netinfo` (C8) ;
- [ ] `expo-screen-orientation` : paysage géré sans couper l'appel ;
- [ ] callback de focus audio natif (C1).

Après rebuild : réinstaller l'APK sur les deux appareils et rejouer la section 1.

## 5. Vidéo de groupe — points différés

- [ ] coupure automatique des vidéos hors écran (sans objet tant que le plafond
      est à 4 participants ; à brancher avec le SFU) ;
- [ ] préparation SFU : le moteur ne connaît que `send(event, { to })`, la porte
      est ouverte mais rien n'est implémenté.

## 6. Qualité de code et finition

- [ ] **dette lint préexistante** : 32 erreurs hors périmètre appel
      (`chats.tsx` 3, `ChatComposer` 10, `swipeable-row` 4, scripts 17) ;
- [ ] i18n : fichier de chaînes français et extraction des textes ;
- [ ] nettoyage des couleurs/tailles codées en dur restantes hors écrans d'appel ;
- [ ] accessibilité des écrans de groupe (libellés, ordre de focus) ;
- [ ] scénario de bout en bout : créer un groupe de 3, envoyer un message,
      ajouter un membre, quitter.

## 7. Sessions et incidents observés

- [ ] **Déconnexion involontaire** : Waydroid s'est retrouvé sur l'écran de
      connexion après des redémarrages d'API. À vérifier : l'app ne doit pas
      effacer les jetons sur une simple erreur réseau (`auth-context`).
- [ ] Purge optionnelle des comptes de test (`*@smoke.dev`, `*@e2e.dev`) et des
      groupes de test restants.

## 8. Publication façon Instagram — reste à vérifier

Le flux « Créer » est en place côté code : sélecteur de photothèque
(`app/create/index.tsx`), caméra et enregistrement (`app/create/camera.tsx`),
compositeur texte (`app/create/text.tsx`), aperçu + filtres + audience
(`app/create/preview.tsx`), catalogue de filtres partagé
(`features/media/media-filter.tsx`, parité verrouillée par
`mobile/tests/mediaFilters.test.mjs`) et colonne `publications.media_filter`
(migration `0049`).

- [ ] **rebuild APK obligatoire** : le plugin `expo-media-library` ajouté à
      `app.json` change les permissions Android ; sans build, la grille
      « Récentes » reste vide et le repli photothèque s'ouvre ;
- [ ] vérifier sur appareil : sélection photo multiple (carrousel), vidéo
      seule, caméra + flash + bascule, filtres (rendu identique aperçu → fil),
      publication puis apparition dans le fil ;
- [ ] Android < 10 : `mixBlendMode` est inopérant, les filtres retombent sur
      les voiles de `fallback` — confirmer que « Chrome » et « Noir » restent
      lisibles ;
- [ ] vignettes : grille de republications, carte de partage en discussion et
      citation affichent le filtre ; vérifier le rendu des coins arrondis.

### Compositeur texte (refonte façon Instagram)

- [x] carte 4:5 plein écran, une page à la fois, glissement horizontal, points
      de pagination, « + » flottant, suppression par page ;
- [x] police auto-ajustée à la longueur du texte (`features/social/create/text-card.ts`,
      couvert par `text-card.test.ts`) ;
- [x] brouillon persistant (AsyncStorage optionnel, `lib/text-draft.ts`) ;
- [x] compteur et rappel de la troncature à 320 caractères du fil ;
- [x] polices et alignement persistés (`text_font`, `text_align`, migration
      `0050` + rendu dans `text-page.tsx` et `text-post-reader.tsx`) ;
- [x] palette élargie (20 fonds au total) et couleur de texte persistée
      (`text_color`, migration `0051`, 9 teintes + « auto »), parité verrouillée
      par `tests/textBackgrounds.test.mjs` (fonds, polices, alignements,
      couleurs) ;
- [x] autocomplétion `@` (comptes via `/search`) et `#` (hashtags, tendances
      à requête vide) dans le compositeur ;
- [x] aperçu avant publication : « Suivant » ouvre un mode aperçu avec le
      dégradé réel du fil (`TextPostBackdrop`), « Publier » enchaîne ;
- [x] titre dédié (`text_title`, migration `0052`), titre ≤ 200 car. ;
- [x] taille de police manuelle 16–64 pt (`text_size`, migration `0053`,
      `null` = auto-ajustement), rendue dans la carte, les pages et le lecteur ;
- [x] localisation facultative (`location`, migration `0054`, ≤ 100 car.,
      saisie libre + GPS via `GET /users/geo/reverse`, coordonnées non
      conservées) affichée avec une épingle dans le fil ;
- [x] plusieurs brouillons (`mbolo:text-drafts:v1`, liste ≤ 10, expiration
      7 j, migration de l'ancien format `mbolo:text-draft:v1`, feuille de
      sélection `DraftsSheet`, seul le brouillon actif est effacé à la
      publication) ;
- [x] édition après publication (`PATCH /publications/:id`, auteur seul,
      re-scan modération, resynchronisation légende ↔ page 1) ;
- [x] aperçu de lien (`publications.link_preview`, migration `0055`, JSONB) :
      première URL du texte fetchée côté serveur (OG/Twitter, SSRF filtré,
      redirections revalidées, corps borné 512 Kio, délai 5 s, cache 10 min),
      carte lien cliquable dans le fil, URLs soulignées cliquables ;
- [x] règle « post long = fond normal » (`isShortTextPost`, seuils partagés
      160/320), 26 fonds et 16 couleurs de texte ;
- [ ] sur appareil : vérifier que le clavier ne rogne pas la carte sur un écran
      court (l'`overflow` du pager masque le débordement mais rien n'est mesuré),
      le rendu des polices système (`serif`/`monospace`/`Courier`/`Georgia`),
      les suggestions `@`/`#` en conditions réelles, le contrôle de taille de
      police, le tag GPS (`expo-location`, build natif requis) et la carte
      d'aperçu de lien ;
- [ ] reste à vérifier : la publication conserve bien police/alignement/fond
      à l'affichage dans le fil (les anciens posts restent centrés/classiques).

### Éditeur vidéo façon Instagram (plan v2, recalé sur `master`)

L'éditeur de publication actuel (`app/create/edit.tsx`) traite la vidéo comme une
photo : cadrage, rotation, filtres. La refonte est planifiée dans
[`PLAN-EDITEUR-VIDEO.md`](PLAN-EDITEUR-VIDEO.md) — UI/UX d'abord, branchement
back-end ensuite. Le plan v2 tient compte de ce que `master` apporte déjà : texte
incrusté complet (migrations `0072`–`0080`) et découpe + couverture vidéo côté
serveur (migration `0081`) — l'éditeur vidéo les **réutilise** au lieu de les
réinventer, et remplace l'écran `/create/trim` qui n'existe pas encore.

- [x] **Étape 0** — coquille visuelle : route `app/create/edits.tsx`, barre haute,
      scène, transport, timeline et dock (`features/social/create/video-editor/`),
      mesures `VideoEditorMetrics`, mode démo (`?demo=1`) avec rush embarqué ;
- [x] **Étape 0 bis** — branchement du contrat serveur : `trimStartMs`/`trimEndMs`/
      `coverAssetId` dans `PublicationMediaEdit`, lecture bornée à la fenêtre de
      découpe dans l'éditeur, envoi de la fenêtre dans `mediaEdits` au « Suivant » ;
- [x] **Étape 1** — timeline : pincement pour zoomer (×1 à ×8), vue qui suit la
      tête de lecture ou la poignée en cours, figée pendant un glissement ;
      lecture/pause et timecode branchés, **annuler/rétablir restent inertes** ;
- [x] **Étape 2** — découpe réglable : poignées sur la bande de rushes (un seul
      geste : poignée ou tête de lecture), hors-fenêtre assombri, aimantation
      100 ms, bornes 500 ms / 3 min, durée de fenêtre au timecode ;
- [ ] **Étape 3** — couverture personnalisée (`coverAssetId`, feuille de vignettes) ;
- [ ] **Étape 4** — texte incrusté : rendu dans la scène par
      `media-text-overlay`, feuille de saisie de l'outil « Texte »
      (`text-sheet.tsx` : polices, couleurs HSL, style, alignement, taille),
      retrait du texte et envoi des champs `text*` dans `mediaEdits` **faits** ;
      reste le déplacement et la rotation au doigt sur la scène ;
- [ ] **Étape 5** — audio, en réutilisant la bibliothèque `/sounds` ;
- [ ] **Étape 6** — finitions (haptique, états limites, accessibilité, petits écrans) ;
- [ ] **Étape 7** — lecture bornée partout (fil, Réels, carrousel, aperçu), et
      signal de vue compté sur la fenêtre — bloquant B9 de la feuille de route ;
- [ ] Hors v1 : superposition (phase 3.2), voix et sous-titres (aucun contrat
      serveur — pas de bouton mort).

## 9. Bibliothèque musicale — ce qui reste après l'extraction audio

Le circuit découverte → écoute → reprise est complet : publier une vidéo crée un
« Son original », le worker en extrait l'audio (`video_audio` → `sounds.audio_key`),
la piste s'écoute dans la bibliothèque et se reprend depuis sa propre page.
La lecture est en place (piste jouée dans le fil, extrait choisissable,
pré-écoute dans le compositeur) mais **reste à vérifier sur appareil**. Ce qui
suit est ce qui manque encore par rapport à TikTok :

- [x] **La piste est jouée dans le fil.** Un second lecteur (`expo-audio`,
      `features/sound/feed-sound-track.ts`) lit la piste par-dessus une vidéo
      mise en sourdine, en suivant la vidéo : pause, seek, boucle, son coupé.
      Le « Son original » d'une vidéo reste lu par son propre flux vidéo
      (`Sound.isOriginal`, calculé par rapport au média de tête de chaque
      publication : une vidéo qui reprend le son d'un autre compte est bien
      traitée comme une reprise).
- [x] **`soundStartMs` est joué et se choisit.** La feuille « Choisir
      l'extrait » (`sound-trim-sheet.tsx`, bouton de temps sur la ligne du son
      dans `create/preview.tsx`) place le point de départ sur la piste ; on
      entend l'extrait depuis le point choisi pendant le glissement.
- [x] **Le compositeur pré-écoute la piste.** Avec une piste choisie, l'aperçu
      coupe le son de la vidéo et joue la piste en boucle depuis le début de
      l'extrait (`playSoundContinuously`). Décision retenue : la piste
      **remplace** le son d'origine, elle ne se mixe pas avec lui.
- [ ] **À vérifier sur appareil** (non testé sur appareil dans ce chantier) :
      la synchro piste/vidéo après un seek sur la barre de progression, le
      rattrapage quand la vidéo boucle, la lecture d'une piste pas encore
      extraite (`audioUrl` nul → son de la vidéo), le glissement de la
      poignée d'extrait et l'écoute espacée, et le son de l'aperçu sur un
      carrousel contenant une vidéo.
- [ ] Détail connu : dans un carrousel, la piste choisie n'est pas jouée dans
      l'aperçu (seule la vidéo active est pré-écoutée) et le fil ne lit la
      piste que sur la page vidéo plein écran.
- [ ] **Aucun test e2e ne couvre `/sounds`** ni `isOriginal` : la logique de
      position est couverte (`sound-track-position.test.ts`, 8 tests), mais
      l'hydratation du fil et le calcul de `isOriginal` méritent un e2e.
- [ ] Le catalogue éditorial reste vide. Les routes serveur existent
      (`GET /admin/sounds`, `PATCH /admin/sounds/:id/featured`), et
      `isCatalog`/`featuredRank` sont prêts, mais **l'écran `admin/` n'est pas
      écrit** : le back-office Vite n'a encore aucune section « Sons ». Aucune
      piste sous licence n'a non plus été importée.

### Page d'une piste et bibliothèque (refonte visuelle)

Recherche menée sur TikTok avant implémentation : centre d'aide officiel
(ajout d'un son, découpe, retrait d'un son original) et page de son publique
mesurée dans un navigateur (390 px).

- [x] **Grille des vidéos** (`sound-video-grid.tsx`) : trois colonnes de
      vignettes qui se touchent, sans texte ni avatar, comme la page de son
      de TikTok. L'API renvoie la vignette de chaque vidéo (`thumbnailUrl`).
- [x] **Tri des vidéos** : « Tendances » (les plus aimées, par défaut) et
      « Récents », via `GET /sounds/:id/publications?sort=`. Une vidéo dont
      l'auteur masque son compteur de J'aime est classée comme si elle en
      avait zéro : l'ordre ne révèle pas un nombre masqué.
- [x] **En-tête aligné à gauche** : pochette, puis titre, auteur et nombre de
      vidéos à sa droite. L'auteur mène à son profil (`Sound.creator`,
      renseigné par `GET /sounds/:id` ; `null` pour un compte privé ou supprimé).
- [x] **Rangée de la bibliothèque** (`sound-row.tsx`) : marge entre la pochette
      et le texte, compteur de vidéos sur sa propre ligne, deux barres animées
      sur la pochette pendant l'écoute.
- [x] **Tests e2e `/sounds`** (`api/test/sounds.e2e-spec.ts`, 4 tests) : tri,
      vignette, compteur masqué, créateur.
- [ ] **À vérifier sur appareil** (non vérifié dans ce chantier) : rendu de la
      grille et de ses vignettes, passage d'un tri à l'autre, barres animées,
      en-tête avec un titre long, thèmes clair et sombre.
- [ ] **Écarts restants avec TikTok** : le sélecteur de création propose
      « Tendances / Favoris / Mes sons » et non « Pour toi / Favoris /
      Récents » (pas d'historique des sons écoutés) ; le bouton d'écoute de la
      page est un bouton et non une pochette qui tourne ; la bibliothèque
      reste accessible uniquement depuis l'écran de publication.
- [ ] Dette préexistante signalée, non corrigée : `fontSize: 16` en dur dans
      le champ de recherche de `app/sounds/index.tsx` (aucun jeton de thème
      pour la taille de saisie ; même valeur en dur dans `components/ui.tsx`).

## 10. Éditeur de publication — plan par lots

Objectif : un **éditeur unique photo + vidéo**, comme l'étape « Éditer » des
carrousels Instagram, à la place de l'écran « aperçu » actuel. L'audit complet
(outils manquants, défauts UI, blocages serveur) a servi de base à ce découpage :
chaque lot est livrable et vérifiable seul, et le suivant suppose le précédent.

Le principe d'architecture retenu est **déclaratif** : l'éditeur n'envoie pas
d'image retouchée, il enregistre une composition (cadrage, rotation, réglages,
texte alternatif) que le fil rejoue. C'est ce qui garde « ce qui est montré est
ce qui est publié » et préserve le modèle de filtres existant.

### Lot 0 — Socle back-end · `[x]` fait, reste à valider sur appareil

- [x] migration `0070_old_toro.sql` : `publication_media.crop` (jsonb),
      `.rotation` (smallint), `.poster_key` (text), 6 contraintes `CHECK`
      (cadrage dans 0–1, `x + w ≤ 1`, rotation ∈ {0,90,180,270}) posées
      `NOT VALID` puis validées, plus un `.down.sql` manuel ;
- [x] contrat API : `mediaEdits[]` aligné sur `assetIds`, `posterKey`,
      `altText` par média — à la création **et** en `PATCH` ; cadrage conservé
      quand l'ordre du carrousel change ;
- [x] validation serveur : `x + w ≤ 1` contrôlé au service (décorateur
      impossible), liste plus longue que les médias refusée, couverture limitée
      à une vidéo seule et au motif `poster`/`poster:<n>` ;
- [x] borne de durée vidéo côté serveur (3 min) : la galerie pouvait fournir
      plus long que la caméra, le fichier partait au transcodage ;
- [x] `GET /publications/media-filters` : le serveur devient l'autorité des
      clés de filtres (fin de la double liste qui rejetait en 400 une clé
      ajoutée côté mobile) ;
- [x] `crop` + `rotation` remontés au fil dans chaque média ;
- [x] vérifications : migration appliquée sur base existante (26 lignes),
      contraintes validées et testées en SQL, `.down.sql` testé, 256 tests
      unitaires API, `media-edit.e2e-spec.ts` **11/11** sur vraie base ;
- [ ] **à valider par toi** : démarrage de l'API sans erreur de migration, puis
      publication normale d'une photo / vidéo / carrousel inchangée dans le fil.

### Lot 1 — L'éditeur unique · `[x]` fait, reste à valider sur appareil

- [x] route `app/create/edit.tsx`, étape 2 du flux : le sélecteur et la caméra
      y mènent désormais, au lieu de `create/preview` ;
- [x] **un seul écran pour photo et vidéo** : média plein cadre, bandelette de
      vignettes du carrousel, onglets `Éditer` / `Filtrer` ;
- [x] recadrage aux gestes (`crop-frame.tsx`) : glisser pour déplacer, pincer
      pour zoomer, grille des tiers pendant le geste ; les gestes restent sur
      le thread UI (Reanimated), le cadrage ne remonte à React qu'au relâchement ;
- [x] choix du format (Original / Carré / Portrait / Paysage) dans une feuille,
      rotation par quarts de tour, réinitialisation, texte alternatif par média ;
- [x] **mathématique du cadrage isolée et testée** (`features/social/create/
      edit-crop.ts`, 26 tests) : fractions du média, `cropForAspect`,
      `translateCrop`, `zoomCrop`, `cropImageFrame`, `rotatedSize`, `mediaAspect` ;
- [x] **état d'édition testé** (`edit-state.ts`, 31 tests) : un média jamais
      touché n'envoie pas d'entrée, ce qui évite de stocker un cadrage « média
      entier » qui passerait pour un choix ;
- [x] le fil **rejoue** le cadrage (`cropped-media.tsx`, partagé avec l'aperçu) :
      l'éditeur ne peut plus mentir sur ce qui sera publié ;
- [x] `mediaEdits` transmis à la publication depuis `create/preview` ;
- [x] vérifications : `tsc` mobile et API, 885 tests mobiles, 256 tests API,
      `expo lint` sans nouvelle erreur (le bruit `chats.tsx` / `feed-pager.tsx`
      reste) ;
- [ ] **à valider par toi sur appareil** : recadrage au doigt (glisser, pincer),
      choix de format, rotation, texte alternatif, bandelette sur un carrousel,
      et surtout **rendu du cadrage dans le fil après publication**.

### Lot 2 — Réglages photo (onglet « Éditer » complet) · `[x]` fait, reste à valider sur appareil

- [x] **six curseurs** (`publication_media.adjustments`, JSONB) : luminosité,
      contraste, saturation, chaleur, fondu, vignette — −100 à +100, la
      vignette de 0 à 100 seulement. Rendu **par calques**, même contrat que les
      filtres (`features/media/media-adjustments.ts` + `.tsx`, calques posés par
      `FilterLayers`), et vignette en dégradé radial SVG (impossible par fusion).
- [x] contrats : `MediaAdjustmentsDto` validé par le serveur (entiers bornés),
      normalisé au service (six curseurs à zéro = aucun réglage stocké),
      contraintes `CHECK` en base (migration `0071`), et `adjustments` remonté
      au fil dans chaque média.
- [x] **intensité des filtres** (`publications.media_filter_intensity`,
      0–100, défaut 100) : curseur sous la pastille choisie, appliqué en
      multipliant l'opacité des calques — le filtre garde sa nature.
- [x] **miroir** (`publication_media.mirrored`) : retournement horizontal après
      la rotation, même géométrie partout (`mediaFrame(..., mirrored)` décale la
      boîte de `1 - x - w`, la fenêtre est retournée sur elle-même).
- [ ] **redressement fin** (rotation libre ±15°, pas seulement les quarts) :
      demande un cadrage non aligné sur les axes — hors du modèle actuel.
- [ ] **structure et netteté** : traitements par pixel, donc retraitement
      serveur. Volontairement absents de l'interface plutôt que factices.
- [ ] **décision à prendre** : flouter la sortie d'un recadrage très zoomé
      suppose aussi un retraitement serveur — à trancher avec la limite du
      modèle déclaratif.

### Lot 3 — Vidéo

- [ ] rognage in/out avec timeline visuelle et aperçu de la frame, enregistré
      comme `trimStartMs`/`trimEndMs` **et** appliqué par un job worker
      `video_trim` : sans retraitement, le fichier servi reste l'original ;
- [ ] choix de couverture (galerie de frames) → `posterKey` (le champ existe
      déjà côté base et contrat, reste l'interface et la variante worker) ;
- [ ] garder / couper le son d'origine, et le mixer avec la piste du catalogue.

### Lot 4 — Texte, stickers, composition par-dessus le média

- [ ] `MediaOverlays` en JSONB : texte (police, taille, couleur, fond, rotation,
      position normalisée), stickers (lieu, mention, hashtag, heure) ;
- [ ] réutiliser `features/social/text-style.ts`, déjà écrit pour le compositeur
      texte — ne pas dupliquer le catalogue de polices/couleurs ;
- [ ] interaction Instagram : appui = poignée, glisser = supprimer.

### Lot 5 — Partage (étape 3) et fusion du compositeur texte

- [ ] un seul écran `create/share` pour média et texte : légende, lieu, piste,
      paramètres avancés en feuille (fin des chips inline), visibilité avec
      libellés de `fr.ts` ;
- [ ] **fusionner `create/text.tsx` dans l'éditeur** : « Texte » ouvre le même
      écran en mode carte. C'est la brique qui rend l'éditeur réellement unique,
      et celle qui doit déplacer les brouillons et l'outillage par page sans les
      perdre ;
- [ ] brouillon média local + SQLite, comme `lib/text-draft.ts` : quitter
      l'éditeur avec dix médias ne doit plus tout perdre ;
- [ ] envoi **parallèle** des médias avec progression par média et reprise
      (aujourd'hui séquentiel, puis attente `status=ready` en sondant, 180 s
      max) ;
- [ ] distinguer « hors réseau » de « échec serveur ».

### Lot 6 — Dette imposée par `AGENTS.md`

- [ ] **valeurs de design codées en dur** : 103 littéraux dans les écrans
      `create/` + 3 couleurs dans `filter-strip.tsx` (`#5A6472`, `#2A2F3A`,
      `#333`) — violation directe de la règle UI, à verser dans `theme.ts` ;
- [ ] libellés anglais dans `create/preview.tsx` (`Public`/`Abonnés`/`Privé`
      écrits en dur au lieu de `fr.ts`) ;
- [ ] double audio possible : le `muted` de `PreviewVideo` est un effet
      impératif, à confirmer sur un appareil lent.

### Vérification du code de l'éditeur (2 décembre 2026)

Relecture du lot 0 et du lot 1, puis corrections :

- **fenêtre de cadrage trop petite** : `create/edit.tsx` retranchait une seconde
  fois la hauteur de la bandelette et de la barre d'onglets à une zone qui les
  excluait déjà — le média s'affichait sur ~70 % de la place disponible ;
- **« Original » sans effet** : après un passage en carré, le choix « Original »
  renvoyait le cadrage courant au lieu du média entier ;
- **état d'édition non typé pour le miroir et les réglages** : `EditedMedia`
  porte maintenant `adjustments` et `mirrored`, et « Réinitialiser » les remet à
  zéro (le texte alternatif est conservé, comme avant) ;
- **commentaires égarés** : `db/schema.ts` (doc de `MediaCrop` collée à la table)
  et `publications.service.ts` (signature `normalizeMediaEdits` désindentée,
  deux blocs de doc à la suite) ;
- **valeurs de design en dur** dans `filter-strip.tsx` (`#5A6472`, `#2A2F3A`,
  `#333`, largeurs 58/46, `fontSize: 11`) : versées dans `EditorMetrics` et
  `MediaSurface` ;
- **snapshot Drizzle** `0071` écrit à la main à partir de `0070` : `drizzle-kit
  generate` rediffuserait sinon les colonnes déjà créées.

## 11. Pour reprendre

```bash
# API (actuellement arrêtée)
cd api && setsid node dist/main > /tmp/mbolochat-api.log 2>&1 < /dev/null &

# Mobile
cd mobile && npx expo start --dev-client

# Tunnels des appareils (après redémarrage d'adb)
adb -s <appareil> reverse tcp:8081 tcp:8081
adb -s <appareil> reverse tcp:3001 tcp:3001

# Vérifications
cd api && npm run lint && npm run build && npm run test:e2e
cd mobile && npx tsc --noEmit && npm test && npx expo lint
```

## 12. Animations de texte — fluidité (mesures Perf Monitor / gfxinfo)

Appareil : Waydroid x86_64 (VM partagée avec Metro, l'API et le worker
média) — valeurs relatives avant/après sur le même appareil, pas des
valeurs absolues. Méthode : Perf Monitor (« Toggle performance monitor »,
FPS UI instantané) + `dumpsys gfxinfo` (reset par scénario ; médiane,
p95, part janky). Les fenêtres gfxinfo incluent les temps d'attente des
gestes de mesure.

| Scénario | Avant | Après |
| --- | --- | --- |
| A. Choisir Pop, Typewriter, Karaoke Screen, Headline (panneau ouvert) | UI 25,5 fps (Pop), 28,0 (Typewriter), 26,9 (Karaoke), 32–44 (panneau) ; gfxinfo A cumulé : médiane 61 ms, p95 89 ms, 77,8 % janky (3179 frames) | UI 54,0 fps (Pop), 42–46 (Typewriter), panneau ouvert 46,7–61,9 ; gfxinfo A cumulé : médiane 34 ms, p95 48 ms, 22,8 % janky (4130 frames). Headline : sélection toujours manquée au tap émulateur, boucle incluse dans le panneau |
| B. Lecture vidéo avec Karaoke (10 s) | UI 60–62 fps ; gfxinfo : médiane 7 ms, p95 14 ms, 1,0 % janky (573 frames) | UI 59,9–60,2 fps en régime établi ; gfxinfo (fenêtre avec transition « Terminé » + rebouclage) : médiane 8 ms, p95 44 ms, 4,8 % janky (756 frames). Rejoué avec Drift Up (tap manqué d'une rangée pour Karaoke) ; coût Karaoke après ≤ avant par construction (horloge partagée, plus d'intervalle JS) |
| C. Panneau Animation ouvert + défilement | UI 33,1 fps ; gfxinfo : médiane 53 ms, p95 81 ms, 71,6 % janky (596 frames) | UI 52,0 fps (panneau ouvert), 54,0 en défilement, 59,9–61,9 après stabilisation ; gfxinfo : médiane 36 ms, p95 57 ms, 26,4 % janky (1173 frames). Au plus 6 tuiles en boucle (visibles), les autres jouent une fois |
| D. Déplacement du texte au doigt (5 s) | UI 60,0 fps pendant le drag ; gfxinfo : médiane 11 ms, p95 17 ms, 1,9 % janky (159 frames) | UI 60,0 fps pendant le drag ; gfxinfo : médiane 5 ms, p95 14 ms, 0,6 % janky (161 frames). Aucun changement de code gestes : `setValue` transform-only déjà natif, vérifié fluide avant comme après |

Constats avant refonte : le coût est le panneau ouvert (une vingtaine de
tuiles en boucle simultanées + animations JS typewriter/karaoke), pas la
lecture (B fluide) ni le drag (D fluide : `setValue` transform-only déjà
natif dans `use-text-gestures.ts`, aucun re-render pendant le geste).
Headline : sélection non confirmée sur émulateur (taps répétés manqués
après défilement du panneau) ; sa boucle de tuile est incluse dans les
mesures « panneau ouvert ».
