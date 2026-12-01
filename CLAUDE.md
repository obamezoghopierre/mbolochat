# CLAUDE.md

Source unique des instructions du dépôt : `AGENTS.md`. Ne rien dupliquer ici —
toute règle ajoutée doit vivre dans `AGENTS.md` pour rester valable pour les
autres agents de codage (Codex, OpenCode, Gemini CLI, free-pi).

@AGENTS.md

## Rappel immédiat — délégation obligatoire

Les 7 sous-agents et les 5 skills installés dans `.claude/` sont **obligatoires**
avant toute écriture de code :

| Tâche | Agent | Skills |
| --- | --- | --- |
| Écran ou composant mobile | `ui-ux-designer` | `mobile-design`, `ui-design-system` |
| Jetons, thème, contrastes | `ui-ux-designer` | `ui-design-system`, `mobile-design` |
| Route, service, gateway NestJS | `backend-architect` | `senior-backend`, `senior-architect` |
| Schéma Drizzle, migration, index | `database-architect` | `senior-backend` |
| `crypto/` (Rust, FFI) | `rust-engineer` | — |
| Auth, autorisation, E2EE, URLs signées | `security-auditor` | `senior-backend` |
| `admin/` et bundle web | `frontend-developer` | `ui-design-system` |
| Avant tout commit | `code-reviewer` | — |

Charger le rôle avec `Read` sur `.claude/agents/<agent>.md` **et**
`.claude/skills/<skill>/SKILL.md` avant le premier `Edit`/`Write`, puis
l'annoncer : `Agent : <agent> · Skill : <skill>`.

La section « Délégation obligatoire » de `AGENTS.md` fait foi, y compris pour
l'ordre de priorité en cas de conflit.
