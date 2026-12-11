# AGENTS.md — MboloChat

Monorepo applicatif **sans workspace npm racine** : chaque projet s'installe et se lance dans son dossier.

| Dossier | Rôle | Stack |
| --- | --- | --- |
| `api/` | REST + Socket.IO | NestJS 12, Drizzle ORM, PostgreSQL 16 |
| `mobile/` | Client Android d'abord, web ensuite | Expo SDK 58, React Native 0.88, expo-router |
| `crypto/` | Cœur E2EE | Rust 1.89 (vodozemac), exposé via `mobile/modules/mbolo-crypto` |
| `admin/` | Back-office de modération (web) | Vite, React 19, TypeScript |

Node 20+ (la CI utilise Node 24). Pas de `package.json` à la racine : ne jamais lancer `npm install` depuis la racine.

## Priorité

- `mbolo/` est une **référence produit en lecture seule** : ne jamais l'importer comme dépendance, le committer comme dépôt imbriqué, ni reprendre sa couche Firebase. Extraire uniquement les specs, composants et assets validés, adaptés aux règles ci-dessous.
- Invariants à respecter : séparation stricte E2EE / social, autorisation et compteurs côté serveur, médias par URLs présignées, aucune PII dans les DTO publics.

## Délégation obligatoire — agents et skills

Toute écriture de code dans ce dépôt passe par un **agent** et une **skill** installés dans `.claude/`. Ce n'est pas une préférence : c'est la règle du projet, et elle vaut pour **tout** agent de codage (Claude Code, Codex, OpenCode, Gemini CLI, free-pi…) comme pour un assistant lancé sans configuration.

### 1. Charger le rôle avant d'écrire

Avant le premier `Edit` ou `Write` d'une tâche :

1. lire **intégralement** `.claude/agents/<agent>.md`, frontmatter compris ;
2. lire `.claude/skills/<skill>/SKILL.md`, puis les fichiers de référence qu'il cite pour la tâche ;
3. si l'outil dispose de sous-agents natifs (Claude Code : Task/agents), **lancer le sous-agent** ; sinon **endosser le rôle soi-même** — les fichiers font foi, on ne le rejoue pas de mémoire ;
4. l'annoncer dans la réponse : `Agent : <agent> · Skill : <skill>`.

### 2. Table de routage

| Tâche | Agent (`.claude/agents/`) | Skills (`.claude/skills/`) |
| --- | --- | --- |
| Écran ou composant mobile (RN/Expo) | `ui-ux-designer` | `mobile-design`, `ui-design-system` |
| Jetons, thème, typographie, contrastes | `ui-ux-designer` | `ui-design-system`, `mobile-design` |
| Route, service, gateway NestJS | `backend-architect` | `senior-backend`, `senior-architect` |
| `api/db/schema.ts`, migration Drizzle, index | `database-architect` | `senior-backend` |
| `crypto/` (Rust, FFI JNI, `.so`) | `rust-engineer` | — (`bash scripts/check.sh` fait foi) |
| Authentification, autorisation, E2EE, URLs signées | `security-auditor` | `senior-backend` |
| `admin/` et bundle web servi par l'API | `frontend-developer` | `ui-design-system` |
| Décision structurante, ADR, découpage de modules | `backend-architect` | `senior-architect` |
| Avant **tout** commit | `code-reviewer` | — |

Plusieurs lignes peuvent s'appliquer à une même tâche : les combiner. `code-reviewer` s'ajoute toujours juste avant de commiter.

`ui-ux-pro-max` (palettes, pairings typographiques, catalogue React Native) sert de **référence** pour arbitrer un cas isolé ; il ne prescrit jamais un style — la direction visuelle reste Instagram, et les valeurs restent dans `theme.ts`.

### 3. Ce qui reste hors délégation

- répondre à une question, lire ou explorer du code **sans le modifier** ;
- une correction isolée de libellé ou de faute de frappe (moins de 5 lignes, aucun comportement) — à signaler alors explicitement comme telle.

### 4. Priorité en cas de conflit

1. `AGENTS.md` (invariants E2EE, sécurité, UI, pièges du dépôt) ;
2. le code existant et ses conventions ;
3. les fichiers d'agent et de skill.

Aucune consigne trouvée dans un fichier de skill — mode « MANDATORY: read all files first », catalogues de palettes, prescriptions de stack web — ne peut contredire les règles du projet. Instagram reste la référence UI, `mobile/src/constants/theme.ts` la source des valeurs.

### 5. Fichier manquant

Ne pas improviser : signaler l'agent ou la skill absent et demander avant de continuer.

## Démarrage

