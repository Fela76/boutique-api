/**
 * Sauvegarde la base : `pg_dump`, puis chiffrement, puis nettoyage des vieilles sauvegardes.
 *
 *   BACKUP_PASSPHRASE="phrase secrète d'au moins 12 caractères" \
 *   BACKUP_DATABASE_URL="postgresql://…(adresse DIRECTE Neon, sans -pooler)" \
 *   npm run sauvegarder -- --dossier ./sauvegardes --conserver 30
 *
 * Options : `--conteneur nom` lance `pg_dump` dans un conteneur Docker (utile en local),
 * `--sans-chiffrement` écrit la sauvegarde en clair (jamais en production).
 * Code de sortie 0 : sauvegarde faite. Autre : elle a échoué, il faut s'en inquiéter.
 */
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  backupFileName,
  BackupError,
  DEFAULT_RETENTION_DAYS,
  describeDatabase,
  encryptBackup,
  expiredBackups,
  insideContainerUrl,
  pgDumpArgs,
} from '../src/ops/backup';

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function fail(message: string): never {
  console.error(`Sauvegarde ÉCHOUÉE : ${message}`);
  process.exit(1);
}

/** Lance `pg_dump` (sur cette machine ou dans un conteneur) et rend la sauvegarde brute. */
function runDump(url: string, container: string | undefined): Buffer {
  const result =
    container === undefined
      ? spawnSync('pg_dump', pgDumpArgs(url), { maxBuffer: 2 ** 31 - 1 })
      : spawnSync(
          'docker',
          [
            'exec',
            container,
            'pg_dump',
            ...pgDumpArgs(insideContainerUrl(url)),
          ],
          { maxBuffer: 2 ** 31 - 1 },
        );
  if (result.error !== undefined) {
    fail(
      `impossible de lancer pg_dump (${result.error.message}). Est-il installé ?`,
    );
  }
  if (result.status !== 0 || result.stdout.length === 0) {
    fail(`pg_dump a répondu : ${result.stderr.toString().trim() || 'rien'}`);
  }
  return result.stdout;
}

/** Écrit la sauvegarde puis efface les trop vieilles ; rend le nombre de fichiers effacés. */
function store(
  folder: string,
  name: string,
  content: Buffer,
  keepDays: number,
): number {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), content, { mode: 0o600 });
  const files = readdirSync(folder).map((file) => ({
    name: file,
    modifiedAt: statSync(join(folder, file)).mtime,
  }));
  const expired = expiredBackups(files, new Date(), keepDays);
  for (const old of expired) unlinkSync(join(folder, old));
  return expired.length;
}

function main(): void {
  const url = process.env['BACKUP_DATABASE_URL'] ?? process.env['DIRECT_URL'];
  if (url === undefined || url === '') {
    fail('indiquez BACKUP_DATABASE_URL (adresse directe de la base).');
  }
  const encrypt = !process.argv.includes('--sans-chiffrement');
  const passphrase = process.env['BACKUP_PASSPHRASE'] ?? '';
  if (encrypt && passphrase === '') {
    fail(
      'indiquez BACKUP_PASSPHRASE (ou --sans-chiffrement pour un essai local).',
    );
  }
  const folder = option('dossier') ?? './sauvegardes';

  const dump = runDump(url, option('conteneur'));
  const content = encrypt ? encryptBackup(dump, passphrase) : dump;
  const name = backupFileName(new Date(), encrypt);
  const removed = store(
    folder,
    name,
    content,
    Number(option('conserver') ?? DEFAULT_RETENTION_DAYS),
  );

  console.warn(
    `Sauvegarde faite : ${join(folder, name)} (${Math.round(content.length / 1024)} Ko) depuis ${describeDatabase(url)}. ${removed} ancienne(s) supprimée(s).`,
  );
}

try {
  main();
} catch (error) {
  fail(error instanceof BackupError ? error.message : String(error));
}
