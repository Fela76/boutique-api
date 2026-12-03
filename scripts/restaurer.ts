/**
 * Restaure une sauvegarde dans une base. Ne touche JAMAIS à la base de production par défaut : la
 * base cible doit être donnée explicitement, et écraser une base qui contient déjà des données
 * demande `--ecraser`. Pour s'entraîner (restauration mensuelle), restaurer sur une branche Neon ou
 * une base locale vide.
 *
 *   BACKUP_PASSPHRASE="…" npm run restaurer -- --fichier ./sauvegardes/boutique-….dump.enc \
 *     --vers "postgresql://…/base_de_test"
 *
 * Options : `--conteneur nom` (pg_restore dans un conteneur Docker), `--ecraser`.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  BackupError,
  decryptBackup,
  describeDatabase,
  insideContainerUrl,
  pgRestoreArgs,
} from '../src/ops/backup';

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

function fail(message: string): never {
  console.error(`Restauration ÉCHOUÉE : ${message}`);
  process.exit(1);
}

function main(): void {
  const file = option('fichier');
  const target = option('vers');
  if (file === undefined || target === undefined) {
    fail(
      'indiquez --fichier <sauvegarde> et --vers <adresse de la base à remplir>.',
    );
  }
  const overwrite = process.argv.includes('--ecraser');
  const container = option('conteneur');
  const raw = readFileSync(file);
  const data = file.endsWith('.enc')
    ? decryptBackup(raw, process.env['BACKUP_PASSPHRASE'] ?? '')
    : raw;

  const url = container === undefined ? target : insideContainerUrl(target);
  const result =
    container === undefined
      ? spawnSync('pg_restore', pgRestoreArgs(url, overwrite), {
          input: data,
          maxBuffer: 2 ** 28,
        })
      : spawnSync(
          'docker',
          [
            'exec',
            '-i',
            container,
            'pg_restore',
            ...pgRestoreArgs(url, overwrite),
          ],
          {
            input: data,
            maxBuffer: 2 ** 28,
          },
        );
  if (result.error !== undefined) {
    fail(
      `impossible de lancer pg_restore (${result.error.message}). Est-il installé ?`,
    );
  }
  if (result.status !== 0) {
    fail(
      `pg_restore a répondu : ${result.stderr.toString().trim() || 'rien'}\n` +
        (overwrite
          ? ''
          : 'La base contient peut-être déjà des données : ajoutez --ecraser en connaissance de cause.'),
    );
  }
  console.warn(`Restauration faite dans ${describeDatabase(target)}.`);
}

try {
  main();
} catch (error) {
  fail(error instanceof BackupError ? error.message : String(error));
}
