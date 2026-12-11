import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { e2eDatabaseUrl, ensureE2eDatabase, resetE2eDatabase } from './e2e-database.js';

/**
 * Prépare la base e2e dédiée puis applique les migrations une fois, avant
 * toutes les suites. `DATABASE_URL` est déjà remplacé dans la config Vitest
 * pour les workers (base `<nom>_test`) ; ce setup crée cette base si besoin —
 * y compris en CI, où le service PostgreSQL ne crée que la base de dev — et y
 * applique les migrations. Chaque suite garde son propre `migrate()` : sur une
 * base déjà à jour, il ne fait plus rien.
 *
 * La base de test est d'abord réinitialisée (`resetE2eDatabase`) : les suites
 * partagent les mêmes tables et accumulent des comptes, publications et
 * signalements d'une exécution à l'autre. Sans remise à zéro, les files
 * triées « du plus ancien au plus récent » (modération) ou les scores injectés
 * (feed) finissent par repousser les données du run courant hors des premières
 * pages. Le garde-fou n'accepte que les bases en `_test`, une fois par
 * lancement de Vitest — jamais avant chaque spec.
 */
export default async function setup(): Promise<void> {
  const url = e2eDatabaseUrl();
  await ensureE2eDatabase(url);
  await resetE2eDatabase(url);
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    });
  } finally {
    await pool.end();
  }
}
