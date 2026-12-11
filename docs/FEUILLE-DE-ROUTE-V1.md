# Feuille de route de livraison — MboloChat v1 (Android)

> **Objet** : tout ce qui reste à faire, côté backend, mobile (UI/UX, écrans, branchements), exploitation et conformité, avant de publier MboloChat sur le Google Play Store.
> **Date** : 10 décembre 2026.
> **Base analysée** : branche `master` du dépôt `obamezoghopierre/mbolochat` (journal Drizzle jusqu'à `0081_media_video_trim_cover`), `AGENTS.md`, `README.md`, `docs/TRAVAIL-RESTANT.md` (1er nov., complété le 2 déc.), `docs/BACKLOG-CHAT.md` (14 nov.), `docs/ADR-0001-SOCLE-SOCIAL.md`, `mobile/app.json`, `mobile/eas.json`, `api/.env.example`, `.github/workflows/ci.yml`, et les fichiers relus pendant le chantier « découpe + couverture » (6–7 déc.).
> **Cible de la v1** : Android d'abord (Play Store). iOS est hors périmètre v1 (voir §12).

---

## Mode d'emploi — à lire avant toute tâche

### Comment on travaille avec ce document

Ce document décrit **quoi** faire, **pourquoi**, **où** dans le code, avec **quels contrats** (tables, routes, types) et **comment vérifier**. Il ne contient pas le code ligne à ligne : pour chaque tâche, le code exact à appliquer est fourni au moment de l'étape, après un audit en lecture seule, comme on l'a fait pour la découpe vidéo.

Le cycle d'une tâche est toujours le même :

1. **Audit en lecture seule** (pas de modification) : l'agent confirme les fichiers, fonctions et lignes concernés, et signale tout écart avec ce document.
2. **Code exact fourni** par le relecteur, découpé en étapes courtes (une étape = quelques fichiers, jamais « tout d'un coup »).
3. **Application par l'agent**, sans improvisation. Tout écart imposé par le compilateur ou le lint est signalé, pas caché.
4. **Vérifications** : `tsc --noEmit`, lint ciblé, tests du domaine touché, e2e si l'API change.
5. **Revue** par le relecteur, corrections ciblées si besoin.
6. **`code-reviewer`** (obligatoire selon `AGENTS.md`) avant le commit.

### Règles de l'agent rappelées (extraits d'`AGENTS.md`, non négociables)

- Annoncer `Agent : <agent> · Skill : <skill>` selon la table de routage (`ui-ux-designer` pour un écran, `backend-architect` pour une route, `database-architect` pour `schema.ts`, `security-auditor` pour l'auth et les URLs signées, `frontend-developer` pour `admin/`, `rust-engineer` pour `crypto/`).
- Instagram est la référence UI : vérifier son comportement avant d'inventer une interaction ; signaler toute divergence.
- Aucune valeur de design en dur (couleur, taille, espacement, rayon, ombre) : tout passe par `mobile/src/constants/theme.ts`. Aucun texte en dur : tout passe par `mobile/src/i18n/fr.ts`.
- Aucune donnée factice ni placeholder dans une fonctionnalité de production (ça casse aussi la CI).
- Ne jamais piloter Waydroid ou un téléphone (adb, captures, taps) sans accord explicite ; ne jamais lancer `expo prebuild` ou un build lourd en local.
- Drizzle : `schema.ts` → `npm run db:generate` → relire le SQL → committer la migration **et** `meta/_journal.json`. Ne jamais modifier une migration déjà appliquée.
- E2EE : le serveur ne déchiffre jamais, ne journalise jamais de clair, ne reçoit jamais de clé privée. Séparation stricte E2EE / social.

### Légende

| Code | Sens |
|---|---|
| **P0** | Bloque la livraison sur le Play Store, ou risque de perte de données / de sécurité. |
| **P1** | Attendu d'une v1 « comme Instagram » ; son absence se voit tout de suite. |
| **P2** | Finition ou amélioration ; peut glisser juste après le lancement. |
| **S / M / L** | Ordre de grandeur de l'effort (S ≈ une journée, M ≈ 2 à 4 jours, L ≈ 1 à 2 semaines), revues comprises. À recaler après la Phase 0. |
| ✅ vérifié | Constat lu directement dans le code ou la configuration. |
| 🔎 à mesurer | Constat hérité du backlog ou d'un audit précédent, à confirmer en Phase 0. |

---

## 1. Synthèse

### 1.1 Ce qui est solide

- **Messagerie E2EE** (Rust `vodozemac`, outbox SQLite idempotente, accusés, vocaux, stickers, groupes et rôles) : architecture saine, invariants clairs.
- **Socle social** : publications unifiées `post`/`reel`, fil « Pour toi » à sessions figées, Découvrir, profils, abonnements et comptes privés, commentaires riches, collections, recherche et tendances, notifications, modération en SQL avec journal d'audit, back-office.
- **Pipeline média social** : upload présigné, worker idempotent (variantes, poster, transcodage, extraction audio), URLs publiques ou signées selon `isPubliclyCacheable`.
- **Éditeur photo/vidéo** : recadrage, rotation, miroir, 6 réglages, filtres avec intensité, texte incrusté complet, cartes texte dans un carrousel — modèle déclaratif (« ce qui est montré est ce qui est publié »).
- **Découpe + couverture vidéo côté serveur** : terminée et poussée (migration `0081`, validation, persistance création et mise à jour, lecture avec priorité couverture > `posterKey` > poster automatique, 16 tests e2e).

### 1.2 Les bloquants de livraison (P0)

| # | Bloquant | Constat | Phase |
|---|---|---|---|
| B1 | **Aucun profil de build de production ne fixe l'URL de l'API** | `eas.json` › `production.env` ne contient que `EXPO_PUBLIC_E2EE_ENABLED` ; le profil `preview` pointe vers une URL éphémère `instabox.tech`. ✅ | 7.1 |
| B2 | **Le mot de passe oublié ne fonctionne pas en production** | Le code de réinitialisation n'est renvoyé qu'en développement ; aucun envoi d'e-mail n'existe. ✅ (README, `.env.example`) | 5.1 |
| B3 | **Pas d'hébergement de production défini** | Pas de `Dockerfile` API/worker, pas de TLS, pas de TURN de production, pas de sauvegarde PostgreSQL. ✅ | 5.6 |
| B4 | **Médias du chat stockés sur le disque du serveur** (`api/uploads/`) | Non répliqué, non sauvegardé, perdu au premier changement de machine. ✅ (`AGENTS.md`) | 5.4 |
| B5 | **Aucune remontée de plantage** (mobile et API) | Aucune dépendance de type Sentry dans `mobile/package.json`. ✅ | 5.5 |
| B6 | **Permissions Android à risque de refus Play** | `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` déclarée ; `USE_FULL_SCREEN_INTENT` et 3 types de service de premier plan exigent des déclarations dans la Play Console. ✅ | 7.4 |
| B7 | **Pages légales et suppression de compte côté web absentes** | Politique de confidentialité, CGU et page web de demande de suppression de compte exigées par le Play Store ; l'écran Aide n'en contient aucune. ✅ | 7.2 |
| B8 | **L'écran Aide affirme une chose fausse sur le chiffrement** | « Le chiffrement de bout en bout est en cours de déploiement » alors qu'il est actif par défaut. Incohérent avec la fiche « Sécurité des données » à déclarer. ✅ | 6.3 |
| B9 | **La découpe vidéo n'a aucun effet pour les spectateurs** | Le fil, les Réels et le plein écran ne lisent pas encore `trimStartMs`/`trimEndMs` : la vidéo entière est jouée. ✅ | 1.2 |
| B10 | **Une vidéo de plus de 3 min est refusée même découpée** | Le serveur compare la durée **du fichier** (`asset.durationMs`) à `MAX_VIDEO_DURATION_MS`, pas la durée de la fenêtre. ✅ | 1.5 |
| B11 | **Écran de développement embarqué** | La route `app/e2ee-spike.tsx` et les outils `EXPO_PUBLIC_E2EE_DEV_TOOLS` doivent être exclus du build de production. 🔎 | 6.9 |
| B12 | **Vérification matérielle des appels jamais rejouée** | Checklist §1 de `TRAVAIL-RESTANT.md` entièrement ouverte (1-1, groupe, coupure réseau, GSM entrant…). ✅ | 4.3 |

### 1.3 Les grands manques fonctionnels face à Instagram (P1)

| Manque | Constat |
|---|---|
| **Stories + Stories à la une** | Tables `stories`, `story_views`, `story_excluded_users`, `highlights`, `highlight_items` présentes dans le schéma, mais **aucun module API, aucun écran**. C'est la fonctionnalité la plus visible d'Instagram. ✅ |
| **Identifier des personnes** sur une photo ou une vidéo | Ni table, ni route, ni écran. ✅ |
| **Superpositions** (stickers mention, hashtag, lieu, heure) | Bouton « Superposition » présent mais **désactivé** dans la barre de l'éditeur. ✅ |
| **Audio dans l'éditeur** | Bouton « Audio » **désactivé** dans l'éditeur, alors que la bibliothèque de sons existe déjà (elle n'est accessible que depuis l'écran de publication). ✅ |
| **Modifier la couverture d'un Réel après publication** | `post/edit/[id].tsx` n'envoie que la légende et l'ordre des médias. ✅ |
| **Brouillons média et envoi parallèle** | Quitter l'éditeur perd tout ; les médias sont envoyés un par un. 🔎 |

### 1.4 Chemin critique recommandé

```
Phase 0  Stabiliser et mesurer ──────────────┐
Phase 1  Finir découpe + couverture vidéo ───┤
Phase 5  Production backend (en parallèle) ──┼──► Phase 6 Qualité UI/UX ──► Phase 7 Conformité Play ──► Phase 8 Recette
Phase 2  Stories + À la une ─────────────────┤
Phase 3  Parité publications / profil ───────┤
Phase 4  Messagerie et appels ───────────────┘
```

Règle de pilotage : **on ne démarre pas une nouvelle fonctionnalité (Phases 2–3) tant que la précédente n'est pas commitée et vérifiée sur appareil**. Les tâches d'infrastructure (Phase 5) et de configuration Play (Phase 7.1, 7.2, 7.4) peuvent avancer en parallèle car elles touchent d'autres fichiers.

---

## 2. Définition de « prêt à livrer » (v1)

La v1 est livrable quand **toutes** ces conditions sont vraies :

1. **Fonctionnel** : chaque parcours de la §11 (recette) passe sur deux appareils réels, compte public et compte privé.
2. **Qualité** : `tsc` sans erreur partout ; `expo lint` et `npm run lint` (API) **sans erreur**, et passés en **bloquant** dans la CI ; tests unitaires et e2e verts ; aucun test instable connu.
3. **Design system** : zéro couleur, taille, espacement ou rayon en dur dans `mobile/src` (contrôle automatisé, tâche 6.1) ; zéro texte en dur hors `fr.ts`.
4. **États UX** : chaque écran a ses états chargement, vide, erreur et hors-ligne (annexe A).
5. **Production** : API + worker déployés derrière TLS, PostgreSQL sauvegardé et restauration testée, stockage objet pour tous les médias, TURN de production, e-mails transactionnels, remontée de plantages active.
6. **Sécurité** : passe `security-auditor` sur auth, URLs signées, rate limits, en-têtes ; secrets hors dépôt.
7. **Conformité Play** : fiche « Sécurité des données » remplie et cohérente avec le code, déclarations de permissions acceptées, pages légales en ligne, suppression de compte in-app **et** web, classification du contenu faite, test fermé terminé.
8. **Exploitation** : procédure de mise à jour OTA (`expo-updates`) et de retour arrière écrite et testée.

---

## 3. Phase 0 — Stabiliser le travail en cours et mesurer la dette

> But : partir d'une base propre et chiffrée, au lieu d'estimations. Rien de nouveau n'est construit dans cette phase.

### 0.1 Pousser le travail mobile déjà fait · P0 · S
- **Constat** : le serveur de la découpe/couverture est sur `master` ; côté mobile, les étapes 7 à 12 (types, `edit-state.ts`, `video-trim.ts` + tests, `video-trim-track.tsx`, `app/create/trim.tsx`, jetons de thème, textes) sont **locales et non poussées** (`video-trim.ts` répond 404 sur `master`) ✅. Le retour de l'étape 13 (câblage `index.tsx` → `trim` → `edit`) n'a pas encore été relu.
- **À faire** : relire la réponse de l'étape 13 ; `code-reviewer` sur l'ensemble du lot mobile ; un commit par unité logique (types/état, module pur + tests, composant piste, écran + câblage).
- **Agent** : `ui-ux-designer` puis `code-reviewer`.
- **Acceptation** : `tsc`, `npm test` (mobile), `expo lint` sans nouvelle erreur ; arbre de travail propre.

### 0.2 Audit chiffré automatisé · P0 · S
- **But** : remplacer les chiffres anciens du backlog (« 103 littéraux dans `create/` », « 32 erreurs de lint ») par une mesure du jour, écran par écran.
- **Livrable** : `docs/AUDIT-V1.md` produit par l'agent, **sans aucune modification de code**, contenant :
  1. littéraux de design dans `mobile/src` (regex sur `#[0-9a-fA-F]{3,8}`, `rgba?\(`, `fontSize:\s*\d`, `fontWeight:\s*'`, `(margin|padding|gap|width|height|borderRadius)\w*:\s*\d` hors `constants/theme.ts`), regroupés par fichier ;
  2. textes français ou anglais en dur hors `i18n/` (chaînes JSX et littéraux passés à `accessibilityLabel`, `title`, `Alert.alert`) ;
  3. sortie brute de `expo lint` et de `npm run lint` (API), comptée par fichier ;
  4. `TODO`, `FIXME`, `XXX`, `@ts-ignore`, `eslint-disable` (hors convention `react-hooks/immutability` documentée) ;
  5. pour chaque route de `mobile/src/app`, présence ou absence des états chargement / vide / erreur / hors-ligne (annexe A).
- **Agent** : lecture seule (hors délégation selon `AGENTS.md` §3).
- **Acceptation** : le relecteur valide les chiffres ; la Phase 6 est recalée sur ce rapport.

### 0.3 Corriger le test e2e instable · P0 · S
- **Constat** : `api/test/publication-media.e2e-spec.ts` (« publie une image et renvoie son URL ») échoue parfois sur `expected 'uploaded' to be 'ready'` : un seul `worker.runOnce(10)` alors que plusieurs suites partagent la base et leurs workers ✅.
- **À faire** : remplacer l'appel unique par une boucle d'attente bornée (relancer `runOnce` jusqu'à `ready`, plafond de tentatives et de durée) dans un utilitaire de test partagé, réutilisé par les autres e2e média.
- **Agent** : `backend-architect` · `senior-backend`.
- **Acceptation** : 10 exécutions complètes consécutives de la suite e2e sans échec.

### 0.4 Clarifier GIPHY · P2 · S
- **Constat** : le README dit « GIPHY a été retiré », mais `social-media.service.ts` expose toujours la recherche et l'import GIPHY pour les commentaires, et `.env.example` documente `GIPHY_API_KEY` ✅.
- **Décision à prendre** : garder les GIF dans les commentaires (comme Instagram) et corriger le README, ou retirer le code. Recommandation : **garder** (Instagram propose les GIF en commentaire) et mettre le README à jour.

---

## 4. Phase 1 — Finir l'édition vidéo (découpe + couverture)

> But : que la découpe et la couverture choisies par l'auteur soient **réellement** ce que voient les spectateurs, partout.

### 1.1 Câblage sélection → découpe → éditeur · P0 · S
- **État** : prompt de l'étape 13 envoyé (redirection vers `/create/trim` quand une seule vidéo est choisie, report de `videoTrim` dans `edits` au montage de `edit.tsx`).
- **Compléments à prévoir** :
  - `resetMedia` (`edit-state.ts`) ne remet ni la découpe ni la couverture à zéro : c'est voulu pour « Réinitialiser » (qui ne porte que sur la géométrie), mais l'éditeur doit offrir un moyen de revenir à `/create/trim` pour modifier la découpe (bouton « Découper » visible uniquement pour une vidéo seule, comme le retour arrière d'Instagram).
  - Le fichier `trim.tsx` doit borner la fenêtre initiale à `MAX_VIDEO_DURATION_MS` (3 min) quand la vidéo source est plus longue (voir 1.5), et l'afficher.
- **Acceptation (appareil)** : une vidéo seule ouvre la découpe ; une photo ou un carrousel n'y passe pas ; la fenêtre choisie est retrouvée dans l'éditeur, puis à la publication.

### 1.2 Respecter la fenêtre de lecture partout · P0 · M
- **Constat** : aucun lecteur ne lit `trimStartMs`/`trimEndMs` ✅. Lecteurs concernés : `features/social/feed/post-media-carousel.tsx` (`DetailVideo`, utilisé par le fil et le détail), `features/social/feed/pager/video-page.tsx` (Réels plein écran), `features/social/feed/pager/image-page.tsx` (vidéo de carrousel), et l'aperçu de `app/create/preview.tsx`.
- **Contrat à écrire** (module pur testé sous Vitest, par exemple `features/media/playback-window.ts`) :
  - `playbackWindow(media) → { startS, endS, durationS }` à partir de `trimStartMs`/`trimEndMs`/`durationMs` (vidéo entière si absents) ;
  - `clampToWindow(currentTimeS, window)` et `progressInWindow(currentTimeS, window) → 0..1`.
- **Comportement attendu** (comme Instagram) : la lecture démarre à `startS` ; arrivée à `endS`, retour à `startS` (boucle) ; la barre de progression et la durée affichée sont celles de la fenêtre ; le scrub reste borné à la fenêtre ; la reprise de position mémorisée (`playbackPositions` dans `video-page.tsx`) est ramenée dans la fenêtre.
- **Signal de vue** : `POST /publications/:id/view` reçoit `watchedMs` et `completed` calculés par le client ; `completed` doit être vrai à la fin de la **fenêtre**, pas du fichier, sinon le classement « Pour toi » pénalise les vidéos découpées.
- **Agent** : `ui-ux-designer` · `mobile-design`.
- **Acceptation** : tests du module pur ; sur appareil, une vidéo découpée à 5–12 s ne montre jamais une image hors de la fenêtre, dans le fil, le détail, les Réels et un carrousel.

### 1.3 Choisir la couverture à la publication · P1 · M
- **Où** : `app/create/preview.tsx`, uniquement quand `singleVideo` est vrai (une seule vidéo, aucune carte texte) ✅.
- **UI** (Instagram) : pastille « Modifier la couverture » posée sur l'aperçu ; elle ouvre une feuille avec une bande de vignettes de la fenêtre découpée et un curseur pour choisir l'instant précis ; l'aperçu de la vignette choisie s'affiche en grand.
- **Données** : dans `EditedMedia`, deux champs **locaux uniquement** `coverLocalUri` et `coverTimeMs` (jamais envoyés : `toMediaEdits` ne copie que des champs nommés). Extraction locale par `VideoThumbnails.getThumbnailAsync(uri, { time })` (déjà utilisé dans le dépôt).
- **Envoi différé** (dans la fonction de publication de `preview.tsx`) : si `coverLocalUri` est présent, téléverser l'image (`api.uploadSocialMedia`, `kind: 'image'`), attendre `ready` avec `waitUntilReady`, puis remplir `coverAssetId` juste avant `createPublication`. **Repli** : si l'envoi de la couverture échoue, publier sans couverture (poster automatique) et l'indiquer discrètement, au lieu de faire échouer toute la publication.
- **Acceptation** : la couverture choisie apparaît dans le fil, la grille du profil, la carte de partage en discussion et l'aperçu web `/p/:id`.

### 1.4 Modifier un Réel après publication · P1 · M
- **Constat** : `app/post/edit/[id].tsx` n'envoie que `caption` et `mediaAssetIds` ✅ ; `api.updatePublication` accepte désormais `mediaEdits`, `mediaSlides` et `posterKey` (étape 7) ✅ ; le serveur gère trim/couverture en mise à jour (étape 4) ✅.
- **À faire** : depuis l'édition d'une vidéo seule, permettre « Modifier la couverture » (même feuille qu'en 1.3, à partir de l'URL du média publié) et, comme Instagram, le texte alternatif et le lieu. La découpe **n'est pas** modifiable après publication sur Instagram : ne pas l'ouvrir.
- **Attention** : un `PATCH` avec `mediaEdits` remplace toute la composition de l'entrée ; renvoyer systématiquement les champs existants (crop, texte, réglages, trim) avec la nouvelle couverture.

### 1.5 Conséquences serveur de la découpe « lecture seule » · P0/P1 · M
| Sujet | Constat ✅ | Correction |
|---|---|---|
| **Durée maximale** (P0) | `create()` refuse si `asset.durationMs > MAX_VIDEO_DURATION_MS`, même si la fenêtre fait 30 s. | Comparer la **durée effective** (fenêtre si présente, sinon fichier). Garder un plafond de taille de fichier (100 Mo) et un plafond de durée source raisonnable (par exemple 10 min) pour borner le transcodage. |
| **« Son original »** (P1) | `buildAudioExtractionArgs` extrait toute la piste ; le son repris par d'autres contient donc la partie coupée. | Le job `video_audio` est créé à la publication, qui connaît la fenêtre : passer `-ss`/`-to` à ffmpeg à partir de `publication_media.trim_*` du média de tête. `sounds.duration_ms` = durée de la fenêtre. |
| **Poster automatique** (P1) | Extrait vers 10 % de la durée **totale**, donc souvent hors de la fenêtre. | Sans couverture personnalisée, le client affiche la vignette locale au début de la fenêtre comme couverture (via 1.3, par défaut à `trimStartMs`). Alternative serveur à trancher : un poster par ligne `publication_media`. **Recommandation : côté client**, aucune nouvelle file de jobs. |
| **Durée exposée** (P1) | `PublicationMediaView.durationMs` est celle du fichier. | Ajouter `effectiveDurationMs` à la vue (ou laisser le client la dériver par `playbackWindow`) — choisir une seule source. |
| **Transcodage** (P2) | Le fichier entier est transcodé. | Acceptable en v1 ; optimisation post-lancement. |

### 1.6 Barre d'outils de l'éditeur sans boutons morts · P1 · S
- **Constat** : « Audio » et « Superposition » sont affichés mais désactivés dans `app/create/edit.tsx` ✅. Un bouton qui ne fait rien en production contredit la règle « pas de placeholder ».
- **À faire** : brancher « Audio » sur la bibliothèque de sons existante (`app/sounds/index.tsx` + `pending-sound`), le choix étant repris dans `preview.tsx` comme aujourd'hui ; masquer « Superposition » jusqu'à la livraison de la Phase 3.2.

### 1.7 Nettoyer `posterKey` côté mobile · P2 · S
- **Constat** : `posterKey` n'est utilisé par aucun écran mobile ✅ ; la couverture personnalisée (`coverAssetId`) le remplace fonctionnellement. **Décision** : conserver le champ côté serveur (compatibilité) et le retirer des appels mobiles, ou documenter qu'il ne sert plus.

---

## 5. Phase 2 — Stories et Stories à la une

> But : la fonctionnalité la plus visible d'Instagram. Le schéma existe déjà ; tout le reste est à construire. Le chantier commence par un ADR, comme ADR-0001.

### 2.1 ADR-0003 « Stories » · P1 · S
Décisions à figer avant toute migration (agent `backend-architect` · `senior-architect`) :
- **Composition** : la table `stories` ne porte que `asset_id` + `caption` ✅. Une story Instagram porte du texte incrusté, des stickers, un cadrage. Recommandation : une colonne `composition jsonb` qui réutilise **exactement** la forme de la composition d'un média (`crop`, `rotation`, `mirrored`, `adjustments`, `text*`, plus `trimStartMs`/`trimEndMs` pour une vidéo), validée par le même `normalizeMediaEdit` côté serveur. Pas de second modèle de texte.
- **Audience** : `everyone | followers` existe ✅. Instagram ajoute **Amis proches** : table `close_friends(owner_id, friend_id)` + valeur `close_friends` dans l'enum. Exclusions par story : `story_excluded_users` existe ✅.
- **Réponses** : une réponse à une story est un **message de discussion** envoyé par le client dans la conversation 1-1 (donc chiffré si la conversation l'est) avec une référence à la story ; le serveur social ne stocke pas le texte. La notification `story_reply` existe déjà dans l'enum ✅. Respecte la séparation E2EE / social.
- **J'aime de story** (privés, visibles du seul auteur, comme Instagram) : table `story_likes(story_id, user_id)`.
- **Expiration** : `expires_at` = création + 24 h, jamais prolongée ✅ ; purge des assets par le worker **sauf** ceux référencés par un `highlight_items` ✅ (déjà prévu par ADR-0001).
- **Archive** : l'auteur garde la liste de ses stories expirées (non purgées tant qu'elles servent un highlight, ou pendant une durée de conservation à fixer).
- **Modération** : `report_target_type` contient déjà `story` ✅ ; prévoir la file dans le back-office.

### 2.2 API `stories` · P1 · L
Nouveau module `api/src/stories/` (agent `backend-architect`, `database-architect` pour la migration, `security-auditor` pour la visibilité). Routes proposées :

| Méthode | Route | Rôle |
|---|---|---|
| `POST` | `/stories` | Créer (asset `ready` de l'auteur, composition, audience, exclusions, `clientId` idempotent). |
| `GET` | `/stories/tray` | Bandeau du fil : comptes suivis ayant une story active, ordonnés comme Instagram (non vus d'abord, puis par proximité et récence), avec `hasUnseen`. |
| `GET` | `/stories/users/:userId` | Stories actives d'un compte, filtrées en SQL (audience, exclusions, blocages, compte privé). |
| `POST` | `/stories/:id/view` | Vue unique (clé primaire composite existante). |
| `GET` | `/stories/:id/viewers` | Liste des spectateurs, **auteur seul**, paginée par curseur. |
| `POST`/`DELETE` | `/stories/:id/like` | J'aime privé. |
| `DELETE` | `/stories/:id` | Suppression logique par l'auteur. |
| `GET` | `/stories/archive` | Archive de l'auteur. |
| `GET`/`POST`/`PATCH`/`DELETE` | `/highlights`, `/highlights/:id`, `/highlights/:id/items` | Stories à la une : créer, renommer, couverture, ajouter / retirer / réordonner des éléments. |
| `GET` | `/users/:id/highlights` | Rangée « À la une » d'un profil, selon la visibilité du profil. |

Règles : visibilité et audience appliquées **en SQL** (comme `visibility.ts`) ; URLs de médias publiques ou signées selon la même règle que les publications ; aucun champ personnel dans les DTO ; tests e2e pour chaque règle d'audience et de blocage.

### 2.3 Worker · P1 · S
Job périodique de purge : stories expirées → suppression logique, assets libérés s'ils ne sont référencés par aucun `highlight_items` ni autre contenu vivant (réutiliser `isReferenced` du worker média).

### 2.4 Mobile · P1 · L
| Écran / composant | Comportement Instagram à reproduire |
|---|---|
| **Bandeau en haut du fil** (`(tabs)/index.tsx`) | Avatars en cercle avec anneau dégradé si non vu, gris si vu ; « Votre story » en premier avec un « + ». |
| **Lecteur de stories** (nouvelle route `app/stories/[userId].tsx`) | Barres de progression segmentées ; toucher à droite / à gauche = suivante / précédente ; appui long = pause ; glisser vers le bas = fermer ; glisser horizontalement = compte suivant ; photo 5 s, vidéo selon sa fenêtre ; champ « Envoyer un message » + réactions rapides ; ❤️ ; menu « … » (signaler, couper le son des stories de ce compte). |
| **Création** | Depuis le « + » du bandeau ou un glissement : galerie ou caméra, puis **le même éditeur** (texte incrusté, cadrage, filtres), audience (Tout le monde / Amis proches), publication. |
| **Spectateurs** | Feuille « Vu par » pour l'auteur, avec les J'aime. |
| **Profil** | Rangée « À la une » sous la bio ; lecteur identique ; création / modification d'un highlight depuis l'archive. |
| **Réglages** | Liste « Amis proches », comptes dont les stories sont masquées, audience par défaut (`user_social_settings.story_audience` existe ✅). |

### 2.5 Back-office · P1 · S
File de signalements de stories, action « retirer », journal dans `moderation_actions`.

---

## 6. Phase 3 — Parité Instagram des publications et du profil

### 3.1 Identifier des personnes · P1 · L
- **Données** (`database-architect`) : table `publication_media_tags (id, publication_media_id → publication_media ON DELETE CASCADE, user_id → users ON DELETE CASCADE, x, y, created_at)`, unicité `(publication_media_id, user_id)`, contraintes `x`, `y` ∈ [0, 1] posées `NOT VALID` puis validées (même méthode que `0077`). Réglage `tag_permission` (enum `social_interactor` existant) dans `user_social_settings`. Valeur `tag` ajoutée à `social_notification_type`.
- **API** : `tags: [{ userId, x, y }]` dans la composition d'un média (création et mise à jour), validé au service (compte existant, non bloqué, permission respectée, 20 identifications maximum par média comme Instagram) ; `GET /feed/tagged/:userId` (onglet « Identifications ») ; `DELETE /publications/:id/tags/me` (la personne identifiée peut se retirer).
- **Mobile** : outil « Identifier des personnes » dans `preview.tsx` (toucher la photo → rechercher un compte → bulle posée à l'endroit touché, déplaçable) ; dans le fil, icône personne en bas à gauche du média, toucher = afficher / masquer les bulles ; onglet « Identifications » du profil.

### 3.2 Superpositions et stickers (lot 4) · P1 · L
- Stickers **mention**, **hashtag**, **lieu**, **heure**, en composition déclarative (JSONB, positions en fractions du cadre), partagés entre publications et stories (ADR-0003). Réutiliser `features/social/text-style.ts` et le moteur de texte incrusté : **pas de second catalogue**.
- Interaction Instagram : glisser pour déplacer, pincer pour agrandir, glisser vers la corbeille pour supprimer.
- Le dessin à main levée est hors du modèle déclaratif (il faudrait un calque raster) : hors v1.

### 3.3 Partage, brouillons et envoi (lot 5) · P1 · L
- **Brouillon média** persistant (SQLite, comme `lib/text-draft.ts`) : médias choisis, composition, légende, son, découpe, couverture. Avertir proprement si un média de la photothèque a disparu entre-temps.
- **Envoi en parallèle** des médias (borné, par exemple 3 à la fois) avec progression par média et reprise après coupure ; aujourd'hui l'envoi est séquentiel puis sonde `status=ready` jusqu'à 180 s 🔎.
- Distinguer **hors réseau** (proposer de réessayer automatiquement à la reconnexion) et **échec serveur** (message clair).
- Libellés de visibilité de `preview.tsx` écrits en dur (`Public` / `Abonnés` / `Privé`) à basculer dans `fr.ts` 🔎.

### 3.4 Plafonds d'envoi alignés · P0 · S
- **Constat** ✅ : `mobile/src/features/media/mediaLimits.ts` annonce image 25 Mo / vidéo 50 Mo (« alignées sur `uploads.service.ts` », c'est-à-dire le **chat**), alors que l'API sociale impose image **8 Mo** / vidéo **100 Mo** (`social-media.service.ts`). Selon le plafond appliqué par le compositeur social, une photo de 12 Mo échoue après l'envoi, ou une vidéo de 80 Mo est refusée à tort.
- **À faire** : des constantes distinctes `SOCIAL_MEDIA_LIMITS` (ou une route `GET /media/uploads/limits` servie par l'API, qui reste l'autorité) ; contrôle **avant** l'envoi avec un message clair ; compression d'une photo trop lourde avec `expo-image-manipulator` (déjà présent) plutôt qu'un refus, comme Instagram.

### 3.5 Profil · P1 · M
- Onglets **Grille / Réels / Identifications**, rangée **À la une** (Phase 2), épinglage (existe ✅), compteurs exacts, lien dans la bio.
- Vérifier sur appareil le comportement d'un compte privé vu par un non-abonné (cadenas, compteurs visibles, contenu masqué).

### 3.6 Son et bibliothèque musicale · P2 · M
- Piste choisie non jouée dans l'aperçu d'un carrousel, ni dans le fil hors plein écran 🔎 (`TRAVAIL-RESTANT.md` §9).
- Section **« Sons »** du back-office non écrite alors que les routes existent (`GET /admin/sounds`, `PATCH /admin/sounds/:id/featured`) 🔎.
- **Risque juridique** : n'importer **aucune** piste commerciale sans licence. En v1, se limiter aux « Sons originaux » des membres et aux pistes dont les droits sont écrits.

---

## 7. Phase 4 — Messagerie et appels

### 4.1 Chat chiffré — points P1 de `BACKLOG-CHAT.md` · P1 · M
- **Échéance des messages éphémères** : le récepteur calcule `expires_at` avec son réglage courant, pas avec le délai en vigueur à l'émission. Porter l'échéance (ou le délai) **dans l'enveloppe chiffrée**. Agent `security-auditor` + `rust-engineer` si l'enveloppe change côté `crypto/`.
- **Bandeau « Code de sécurité modifié »** persistant dans l'en-tête de la conversation tant que l'utilisateur ne l'a pas vu.
- **Validation sur appareil** des lots E2EE 1 et 2 : réactions, frappe, stickers, suppression, code de sécurité, éphémères, modifications.

### 4.2 Chat — finitions P2 · M
Stickers personnels en chiffré (`v:3` ne transporte que des références de catalogue), grille d'album complète, fiche d'informations d'un message, contrôle de non-régression sur un deuxième téléphone.

### 4.3 Appels · P0 (vérification) / P1 (reste) · L
- **Vérification matérielle** (P0) : rejouer la checklist §1 de `TRAVAIL-RESTANT.md` sur Galaxy et Waydroid.
- **JS seul** (P1) : C9 (pistes distantes `mute`/`ended`), C10 (route casque / Bluetooth via InCallManager).
- **Persistance des appels** (P1) : tables `call_sessions` / `call_participants`. ⚠️ Le backlog parle d'une migration `0024` : la prochaine migration réelle est **`0082`**, à générer par `db:generate`, jamais à numéroter à la main.
- **Lot natif** (P1, **un seul** rebuild EAS) : service de premier plan « Appel en cours », notification plein écran pour les appels de groupe, `@react-native-community/netinfo` (C8), `expo-screen-orientation`, focus audio natif (C1). **Regrouper ce rebuild avec les changements de permissions de la Phase 7.4.**

### 4.4 Invitations et demandes de message · P2 · S
Vérifier sur appareil que les réglages « qui peut m'écrire » / « qui peut m'appeler » s'appliquent bien à un compte inconnu, et l'expérience proposée (Instagram range ces messages dans « Demandes »).

---

## 8. Phase 5 — Backend prêt pour la production

### 5.1 E-mails transactionnels · P0 · M
- Module `api/src/mail/` derrière une interface (envoi SMTP générique configuré par variables d'environnement, fournisseur interchangeable), modèles en français.
- **Mot de passe oublié** : envoi réel du code ; aucun code dans les réponses ni dans les journaux en production (le comportement actuel en dev reste).
- **Confirmation de l'adresse e-mail** à l'inscription (P1, anti-spam ; Instagram confirme e-mail ou téléphone).
- Plafonds d'envoi par adresse et par IP.
- Agents : `backend-architect`, `security-auditor`.

### 5.2 Purge des médias orphelins · P1 · S
- **Constat** : la purge n'est armée qu'à la suppression d'une publication ; aucun balayage des médias téléversés puis jamais publiés ✅ (audit du 7 déc.).
- **Constat lié** ✅ : `isReferenced` (worker média) ne regarde que `publication_media.asset_id` et `sounds` ; il ignore `publication_media.cover_asset_id` (ajouté en `0081`), les stories et les highlights à venir. **À corriger avant d'activer tout balayage**, sinon une couverture vivante pourrait être purgée — et inversement, vérifier que la suppression d'une publication libère sa couverture.
- **À faire** : job périodique « assets `ready` non référencés depuis plus de 24 h » → file `cleanup` existante ; une seule fonction `isReferenced` qui connaît **toutes** les références (publications, couvertures, commentaires média, sons, stories, highlights, couvertures de highlights).

### 5.3 Recalcul des compteurs dénormalisés · P1 · S
ADR-0001 §2.3 prévoit « un job de recalcul périodique » 🔎. Vérifier s'il existe dans `api/src/ranking/` ; sinon, job nocturne qui compare et corrige `like_count`, `comment_count`, `follower_count`, etc., avec journal des écarts.

### 5.4 Médias du chat sur stockage objet · P0 · M
Passer `api/uploads/` (disque local) à un bucket **distinct** du social, toujours servi par URL signée et expirante ; les blobs E2EE restent chiffrés et opaques. Script de migration des fichiers existants. Agent `security-auditor` obligatoire.

### 5.5 Observabilité · P0 · M
- **Plantages** : SDK de remontée d'erreurs côté mobile et API, avec filtrage strict : jamais de contenu de message, de clé, de jeton, d'e-mail.
- Journaux structurés (JSON), niveau configurable, sans PII.
- `GET /health` (vivant) et `GET /ready` (base, stockage, worker) ; signal de vie du worker média.
- Alertes minimales : API indisponible, worker arrêté, file `media_jobs` qui grossit, taux d'erreurs 5xx.

### 5.6 Déploiement · P0 · L
- `Dockerfile` multi-étapes pour l'API et pour le worker (le processus doit tourner avec `api/` comme dossier courant, `AGENTS.md`).
- Proxy TLS devant l'API (`TRUST_PROXY=1`), HTTP/2, WebSocket.
- Si plus d'une instance : adaptateur Socket.IO partagé et migrations jouées **une seule fois** par une étape de mise en production, pas par chaque instance au démarrage.
- PostgreSQL géré : sauvegarde quotidienne, restauration testée et documentée.
- Stockage objet + CDN ; règles de cycle de vie.
- **TURN de production** (sans lui, une partie des appels échoue sur réseau mobile), identifiants à durée limitée.
- Secrets dans un gestionnaire, jamais dans le dépôt. Liste à vérifier : `NODE_ENV=production`, `JWT_SECRET` fort, `MEDIA_SECRET` distinct, `SOCIAL_CDN_PROXY` absent, `CORS_ORIGINS`, `PUBLIC_WEB_URL`, `ANDROID_SHA256_FINGERPRINTS`, `PLAY_STORE_URL`.
- Environnement de **préproduction** stable (remplace l'URL éphémère du profil `preview`).

### 5.7 Passe sécurité · P0 · M (`security-auditor`)
- Plafonds dédiés pour les écritures sociales (publication, commentaire, abonnement, signalement, story) en plus du plafond global de 200 requêtes/min.
- Âge minimum vérifié **côté serveur** à l'inscription.
- Suppression de compte : vérifier que l'anonymisation (`0078`) couvre publications, commentaires, sons, médias, sessions et jetons push, et documenter ce qui est conservé et pourquoi.
- Audit des dépendances (`npm audit` API, mobile, admin ; licences Rust déjà contrôlées).
- Géocodage : le service public Nominatim impose une politique d'usage stricte ; en production, prévoir un fournisseur ou une instance dédiée.

### 5.8 CI/CD · P1 · M
Rendre bloquants `npm run lint` (API) et `expo lint` (mobile) dès que la dette est à zéro ; ajouter `expo-doctor`, le build API, le contrôle « aucune valeur en dur » (tâche 6.1) ; build EAS et déploiement API déclenchés par une étiquette de version.

### 5.9 Back-office · P1 · M
Sections **Sons** et **Stories** ; vérifier les rôles `moderator`/`admin` ; build servi sous `/admin`.

---

## 9. Phase 6 — Qualité UI/UX transverse

### 6.1 Valeurs de design en dur · P0 · M à L
- Exemples vérifiés ✅ : `app/settings/help.tsx` (`#e5e7eb`, `fontSize: 15`, `lineHeight` en dur) ; `fontSize: 16` dans `app/sounds/index.tsx` et `components/ui.tsx` (backlog).
- **Méthode** : un test automatique `mobile/tests/no-hardcoded-design.test.mjs` (même mécanisme `node:test` que les contrôles d'assets existants) qui échoue sur tout littéral hors `constants/theme.ts`, puis traitement fichier par fichier à partir du rapport 0.2, en ajoutant les jetons manquants à `theme.ts` (nommés et documentés).

### 6.2 Textes en dur · P0 · M
Exemples vérifiés ✅ : toute la FAQ et les titres de `app/settings/help.tsx` (« QUESTIONS FRÉQUENTES », « À PROPOS », « Aide »). Même mécanisme : contrôle automatique + bascule dans `fr.ts`.

### 6.3 Contenus exacts · P0 · S
- Réécrire la réponse « Mes messages sont-ils chiffrés ? » : le chiffrement de bout en bout est **actif par défaut** ; expliquer simplement ce que le serveur voit et ne voit pas. Ce texte doit être cohérent avec la politique de confidentialité et la fiche Play.
- La version affichée (« version 1.0.0 ») est en dur : la lire depuis la configuration de l'app (`expo-constants`) avec le numéro de build.
- La description « Messagerie temps réel » ne décrit plus l'application (réseau social + messagerie + appels).
- Ajouter dans Aide : contact / signaler un problème, politique de confidentialité, conditions d'utilisation, supprimer mon compte.

### 6.4 États de chaque écran · P1 · L
Pour chaque route de l'annexe A : squelette de chargement (`components/skeleton.tsx` existe), état vide (`components/empty-state.tsx` existe), erreur avec « Réessayer », bandeau hors-ligne (`expo-network` présent), retour visuel ou haptique sur les actions, tirer pour rafraîchir là où Instagram le propose.

### 6.5 Accessibilité · P1 · M
Libellé sur chaque bouton-icône ; zones tactiles ≥ 44 points (jeton dédié) ; respect de l'agrandissement des polices système sur le texte d'interface (pas sur le texte incrusté dans un média) ; contrastes vérifiés en clair et en sombre ; ordre de focus des écrans de groupe (backlog §6).

### 6.6 Thèmes clair et sombre · P1 · S
Passe complète écran par écran, en particulier les écrans de réglages (couleurs de séparateurs en dur, cf. `help.tsx`).

### 6.7 Performance · P1 · M
Mesurer avant d'optimiser (aucune nouvelle dépendance sans gain mesuré) : démarrage à froid, défilement du fil et des grilles, mémoire en lecture vidéo prolongée, travail sur le thread JS pendant le défilement, taille des images de grille (`thumbUrl`).

### 6.8 Lint à zéro · P0 · M
Traiter le bruit connu (`chats.tsx`, `ChatComposer`, `swipeable-row`, `create/edit.tsx`, `feed-pager.tsx`, scripts), puis passer le lint en bloquant dans la CI.

### 6.9 Build de production propre · P0 · S
Exclure du build de production la route `app/e2ee-spike.tsx` et tout outil de diagnostic E2EE ; vérifier qu'`EXPO_PUBLIC_E2EE_DEV_TOOLS` n'existe que dans le profil `development` ✅ ; aucun journal console contenant des données sensibles.

### 6.10 Premiers pas d'un nouveau compte · P1 · M
Un fil vide est la première cause d'abandon. Après l'inscription, comme Instagram : photo de profil, suggestions de comptes à suivre (`GET /feed/suggested-accounts` existe ✅), demande de permission de notifications au bon moment (pas au premier écran), et un fil qui affiche Découvrir ou des suggestions tant que l'utilisateur ne suit personne.

---

## 10. Phase 7 — Conformité et publication sur le Play Store

### 7.1 Profils de build · P0 · S
- `production.env` : ajouter `EXPO_PUBLIC_API_URL=https://<domaine de production>` ; `preview.env` : remplacer l'URL `instabox.tech` par la préproduction stable (5.6) ✅.
- Vérifier dans `mobile/src/lib/config.ts` la valeur de repli quand l'URL n'est pas fournie : en build de production, elle ne doit jamais tomber sur une IP de développement.
- `submit.production` : configurer la soumission (clé de compte de service stockée dans les secrets EAS, piste interne par défaut).

### 7.2 Pages légales et suppression de compte · P0 · M
- Pages servies par l'API (`PUBLIC_WEB_URL`) : politique de confidentialité, conditions d'utilisation, et **page web de demande de suppression de compte** (exigée par le Play Store en plus de la suppression dans l'app).
- Liens : écran d'inscription (acceptation des conditions), Réglages › Compte, Aide, fiche Play.
- Vérifier le parcours de suppression dans l'app (`DELETE /auth/account` existe ✅) de bout en bout.

### 7.3 Fiche « Sécurité des données » · P0 · S
Inventaire exact, cohérent avec le code et la politique : compte (e-mail, pseudo, date de naissance, genre), ville approximative (coordonnées non conservées ✅), photos et vidéos, messages (chiffrés de bout en bout), identifiants d'appareil (jeton push), journaux de plantage (après 5.5). Vérifier si `components/contact-picker.tsx` lit le carnet d'adresses du téléphone 🔎 : si oui, c'est une donnée à déclarer.

### 7.4 Permissions Android · P0 · S (+ rebuild groupé avec 4.3)
| Permission | Statut ✅ | Action |
|---|---|---|
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Déclarée | Le Play Store refuse les permissions qui ne sont pas indispensables à la fonction principale. **Recommandation : la retirer** et s'appuyer sur les notifications FCM haute priorité pour les messages et les appels. |
| `USE_FULL_SCREEN_INTENT` | Déclarée | Accordée par défaut seulement aux applications d'appel ou d'alarme : MboloChat a des appels, à **déclarer dans la Play Console**. |
| `FOREGROUND_SERVICE_PHONE_CALL`, `_MICROPHONE`, `_MEDIA_PLAYBACK` | Déclarées | Chaque type de service de premier plan se **déclare** dans la Play Console avec son cas d'usage (vidéo de démonstration demandée). Vérifier que `MEDIA_PLAYBACK` est réellement utilisé, sinon le retirer. |

### 7.5 `google-services.json` dans le dépôt · P1 · S
Le fichier est committé ✅ alors qu'`AGENTS.md` interdit de committer des clés Firebase. Le fournir au build via un fichier secret EAS, le retirer du dépôt, et restreindre la clé dans la console Google Cloud.

### 7.6 Âge minimum et classification · P0 · S
- Questionnaire de classification du contenu (contenu généré par les utilisateurs, messagerie, partage de ville).
- Fixer l'âge minimum avec un avis juridique (le Play Store, la loi française sur le consentement numérique et le RGPD n'ont pas les mêmes seuils), puis l'appliquer côté serveur (5.7) et dans l'écran de date de naissance.

### 7.7 Fiche Play · P1 · S
Nom, description courte et longue en français, captures d'écran réelles (pas de maquettes), icône 512 px, image de présentation, catégorie « Réseaux sociaux », adresse de contact, lien de la politique.

### 7.8 Liens d'application · P1 · S
Renseigner `PUBLIC_WEB_URL` et `ANDROID_SHA256_FINGERPRINTS` (signature Play **et** EAS), vérifier que `/.well-known/assetlinks.json` est servi et qu'un lien `/p/:id` ouvre l'app.

### 7.9 Notifications push en production · P0 · S
Identifiants FCM de production enregistrés pour le service de push utilisé ; test d'une notification de message et d'un appel entrant sur un build de production.

### 7.10 Parcours de publication · P0 · M
Piste interne → test fermé (selon le type de compte développeur, Google peut exiger un nombre minimum de testeurs pendant 14 jours : **à vérifier dans la Play Console dès maintenant**, car cela fixe la date de sortie au plus tôt) → production en déploiement progressif.

### 7.11 Mises à jour à distance · P1 · S
Règle écrite : une mise à jour OTA (`expo-updates`, canaux `preview`/`production` ✅) seulement pour du JavaScript compatible avec l'empreinte native ; jamais pour un changement qui exige un rebuild. Procédure de retour arrière testée une fois.

---

## 11. Phase 8 — Recette finale

### 8.1 Parcours de bout en bout (deux comptes, deux téléphones)
1. Inscription, confirmation d'e-mail, premiers pas, suggestions.
2. Mot de passe oublié avec un vrai e-mail.
3. Publier : photo, carrousel mixte avec carte texte, vidéo découpée avec couverture personnalisée ; vérifier le rendu chez l'autre compte (fil, détail, Réels, grille, partage en discussion, lien web).
4. Aimer, commenter (texte, vocal, GIF), répondre, enregistrer dans une collection, republier, citer.
5. Story avec texte, réponse en message chiffré, vue, J'aime de story, mise à la une.
6. Identifier une personne, se retirer d'une identification.
7. Compte privé : demande, acceptation, contenu masqué avant acceptation.
8. Discussion 1-1 chiffrée, groupe de 3, éphémères, vocaux, stickers.
9. Appel 1-1 puis appel de groupe, coupure Wi-Fi, passage en 4G, appel GSM entrant.
10. Bloquer, signaler, traitement dans le back-office, effet visible côté app.
11. Suppression du compte dans l'app, puis par la page web.

### 8.2 Matrice d'appareils et de conditions
Galaxy (navigation 3 boutons **et** gestes) ; un appareil Android 10 ou inférieur (repli des filtres sans `mixBlendMode`) ; petit écran ; thèmes clair et sombre ; police système agrandie ; réseau 4G lent ; mode avion en cours d'envoi.

### 8.3 Décision de mise en ligne
Chaque critère de la §2 coché, aucune anomalie P0 ouverte, anomalies P1 restantes listées et acceptées par écrit.

---

## 12. Hors périmètre v1 (après le lancement)

Build iOS ; vidéo de groupe avec SFU ; direct (Live) ; dessin à main levée ; structure et netteté (traitement par pixel) ; redressement fin ±15° ; Remix et Collab ; statistiques créateur ; historique des sons écoutés ; transcodage limité à la fenêtre découpée ; publication programmée.

---

## 13. Risques et décisions à trancher

| Sujet | Risque | Décision proposée |
|---|---|---|
| Musique | Héberger une piste commerciale sans licence | Uniquement des sons originaux et des pistes sous licence écrite. |
| Modération à l'échelle | Les mots bloqués ne détectent ni nudité ni violence dans les images et vidéos | Décider avant le lancement : modération humaine renforcée au départ, puis service d'analyse automatique. |
| Âge minimum | Seuils différents selon les textes | Avis juridique, puis application serveur. |
| Coûts | Transcodage et stockage de vidéos longues | Plafonds de taille et de durée source (1.5), cycle de vie du stockage. |
| Géocodage | Politique d'usage du service public | Fournisseur ou instance dédiée en production. |
| Socket.IO à plusieurs instances | Messages et appels perdus entre instances | Adaptateur partagé avant de passer à plus d'une instance. |
| Test fermé Play | Délai imposé avant la production | Vérifier l'exigence dès maintenant et démarrer le test fermé tôt. |

---

## 14. Annexe A — Grille des écrans

> Liste tirée de l'arborescence du dépôt ; `create/text-slide.tsx` et `create/trim.tsx` y ont été ajoutés. Les colonnes d'états sont à remplir par l'audit 0.2 (✔ présent, ✘ absent, — sans objet).

| Domaine | Route | Chargement | Vide | Erreur | Hors-ligne | Points connus |
|---|---|---|---|---|---|---|
| Accès | `login`, `register`, `forgot-password`, `security-code` | | | | | Mot de passe oublié sans e-mail réel (5.1) ; lien CGU à l'inscription (7.2). |
| Onglets | `(tabs)/index` (fil) | | | | | Bandeau de stories (2.4) ; premiers pas (6.10). |
| | `(tabs)/reels` | | | | | Fenêtre de découpe (1.2). |
| | `(tabs)/notifications` | | | | | Nouveaux types `tag`, `story_reply`. |
| | `(tabs)/chats` | | | | | Bruit de lint connu (6.8). |
| | `(tabs)/profile` | | | | | Onglets + À la une (3.5, 2.4). |
| Création | `create/index`, `create/trim`, `create/edit`, `create/preview`, `create/camera`, `create/text`, `create/text-slide` | | | | | 1.1 à 1.6, 3.1 à 3.4, littéraux en dur (6.1). |
| Publications | `post/[id]`, `post/edit/[id]`, `p/[id]`, `quote/[id]`, `share-post/[id]` | | | | | Couverture après publication (1.4). |
| Découverte | `discover`, `search`, `saved` | | | | | |
| Profils | `u/[username]`, `user/[id]`, `profile/edit`, `profile/birthdate`, `profile/cover`, `profile/cover-edit`, `profile/photos`, `profile/connections/[id]` | | | | | Âge minimum (7.6). |
| Sons | `sounds/index`, `sounds/[id]` | | | | | `fontSize` en dur (6.1). |
| Messagerie | `chat/[id]`, `new-message`, `new-group`, `group/[id]`, `conversation-settings/[id]`, `conversation-search/[id]`, `invite/[token]`, `document-viewer` | | | | | 4.1, 4.2. |
| Appels | `call/[id]` | | | | | 4.3. |
| Réglages | `settings` + 14 sous-écrans (`account-data`, `blocked`, `calls`, `devices`, `discussions`, `help`, `hidden`, `location`, `muted`, `notifications`, `presence`, `privacy`, `security`, `storage`) | | | | | `help` : texte faux, littéraux, textes en dur (6.1 à 6.3). Ajouter Amis proches (2.4). |
| Dév. | `e2ee-spike` | — | — | — | — | À exclure du build de production (6.9). |
| À créer | `stories/[userId]`, création de story, spectateurs, highlights, archive, amis proches, identifications | | | | | Phase 2 et 3.1. |

---

## 15. Annexe B — Premier message à envoyer à l'agent

> À coller tel quel, une fois ce document placé dans le dépôt sous `docs/FEUILLE-DE-ROUTE-V1.md`.

```
Lis intégralement AGENTS.md puis docs/FEUILLE-DE-ROUTE-V1.md.
Ne modifie aucun fichier.

Réponds en puces courtes, sans bloc de code :
1. Confirme que tu as lu les deux fichiers et cite les 3 règles d'AGENTS.md
   qui s'appliquent le plus souvent à ce plan.
2. Pour la tâche 0.1, liste les fichiers modifiés localement et non poussés
   (git status), regroupés par étape (types/état, module pur + tests,
   composant piste, écran trim, câblage index/edit).
3. Signale tout point de la feuille de route qui te paraît contredit par
   le code actuel (fichier + ligne), sans le corriger.
```
