import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'node:crypto';

/**
 * Sauvegarde de la base (D-05) : fonctions sans effet de bord, testées. Les scripts
 * `scripts/sauvegarder.ts` et `scripts/restaurer.ts` les utilisent. Une sauvegarde est un
 * `pg_dump` au format « custom » (déjà compressé), chiffré en AES-256-GCM.
 */

/** Début de chaque fichier chiffré : permet de reconnaître le format et sa version. */
const MAGIC = Buffer.from('BKP1');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/** Une sauvegarde de moins de 30 jours est toujours gardée (architecture, section 9). */
export const DEFAULT_RETENTION_DAYS = 30;
/** Même très ancien, on garde au moins les 3 dernières : une panne de sauvegarde ne doit rien effacer. */
export const MIN_KEPT = 3;

const DAY_MS = 86_400_000;

export class BackupError extends Error {}

/** `boutique-2026-12-03T08-30-00Z.dump.enc` : triable par ordre alphabétique = par date. */
export function backupFileName(now: Date, encrypted: boolean): string {
  const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-');
  return `boutique-${stamp}Z.dump${encrypted ? '.enc' : ''}`;
}

/** Est-ce un fichier créé par `sauvegarder` ? (jamais effacer autre chose) */
export function isBackupFile(name: string): boolean {
  return /^boutique-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.dump(\.enc)?$/.test(
    name,
  );
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, KEY_BYTES);
}

/** Chiffre : `BKP1` + sel + IV + texte chiffré + étiquette d'authentification. */
export function encryptBackup(data: Buffer, passphrase: string): Buffer {
  if (passphrase.length < 12) {
    throw new BackupError(
      'La phrase secrète doit faire 12 caractères au moins.',
    );
  }
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, body, cipher.getAuthTag()]);
}

/** Déchiffre ; une mauvaise phrase secrète ou un fichier abîmé est refusé, jamais lu de travers. */
export function decryptBackup(file: Buffer, passphrase: string): Buffer {
  const header = MAGIC.length + SALT_BYTES + IV_BYTES;
  if (
    file.length < header + TAG_BYTES ||
    !file.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new BackupError(
      'Ce fichier n’est pas une sauvegarde chiffrée de Boutik.',
    );
  }
  const salt = file.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
  const iv = file.subarray(MAGIC.length + SALT_BYTES, header);
  const tag = file.subarray(file.length - TAG_BYTES);
  const body = file.subarray(header, file.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      deriveKey(passphrase, salt),
      iv,
    );
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new BackupError(
      'Phrase secrète incorrecte, ou fichier de sauvegarde abîmé.',
    );
  }
}

/**
 * Les sauvegardes à effacer : plus vieilles que la durée de conservation, sans jamais descendre sous
 * les `MIN_KEPT` plus récentes. Les fichiers qui ne sont pas des sauvegardes ne sont jamais touchés.
 */
export function expiredBackups(
  files: readonly { name: string; modifiedAt: Date }[],
  now: Date,
  keepDays: number = DEFAULT_RETENTION_DAYS,
): string[] {
  const backups = files
    .filter((file) => isBackupFile(file.name))
    .sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime());
  return backups
    .slice(MIN_KEPT)
    .filter(
      (file) => now.getTime() - file.modifiedAt.getTime() > keepDays * DAY_MS,
    )
    .map((file) => file.name);
}

/** Les arguments de `pg_dump` : format « custom », sans propriétaires ni droits (la base cible a les siens). */
export function pgDumpArgs(url: string): string[] {
  return [
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    `--dbname=${url}`,
  ];
}

/** Les arguments de `pg_restore` : remet la base à l'état de la sauvegarde. */
export function pgRestoreArgs(url: string, overwrite: boolean): string[] {
  return [
    '--no-owner',
    '--no-privileges',
    ...(overwrite ? ['--clean', '--if-exists'] : []),
    `--dbname=${url}`,
  ];
}

/**
 * Dans un conteneur Docker, la base écoute sur `localhost:5432` : on réécrit l'adresse en gardant
 * l'utilisateur, le mot de passe et le nom de la base.
 */
export function insideContainerUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hostname = 'localhost';
  parsed.port = '5432';
  return parsed.toString();
}

/** Le nom de la base d'une adresse, pour l'afficher sans jamais montrer le mot de passe. */
export function describeDatabase(url: string): string {
  const parsed = new URL(url);
  return `${parsed.hostname}${parsed.port === '' ? '' : `:${parsed.port}`}${parsed.pathname}`;
}
