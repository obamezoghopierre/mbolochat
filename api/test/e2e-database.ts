import { Client } from 'pg';

const DEFAULT_URL = 'postgresql://mbolochat:mbolochat@localhost:5432/mbolochat';

/**
 * URL de la base utilisée par les tests e2e, toujours distincte de la base de
 * développement : on ajoute `_test` au nom de `DATABASE_URL` (si ce n'est déjà
 * le suffixe). Même serveur, mêmes identifiants — la base est créée au
 * `globalSetup` si elle n'existe pas.
 */
export function e2eDatabaseUrl(): string {
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_URL);
  const name = decodeURIComponent(url.pathname.slice(1)) || 'mbolochat';
  url.pathname = `/${name.endsWith('_test') ? name : `${name}_test`}`;
  return url.toString();
}

/** Nom de la base e2e, décodé depuis son URL. */
function e2eDatabaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/** URL de la base d'administration `postgres`, sur le même serveur. */
function maintenanceUrl(url: string): string {
  const maintenance = new URL(url);
  maintenance.pathname = '/postgres';
  return maintenance.toString();
}

function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * Crée la base e2e si elle n'existe pas. Nécessaire en CI : le service
 * PostgreSQL n'y crée que la base de développement, et les suites e2e ne
 * doivent jamais écrire dedans.
 */
export async function ensureE2eDatabase(url: string): Promise<void> {
  const name = e2eDatabaseName(url);
  const admin = new Client({ connectionString: maintenanceUrl(url) });
  await admin.connect();
  try {
    const { rows } = await admin.query<{ present: boolean }>(
      'select exists(select 1 from pg_database where datname = $1) as present',
      [name],
    );
    if (!rows[0]?.present) {
      await admin.query(`create database ${quoteIdentifier(name)}`);
    }
  } finally {
    await admin.end();
  }
}