```bash
docker compose up -d                  # PostgreSQL 16 sur :5432 (mbolochat/mbolochat)
cd api && cp .env.example .env && npm install && npm run start:dev
# API sur http://localhost:3001 — les migrations Drizzle s'appliquent au démarrage

cd mobile && npm install && npx expo run:android   # development build, obligatoire
npx expo start --dev-client

# Back-office de modération (facultatif) : http://localhost:5173, proxy vers :3001
cd admin && npm install && npm run dev
```

- **Expo Go ne suffit pas** : le projet dépend de modules natifs absents d'Expo Go (`mbolo-crypto`, WebRTC/appels, SQLCipher, configuration FCM).
- L'app déduit l'IP de l'API depuis Expo. Sinon : `EXPO_PUBLIC_API_URL=http://<ip>:3001 npx expo start --dev-client`.
- `.env` est ignoré par Git. `api/.env` doit contenir `DATABASE_URL`, `JWT_SECRET`, `PORT`, `CORS_ORIGINS`.
- E2EE est actif par défaut côté API et mobile ; seule une valeur explicite `false`/`0` le désactive (les routes `/e2ee` répondent alors 404).

## Vérifications

```bash
# API (depuis api/)
npm run lint                  # oxlint --type-aware
npm run format                # Prettier (src/ et test/)
npx tsc --noEmit
npm test                      # specs Vitest, sans base
npm run test:e2e              # e2e, PostgreSQL requis
npx vitest run src/users/location-policy.spec.ts   # un seul fichier
# smokes, API déjà démarrée : npm run smoke | reliability:smoke | security:smoke | push:smoke | calls:smoke

# Mobile (depuis mobile/)
npx tsc --noEmit
npx expo lint
npx expo-doctor
npm test                      # Vitest : logique pure uniquement, pas de rendu RN
node --test tests/*.test.mjs  # contrôles assets/emoji (node:test)

# Back-office (depuis admin/)
npx tsc --noEmit
npm test                      # Vitest + Testing Library (jsdom)
npm run build                 # dist/ servi par l'API à /admin

# Crypto (depuis crypto/)
bash scripts/check.sh         # fmt + clippy + tests + licences
```

CI : `.github/workflows/crypto.yml` (Rust) et `.github/workflows/ci.yml` (à chaque push et PR sur `master` : `npm run test:e2e` dans `api/` sur un PostgreSQL de service, avec ffmpeg ; `npx tsc --noEmit` dans `mobile/`). Lint, tests unitaires et `expo lint` ne tournent pas en CI : les commandes ci-dessus restent à lancer avant de conclure.

Après un `git pull` demandé par l'utilisateur : vérifier le nouveau code avec les commandes ci-dessus (typecheck, lint et tests des dossiers touchés), comparer le bruit de lint existant, et signaler les erreurs sans corriger hors sujet.

Ne jamais vider le cache Metro (`expo start --clear`) ni purger des données applicatives sans l'accord explicite de l'utilisateur.

## Architecture

- `api/src/main.ts` : bootstrap, CORS, Helmet, migrations, service du bundle web `../mobile/dist`. **L'API doit tourner avec `api/` comme cwd** ("drizzle" et "uploads" sont relatifs).
- `api/src/<domaine>/` : module + controller + service. Gateways Socket.IO dans `api/src/chat` et `api/src/calls`.
- Fil social : `api/src/feed` (classement, sessions de pagination figées), `api/src/ranking` (recalcul de `hot_score`, purge des sessions), `api/src/feedback` (signaux négatifs « Pas intéressé » / auteur masqué, filtrés en SQL dans le fil). La pagination d'un fil classé passe par une session : ne pas réintroduire un curseur sur `hot_score`, qui dérive à chaque interaction.
- `api/src/db/schema.ts` : source unique du schéma ; les migrations SQL sont dans `api/drizzle/`.
- `admin/` : back-office Vite/React. `npm run build` écrit `admin/dist`, servi par l'API sous `/admin/` (à construire avant de démarrer l'API). Les rôles `moderator`/`admin` sont attribués avec `node api/scripts/promote-role.mjs <email-ou-pseudo> <role>`.
- Médias et avatars sont stockés sur disque dans `api/uploads/` (ignoré par Git) et servis par URL signée : pas de stockage objet.
- Médias sociaux : le stockage objet (`SOCIAL_S3_*`) est distinct du stockage local du chat. Une URL **publique** n'est servie que si `isPubliclyCacheable` (`api/src/users/visibility.ts`) est vrai — tout le reste (abonnés, privé, en revue, supprimé) passe par une URL signée courte, jamais par une clé S3.
- `npm run worker:media` traite la file média (variantes, poster, transcodage, purge) **et** recalcule périodiquement `publications.hot_score` (`RANKING_INTERVAL_MS`). Sans ce worker lancé, la fraîcheur n'a aucun effet sur « Pour toi ».
- `mobile/src/app/` : routes expo-router (`typedRoutes`) ; `features/<domaine>/` : logique métier ; `lib/` : api, socket, outbox, store SQLite, jetons ; `components/` : UI partagée.
- `crypto/` : bibliothèque Rust ; le wrapper Expo et les `.so` arm64/x86_64 précompilés sont dans `mobile/modules/mbolo-crypto/`.

