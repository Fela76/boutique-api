import { parse } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';
import { COLUMN_TITLES, mapHeaders, type ColumnKey } from './import-columns';

export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

/** Le fichier lui-même est inutilisable : message destiné à l'utilisateur. */
export class ImportFileError extends Error {}

/** Une ligne de données du fichier, avec son numéro tel qu'on le voit dans le tableur. */
export interface RawRow {
  line: number;
  values: Partial<Record<ColumnKey, string>>;
}

type Table = string[][];

const ZIP_SIGNATURE = [0x50, 0x4b];
const OLD_EXCEL_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0];

function startsWith(buffer: Buffer, signature: readonly number[]): boolean {
  return signature.every((byte, index) => buffer[index] === byte);
}

/** `;` (Excel en français), `,` ou tabulation : celui qui revient le plus dans la première ligne. */
function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const counts = [';', ',', '\t'].map(
    (delimiter) => [delimiter, first.split(delimiter).length - 1] as const,
  );
  const best = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return best[1] > 0 ? best[0] : ';';
}

function readCsv(buffer: Buffer): Table {
  const text = buffer.toString('utf8');
  if (text.includes(String.fromCharCode(0))) {
    throw new ImportFileError(
      "Ce fichier n'est pas un CSV lisible. Enregistrez-le en CSV (UTF-8) ou en .xlsx.",
    );
  }
  try {
    const parsed: unknown = parse(text, {
      bom: true,
      delimiter: detectDelimiter(text),
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: false,
      trim: true,
    });
    if (!Array.isArray(parsed)) return [];
    return parsed.map((row: unknown) =>
      Array.isArray(row) ? row.map((cell: unknown) => String(cell)) : [],
    );
  } catch {
    throw new ImportFileError(
      'Fichier CSV illisible : vérifiez les guillemets et les séparateurs.',
    );
  }
}

/** Une cellule Excel en texte : un nombre sans notation scientifique, une date en AAAA-MM-JJ. */
function cellToText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === 'number') return String(cell);
  if (typeof cell === 'string') return cell.trim();
  return '';
}

async function readXlsx(buffer: Buffer): Promise<Table> {
  try {
    const sheet = await readSheet(buffer);
    return sheet.map((row) => row.map(cellToText));
  } catch {
    throw new ImportFileError(
      'Fichier Excel illisible. Enregistrez-le au format .xlsx ou en CSV.',
    );
  }
}

async function readTable(buffer: Buffer): Promise<Table> {
  if (buffer.length === 0) {
    throw new ImportFileError('Le fichier est vide.');
  }
  if (startsWith(buffer, OLD_EXCEL_SIGNATURE)) {
    throw new ImportFileError(
      'Ancien format Excel (.xls) non pris en charge : enregistrez le fichier en .xlsx ou en CSV.',
    );
  }
  return startsWith(buffer, ZIP_SIGNATURE) ? readXlsx(buffer) : readCsv(buffer);
}

const isBlankRow = (row: readonly string[]): boolean =>
  row.every((cell) => cell.trim() === '');

/**
 * Lit un fichier CSV ou .xlsx (reconnu à son contenu, pas à son nom) et renvoie
 * ses lignes de données. La première ligne non vide donne les titres des colonnes.
 */
export async function parseImportFile(buffer: Buffer): Promise<RawRow[]> {
  const table = await readTable(buffer);
  const headerAt = table.findIndex((row) => !isBlankRow(row));
  const header = table[headerAt];
  if (header === undefined) {
    throw new ImportFileError('Le fichier est vide.');
  }
  const { index, missing } = mapHeaders(header);
  if (missing.length > 0) {
    const titles = missing.map((key) => `« ${COLUMN_TITLES[key]} »`).join(', ');
    throw new ImportFileError(
      `Colonne obligatoire manquante : ${titles}. Téléchargez le modèle pour voir les colonnes attendues.`,
    );
  }

  const rows: RawRow[] = [];
  table.slice(headerAt + 1).forEach((cells, offset) => {
    if (isBlankRow(cells)) return;
    const values: Partial<Record<ColumnKey, string>> = {};
    for (const [key, position] of Object.entries(index) as [
      ColumnKey,
      number,
    ][]) {
      values[key] = (cells[position] ?? '').trim();
    }
    rows.push({ line: headerAt + offset + 2, values });
  });
  if (rows.length > IMPORT_MAX_ROWS) {
    throw new ImportFileError(
      `Trop de lignes : ${rows.length}. Importez ${IMPORT_MAX_ROWS} produits au plus à la fois.`,
    );
  }
  return rows;
}
