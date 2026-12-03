import {
  backupFileName,
  BackupError,
  decryptBackup,
  describeDatabase,
  encryptBackup,
  expiredBackups,
  insideContainerUrl,
  isBackupFile,
  MIN_KEPT,
  pgDumpArgs,
  pgRestoreArgs,
} from './backup';

const day = 86_400_000;
const now = new Date('2026-12-03T08:30:00.000Z');
const file = (name: string, daysAgo: number) => ({
  name,
  modifiedAt: new Date(now.getTime() - daysAgo * day),
});

describe('noms de sauvegardes', () => {
  it('le nom porte la date et l’heure, et se trie dans l’ordre du temps', () => {
    expect(backupFileName(now, true)).toBe(
      'boutique-2026-12-03T08-30-00Z.dump.enc',
    );
    expect(backupFileName(now, false)).toBe(
      'boutique-2026-12-03T08-30-00Z.dump',
    );
    expect(
      backupFileName(new Date('2026-12-04T00:00:00.000Z'), true) >
        backupFileName(now, true),
    ).toBe(true);
  });

  it('reconnaît ses propres fichiers, et seulement eux', () => {
    expect(isBackupFile('boutique-2026-12-03T08-30-00Z.dump.enc')).toBe(true);
    expect(isBackupFile('boutique-2026-12-03T08-30-00Z.dump')).toBe(true);
    for (const other of [
      'notes.txt',
      'boutique.dump',
      '../boutique-2026-12-03T08-30-00Z.dump',
      'boutique-2026-12-03.dump.enc',
    ]) {
      expect(isBackupFile(other)).toBe(false);
    }
  });
});

describe('chiffrement', () => {
  const secret = 'phrase-secrete-longue';
  const data = Buffer.from(
    'CREATE TABLE ventes (...); -- données de la boutique',
  );

  it('déchiffre ce qu’il a chiffré, et le fichier ne contient rien de lisible', () => {
    const encrypted = encryptBackup(data, secret);

    expect(encrypted.includes(Buffer.from('ventes'))).toBe(false);
    expect(encrypted.subarray(0, 4).toString()).toBe('BKP1');
    expect(decryptBackup(encrypted, secret).equals(data)).toBe(true);
  });

  it('deux chiffrements du même contenu ne donnent jamais le même fichier', () => {
    expect(
      encryptBackup(data, secret).equals(encryptBackup(data, secret)),
    ).toBe(false);
  });

  it('une mauvaise phrase secrète est refusée', () => {
    const encrypted = encryptBackup(data, secret);

    expect(() => decryptBackup(encrypted, 'une-autre-phrase-longue')).toThrow(
      BackupError,
    );
  });

  it('un fichier modifié est refusé : jamais restauré de travers', () => {
    const encrypted = encryptBackup(data, secret);
    encrypted[encrypted.length - 20] =
      (encrypted[encrypted.length - 20] ?? 0) ^ 0xff;

    expect(() => decryptBackup(encrypted, secret)).toThrow(BackupError);
  });

  it('un fichier qui n’est pas une sauvegarde est refusé clairement', () => {
    expect(() =>
      decryptBackup(Buffer.from('n importe quoi, trop court'), secret),
    ).toThrow(/pas une sauvegarde chiffrée/);
  });

  it('une phrase secrète trop courte est refusée', () => {
    expect(() => encryptBackup(data, 'court')).toThrow(/12 caractères/);
  });
});

describe('conservation (30 jours)', () => {
  it('efface ce qui a plus de 30 jours, garde le reste', () => {
    const files = [
      file('boutique-2026-12-03T08-00-00Z.dump.enc', 0),
      file('boutique-2026-12-02T08-00-00Z.dump.enc', 1),
      file('boutique-2026-12-01T08-00-00Z.dump.enc', 2),
      file('boutique-2026-11-20T08-00-00Z.dump.enc', 13),
      file('boutique-2026-10-01T08-00-00Z.dump.enc', 63),
      file('boutique-2026-09-01T08-00-00Z.dump.enc', 93),
    ];

    expect(expiredBackups(files, now)).toEqual([
      'boutique-2026-10-01T08-00-00Z.dump.enc',
      'boutique-2026-09-01T08-00-00Z.dump.enc',
    ]);
  });

  it('si les sauvegardes s’arrêtent, on garde toujours les 3 dernières, même très vieilles', () => {
    const files = [
      file('boutique-2026-06-03T08-00-00Z.dump.enc', 183),
      file('boutique-2026-06-02T08-00-00Z.dump.enc', 184),
      file('boutique-2026-06-01T08-00-00Z.dump.enc', 185),
      file('boutique-2026-05-31T08-00-00Z.dump.enc', 186),
    ];

    const expired = expiredBackups(files, now);

    expect(expired).toEqual(['boutique-2026-05-31T08-00-00Z.dump.enc']);
    expect(files.length - expired.length).toBe(MIN_KEPT);
  });

  it('ne touche jamais à un fichier qui n’est pas une sauvegarde', () => {
    const files = [
      file('notes.txt', 400),
      file('boutique-2020-01-01T00-00-00Z.dump', 2_000),
    ];

    expect(expiredBackups(files, now)).toEqual([]);
  });

  it('la durée de conservation se règle', () => {
    const files = [
      file('boutique-2026-12-03T08-00-00Z.dump', 0),
      file('boutique-2026-12-02T08-00-00Z.dump', 1),
      file('boutique-2026-12-01T08-00-00Z.dump', 2),
      file('boutique-2026-11-26T08-00-00Z.dump', 7),
    ];

    expect(expiredBackups(files, now, 5)).toEqual([
      'boutique-2026-11-26T08-00-00Z.dump',
    ]);
  });
});

describe('commandes PostgreSQL', () => {
  it('pg_dump : format custom, sans propriétaires ni droits', () => {
    expect(pgDumpArgs('postgresql://u:p@h/db')).toEqual([
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '--dbname=postgresql://u:p@h/db',
    ]);
  });

  it('pg_restore : « écraser » ajoute --clean --if-exists, sinon la base doit être vide', () => {
    expect(pgRestoreArgs('postgresql://u:p@h/db', true)).toContain('--clean');
    expect(pgRestoreArgs('postgresql://u:p@h/db', false)).not.toContain(
      '--clean',
    );
  });

  it('dans un conteneur, l’adresse devient localhost:5432 en gardant l’utilisateur et la base', () => {
    expect(
      insideContainerUrl(
        'postgresql://boutique:secret@localhost:55432/boutique',
      ),
    ).toBe('postgresql://boutique:secret@localhost:5432/boutique');
  });

  it('la description de la base ne montre jamais le mot de passe', () => {
    const text = describeDatabase(
      'postgresql://boutique:secret@ep-cool-123.neon.tech/prod',
    );

    expect(text).toBe('ep-cool-123.neon.tech/prod');
    expect(text).not.toContain('secret');
  });
});
