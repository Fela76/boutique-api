import { buildXlsx } from '../../../testing/build-xlsx';
import {
  IMPORT_MAX_ROWS,
  ImportFileError,
  parseImportFile,
} from './import-parser';

const csv = (text: string) => Buffer.from(text, 'utf8');
const BOM = String.fromCharCode(0xfeff);

describe('parseImportFile — CSV', () => {
  it('lit un CSV français : séparateur point-virgule, BOM, fins de ligne Windows', async () => {
    const rows = await parseImportFile(
      csv(
        `${BOM}Nom;Unité;Prix minimum;Code-barres\r\nSavon Lux;pièce;2500;6001234567890\r\nRiz;kg;12000;\r\n`,
      ),
    );

    expect(rows).toEqual([
      {
        line: 2,
        values: {
          nom: 'Savon Lux',
          unite: 'pièce',
          prixMin: '2500',
          codeBarres: '6001234567890',
        },
      },
      {
        line: 3,
        values: { nom: 'Riz', unite: 'kg', prixMin: '12000', codeBarres: '' },
      },
    ]);
  });

  it('détecte la virgule et la tabulation', async () => {
    const comma = await parseImportFile(
      csv('nom,unite,prix minimum\nEau,pièce,1000'),
    );
    const tab = await parseImportFile(
      csv('nom\tunite\tprix minimum\nEau\tpièce\t1000'),
    );

    expect(comma[0]?.values.nom).toBe('Eau');
    expect(tab[0]?.values.prixMin).toBe('1000');
  });

  it('garde un point-virgule entre guillemets dans une cellule', async () => {
    const rows = await parseImportFile(
      csv('Nom;Unité;Prix min\n"Savon; Lux";pièce;2500'),
    );

    expect(rows[0]?.values.nom).toBe('Savon; Lux');
  });

  it('saute les lignes vides en gardant les vrais numéros de ligne', async () => {
    const rows = await parseImportFile(
      csv('Nom;Unité;Prix min\n\nEau;pièce;1000\n;;\nRiz;kg;500\n'),
    );

    expect(rows.map((row) => row.line)).toEqual([3, 5]);
  });

  it('ignore les lignes vides au-dessus des titres', async () => {
    const rows = await parseImportFile(
      csv('\n\nNom;Unité;Prix min\nEau;pièce;1000'),
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.line).toBe(4);
  });

  it("n'exige pas toutes les colonnes : seules nom, unité et prix minimum sont obligatoires", async () => {
    const rows = await parseImportFile(
      csv('Nom;Unité;Prix min\nEau;pièce;1000'),
    );

    expect(rows[0]?.values).toEqual({
      nom: 'Eau',
      unite: 'pièce',
      prixMin: '1000',
    });
  });
});

describe('parseImportFile — Excel', () => {
  it('lit un .xlsx : nombres et textes', async () => {
    const xlsx = buildXlsx([
      ['Nom', 'Unité', 'Prix minimum', 'Code-barres'],
      ['Savon Lux', 'pièce', 2500, 6001234567890],
      ['Riz', 'kg', 12000, null],
    ]);

    const rows = await parseImportFile(xlsx);

    expect(rows).toEqual([
      {
        line: 2,
        values: {
          nom: 'Savon Lux',
          unite: 'pièce',
          prixMin: '2500',
          codeBarres: '6001234567890',
        },
      },
      {
        line: 3,
        values: { nom: 'Riz', unite: 'kg', prixMin: '12000', codeBarres: '' },
      },
    ]);
  });

  it('reconnaît un .xlsx à son contenu, quel que soit le nom du fichier', async () => {
    const rows = await parseImportFile(
      buildXlsx([
        ['Nom', 'Unité', 'Prix'],
        ['Eau', 'pièce', 1000],
      ]),
    );

    expect(rows).toHaveLength(1);
  });
});

describe('parseImportFile — fichiers refusés', () => {
  const failure = async (buffer: Buffer): Promise<string> => {
    try {
      await parseImportFile(buffer);
    } catch (error) {
      if (error instanceof ImportFileError) return error.message;
      throw error;
    }
    return '';
  };

  it('refuse un fichier vide', async () => {
    expect(await failure(Buffer.alloc(0))).toMatch(/vide/);
    expect(await failure(csv('\n\n  \n'))).toMatch(/vide/);
  });

  it('nomme les colonnes obligatoires manquantes', async () => {
    const message = await failure(csv('Nom;Catégorie\nEau;Boissons'));

    expect(message).toContain('« Unité »');
    expect(message).toContain('« Unité »');
    expect(message).not.toContain('« Nom »');
  });

  it('refuse l’ancien format .xls avec un conseil', async () => {
    const old = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

    expect(await failure(old)).toMatch(/\.xls.*\.xlsx/);
  });

  it('refuse un fichier binaire qui n’est pas un CSV', async () => {
    const binary = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3]);

    expect(await failure(binary)).toMatch(/CSV/);
  });

  it('refuse un .xlsx abîmé', async () => {
    const broken = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6]);

    expect(await failure(broken)).toMatch(/Excel illisible/);
  });

  it(`refuse plus de ${IMPORT_MAX_ROWS} lignes`, async () => {
    const lines = Array.from(
      { length: IMPORT_MAX_ROWS + 1 },
      (_, i) => `Produit ${i};pièce;100`,
    );

    expect(await failure(csv(['Nom;Unité;Prix', ...lines].join('\n')))).toMatch(
      /Trop de lignes/,
    );
  });
});
