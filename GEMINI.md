# GEMINI.md

Source unique des instructions du dépôt : `AGENTS.md`. Ne rien dupliquer ici.

Voir la section **« Délégation obligatoire — agents et skills »** de `AGENTS.md`
avant toute écriture de code : un agent de `.claude/agents/` et une ou plusieurs
skills de `.claude/skills/` doivent être chargés et annoncés, puis les
vérifications du projet lancées (`tsc`, `lint`, `tests`).

Rappel de routage :

| Tâche | Agent | Skills |
| --- | --- | --- |
| Mobile (écran, composant, jetons) | `ui-ux-designer` | `mobile-design`, `ui-design-system` |
| API NestJS (route, service, gateway) | `backend-architect` | `senior-backend`, `senior-architect` |
| Drizzle (schéma, migration, index) | `database-architect` | `senior-backend` |
| `crypto/` (Rust) | `rust-engineer` | — |
| Auth, E2EE, URLs signées | `security-auditor` | `senior-backend` |
| `admin/` et web | `frontend-developer` | `ui-design-system` |
| Avant tout commit | `code-reviewer` | — |
