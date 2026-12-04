import { Client } from 'pg';

const DEFAULT_URL = 'postgresql://mbolochat:mbolochat@localhost:5432/mbolochat';

/**
 * Suffixe obligatoire du nom de base pour toute opération destructive des
 * tests e2e. Une base de développement ou de production ne peut pas le porter
 * par convention : le garde-fou refuse tout le reste avant de se connecter.
 */
export const E2E_DATABASE_SUFFIX = '_test';

/**
 * Valide qu'une URL PostgreSQL désigne bien une base de test dédiée, et
 * renvoie son nom décodé. Fonction pure : aucun accès réseau, aucun effet de
 * bord — c'est le garde-fou que les tests unitaires exercent.
 *
 * Refusés : URL invalide, URL sans nom de base, et tout nom ne se terminant
 * pas exactement par `_test` (dont `mbolochat`, `postgres`, ou un leurre du
 * type `mbolochat_test_backup`).
 */
export function assertE2eDatabaseUrl(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    // Ne pas inclure rawUrl dans le message : il peut contenir le mot de passe PostgreSQL.
    throw new Error('URL de base invalide pour les tests e2e.');
  }
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!name) {
    throw new Error('URL de base sans nom de base pour les tests e2e.');
  }
  if (!name.endsWith(E2E_DATABASE_SUFFIX)) {
    throw new Error(
      `Refus de réinitialiser « ${name} » : les tests e2e n'acceptent qu'une base dont le nom se termine par « ${E2E_DATABASE_SUFFIX} ».`,
    );
  }
  return name;
}

/**
 * URL de la base utilisée par les tests e2e, toujours distincte de la base de
 * développement : on ajoute `_test` au nom de `DATABASE_URL` (si ce n'est déjà
 * le suffixe). Même serveur, mêmes identifiants — la base est créée au
 * `globalSetup` si elle n'existe pas.
 */
export function e2eDatabaseUrl(): string {
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_URL);
  const name = decodeURIComponent(url.pathname.slice(1)) || 'mbolochat';
  url.pathname = `/${name.endsWith(E2E_DATABASE_SUFFIX) ? name : `${name}${E2E_DATABASE_SUFFIX}`}`;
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

/**
 * Vide intégralement la base de test : `DROP SCHEMA public CASCADE` supprime
 * toutes les tables et données accumulées par les exécutions précédentes, et
 * `DROP SCHEMA drizzle CASCADE` retire le journal des migrations pour que
 * `migrate()` les rejoue intégralement. Les droits du schéma `public` sont
 * recréés pour rester compatibles avec les versions de PostgreSQL qui
 * n'accordent plus `CREATE` à `PUBLIC` par défaut (15+).
 *
 * Le garde-fou `assertE2eDatabaseUrl` s'exécute **avant** toute connexion :
 * une base ne finissant pas par `_test` est refusée sans qu'aucune instruction
 * destructive ne parte. Jamais de `DROP DATABASE` : la base et son contenu
 * sont conservés, seul le schéma est reconstruit.
 */
export async function resetE2eDatabase(url: string): Promise<void> {
  assertE2eDatabaseUrl(url);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('drop schema public cascade');
    await client.query('drop schema if exists drizzle cascade');
    await client.query('create schema public');
    await client.query('grant all on schema public to public');
  } finally {
    await client.end();
  }
}
