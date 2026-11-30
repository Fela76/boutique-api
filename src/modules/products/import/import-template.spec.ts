import {
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_UNITS,
} from '../../../../prisma/default-data';
import { COLUMN_KEYS, mapHeaders } from './import-columns';
import { parseImportFile } from './import-parser';
import { validateRows } from './import-rows';
import { importTemplateCsv } from './import-template';

describe('importTemplateCsv', () => {
  const csv = importTemplateCsv();

  it('commence par la marque UTF-8 qu’Excel attend, avec des fins de ligne Windows', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('\r\n');
  });

  it('a un titre pour chacune des colonnes, séparés par des points-virgules', () => {
    const header = csv.slice(1).split('\r\n')[0] ?? '';

    expect(header.split(';')).toHaveLength(COLUMN_KEYS.length);
    expect(mapHeaders(header.split(';')).missing).toEqual([]);
  });

  it('se relit lui-même, et ses exemples sont acceptés avec les données par défaut de la boutique', async () => {
    const rows = await parseImportFile(Buffer.from(csv, 'utf8'));
    const { valid, errors } = validateRows(rows, {
      units: DEFAULT_UNITS.map((unit, index) => ({
        id: `u-${index}`,
        code: unit.code,
        nom: unit.nom,
        decimale: unit.decimale,
        actif: true,
      })),
      categories: DEFAULT_PRODUCT_CATEGORIES.map((nom, index) => ({
        id: `c-${index}`,
        nom,
        actif: true,
      })),
      usedBarcodes: new Map(),
    });

    expect(errors).toEqual([]);
    expect(valid).toHaveLength(2);
  });
});
