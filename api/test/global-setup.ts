import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { e2eDatabaseUrl, ensureE2eDatabase } from './e2e-database.js';

/**
 * Prépare la base e2e dédiée puis applique les migrations une fois, avant
 * toutes les suites. `DATABASE_URL` est déjà remplacé dans la config Vitest
 * pour les workers (base `<nom>_test`) ; ce setup crée cette base si besoin —
 * y compris en CI, où le service PostgreSQL ne crée que la base de dev — et y
 * applique les migrations. Chaque suite garde son propre `migrate()` : sur une
 * base déjà à jour, il ne fait plus rien.
 */
export default async function setup(): Promise<void> {
  const url = e2eDatabaseUrl();
  await ensureE2eDatabase(url);
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    });
  } finally {
    await pool.end();
  }
}