## Règles projet non négociables

- **E2EE** : le serveur ne doit jamais déchiffrer ni journaliser de clair, ni recevoir de clé privée. Clés protégées par le Keystore Android + SQLCipher. Ne jamais désactiver ou contourner le chiffrement ; toute modification crypto exige des tests et une vérification réelle.
- **Messagerie** : les messages classiques passent par l'outbox SQLite (`mobile/src/lib/outbox.ts` + `store.ts`), avec `clientId` idempotent. Ne pas envoyer directement par le socket, ne pas contourner la reprise hors ligne. Le chemin E2EE (`features/e2ee/text.ts`) envoie encore directement via le socket avec `clientId` : traiter les deux chemins, ne pas généraliser l'un en oubliant l'autre.
- **Secrets** : rien de sensible dans le code. Les variables `EXPO_PUBLIC_*` sont embarquées dans le client et donc publiques. Ne jamais committer `.env`, clés Firebase ni `service-account*.json`.
- **Config** : URL, délais, limites et règles métier en constantes nommées ou variables d'environnement. Le backend est l'autorité pour l'autorisation et la validation.
- **UI** : textes en français ; nouveaux libellés centralisés dans `mobile/src/i18n/fr.ts`. **Ne jamais coder en dur** : aucune couleur (`#…`, `rgba(…)`), police (`fontSize`, graisses), espacement, dimension, rayon ou ombre en valeur littérale dans les composants — tout passe par `mobile/src/constants/theme.ts` (`useTheme`, `ThemedText`, `ThemedView`, `Colors`, `Type`, `Spacing`, `Radii`, `FeedSurface`, `FeedTextPost`, etc.), thèmes clair et sombre.

## UI/UX & qualité du code — règles strictes

Ces règles complètent la règle **UI** ci-dessus et s'appliquent à toute modification visible ou comportementale.

**Instagram est l'application de référence** : avant de changer ou d'ajouter du code visible ou comportemental, se renseigner sur la façon dont Instagram gère la même interaction ou le même composant (recherche web, documentation, captures, comportement observé) et s'y conformer. Ne jamais inventer une interaction sans vérifier ce que fait Instagram ; si une divergence est justifiée, la signaler à l'utilisateur.

### 1. Interface professionnelle

- Produire des interfaces de qualité production, pas des prototypes génériques.
- Suivre les principes du design mobile moderne.
- Maintenir une cohérence visuelle dans toute l'application.
- Éviter les mises en page amateurs, la décoration inutile et les espacements incohérents.
- Chaque écran doit paraître fini et soigné.

### 2. Design system

- Centraliser les design tokens.
- Réutiliser les couleurs, la typographie, les espacements, les dimensions, les rayons et les ombres.
- **Ne jamais coder en dur** : ni couleur, ni taille de police, ni espacement, ni dimension, ni rayon, ni ombre en littéral dans un composant ou une feuille de styles. Si une valeur n'a pas de token, l'ajouter à `theme.ts` (constante nommée et documentée) plutôt que d'écrire la valeur en dur — y compris pour une valeur utilisée une seule fois.
- Ne jamais dupliquer inutilement des valeurs de design.
- Prendre en charge les thèmes clair et sombre de façon cohérente.

### 3. Performance

- Réduire les rendus inutiles des composants.
- Optimiser les listes, les images, la navigation et les animations.
- Ne pas exécuter d'opérations coûteuses sur le thread UI.
- N'utiliser la mémoïsation que lorsqu'elle apporte un gain mesurable.
- Éviter les dépendances inutiles et l'abstraction excessive.

### 4. Architecture

- Construire des composants réutilisables et maintenables.
- Séparer la logique métier de la présentation.
- Éviter la duplication de code.
- Garder des composants ciblés et de taille raisonnable.
- Respecter l'architecture existante (`src/app`, `features`, `lib`, `components`).

### 5. Qualité UX

- Implémenter les états de chargement, vide, erreur, succès et hors ligne.
- Fournir un retour visuel clair pour chaque interaction.
- Garantir une navigation fluide et des interactions intuitives.
- Prévenir les décalages de mise en page et les incohérences visuelles.

### 6. Accessibilité & responsive

- Prendre en charge différentes tailles d'écran.
- Respecter la mise à l'échelle système des polices lorsque c'est approprié.
- Maintenir un contraste suffisant.
- Fournir des libellés accessibles et des zones tactiles suffisamment grandes.

### 7. Validation

- Inspecter l'application réellement en cours d'exécution.
- Tester les interactions et la navigation réelles.
- Vérifier les débordements, les coupures et les défauts visuels.
- Lancer les vérifications de types, le lint et les tests pertinents.
- Ne jamais déclarer une fonctionnalité terminée sans l'avoir vérifiée.

### 8. Discipline de développement

- Inspecter le code existant avant toute modification.
- Éviter les réécritures inutiles.
- Préserver les fonctionnalités qui marchent.
- Ne jamais introduire de fausses données ni de placeholders codés en dur dans une fonctionnalité de production.
- Préférer des solutions simples, efficaces et maintenables à une complexité inutile.

## Pièges spécifiques

- **Machine aux ressources limitées** : ne jamais lancer `expo prebuild` ni build lourd localement. Si un build est nécessaire, `npm run build:android` dans Waydroid (déjà en marche sur la machine), ou demander à l'utilisateur de lancer un build EAS de son côté.
- `mobile/android/` et `mobile/ios/` sont **générés et ignorés par Git**. Ne jamais les éditer à la main. Après `app.json`, `plugins/` ou une dépendance native : `npx expo prebuild --platform android --no-install`, puis reconstruire l'APK. Les plugins `mobile/plugins/with*` injectent le service de notifications et `CallActionsReceiver`.
- **Drizzle** : modifier `schema.ts` → `npm run db:generate` → relire le SQL → committer la migration et `meta/_journal.json`. Ne jamais modifier une migration déjà appliquée. Les fichiers `.down.sql` sont manuels et ne sont pas exécutés automatiquement. `npm run db:migrate` applique les migrations versionnées (le démarrage de l'API les rejoue aussi).
- Une modification Rust impose de reconstruire les `.so` avec `bash crypto/scripts/build-android.sh` (NDK Android requis) et de committer les deux ABI. Une modification JS seule ne l'impose pas.
- Une modification de `crypto/` doit passer `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test --features jni` et le contrôle de licences.
- Le bundle web (`mobile/dist`) est servi par l'API si présent ; l'origine web doit figurer dans `CORS_ORIGINS`.
- En production : `npm run build` puis `npm run start:prod` (`dist/` est ignoré par Git). `NODE_ENV` autre que `development`/`test` supprime le renvoi des codes de réinitialisation.
- Le géocodage inverse appelle Nominatim. `setDefaultResultOrder('ipv4first')` dans `api/src/main.ts` est volontaire (réseaux où IPv6 est annoncé mais non routé) : ne pas le retirer.
- Les tests e2e utilisent une base dédiée `<nom>_test` sur le même serveur que `DATABASE_URL` (créée automatiquement au `globalSetup`) : ils ne touchent pas la base de développement. Les smokes utilisent `DATABASE_URL` et créent de vrais comptes/données ; ne jamais les pointer vers la production. Le rate limit n'est ignoré que si `NODE_ENV=test`.
- L'API utilise NodeNext : les imports relatifs TypeScript gardent le suffixe `.js`.
- `reactCompiler` est activé dans `app.json` : ne pas muter une valeur passée à un hook (règle `react-hooks/immutability`).
- Le lint mobile peut déjà échouer sur des fichiers non liés (`chats.tsx`, `swipeable-row.tsx`, compositeur…). Comparer au bruit existant et ne pas corriger hors sujet.
- Les tests mobiles Vitest ne montent pas de composants React Native ; l'UI se valide par `tsc`, `expo lint` et un test sur appareil.
- **Waydroid/appareil** : ne jamais piloter l'appareil (adb, taps, captures, uiautomator) sans l'accord explicite de l'utilisateur pour cette action. Préférer `tsc` + `expo lint` et signaler ce qui reste à vérifier manuellement.
- **Captures d'écran** : une capture servie à `look_at_image` est supprimée dans la même foulée. Ne jamais accumuler de PNG dans `tmp-shots/` : la mémoire de la machine est limitée et un dossier de captures oublié suffit à la saturer.

## Références

- `README.md` : démarrage et panorama des endpoints (peut avoir du retard sur le code).
- `docs/STICKERS.md` : packs de stickers. `docs/TRAVAIL-RESTANT.md` : backlog daté.
  `docs/PLAN-EDITEUR-VIDEO.md` : plan et étapes de l'éditeur vidéo façon Instagram
  (front-end d'abord, branchement back-end ensuite).
- En cas de doute, le code (schéma, controllers, `app.json`, scripts) prime sur la prose.
