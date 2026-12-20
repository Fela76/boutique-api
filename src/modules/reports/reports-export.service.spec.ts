import { readSheet } from 'read-excel-file/node';
import type { AuthenticatedUser } from '../../types/auth';
import { buildReportPdf, formatCell } from './export/report-pdf';
import { buildReportXlsx } from './export/report-xlsx';
import type { ReportDocument } from './export/report-document';
import { ReportsExportService } from './reports-export.service';
import type { IReportsRepository } from './repositories/reports-repository.interface';
import type { ReportsService } from './reports.service';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;
const now = new Date('2026-12-15T14:30:00.000Z');

const reports = {
  sales: () =>
    Promise.resolve({
      from: '2026-12-01',
      to: '2026-12-15',
      nombre: 3,
      total: 30_000,
      encaisse: 29_000,
      credit: 6_000,
      remises: 1_000,
      marge: 11_000,
      parMoyen: [{ moyen: 'ORANGE_MONEY', montant: 20_000 }],
      parVendeur: [
        { vendeurId: 'u2', vendeur: 'Aminata', nombre: 3, total: 30_000 },
      ],
      parTarif: [
        { tarif: 'DETAIL', ventes: 2, montant: 20_000 },
        { tarif: 'GROS', ventes: 1, montant: 10_000 },
      ],
      parJour: [{ date: '2026-12-15', nombre: 3, total: 30_000 }],
    }),
  prices: () =>
    Promise.resolve({
      lignes: [
        {
          productId: 'p1',
          nom: 'Savon Lux',
          libelle: 'pièce',
          tarif: 'GROS',
          vendeurId: 'u2',
          vendeur: 'Aminata',
          quantite: 12,
          prixMoyen: 2_400,
          prixBas: 2_200,
          prixHaut: 2_500,
          ecartMoyen: null,
        },
      ],
    }),
  topProducts: () =>
    Promise.resolve({
      par: 'montant',
      produits: [
        { productId: 'p1', nom: 'Savon Lux', quantite: 12.5, montant: 30_000 },
      ],
    }),
  stockReport: () =>
    Promise.resolve({
      valeur: 900_000,
      produits: 50,
      pertes: [
        {
          motif: 'PRODUIT_ENDOMMAGE',
          mouvements: 2,
          quantite: 3,
          valeur: 4_500,
        },
      ],
      totalPertes: 4_500,
      jours: 30,
      dorment: [
        {
          productId: 'p9',
          nom: 'Vieux stock',
          stock: 40,
          valeur: 80_000,
          derniereVente: null,
        },
      ],
    }),
  expensesReport: () =>
    Promise.resolve({
      total: 280_000,
      nombre: 3,
      parCategorie: [
        { categoryId: 'k1', categorie: 'Loyer', total: 250_000, nombre: 2 },
      ],
    }),
  debts: () =>
    Promise.resolve({
      totalDette: 50_000,
      avecDette: 2,
      clients: [
        {
          id: 'c1',
          nom: 'Mariam Camara',
          telephone: '622 11 22 33',
          dette: 30_000,
        },
      ],
    }),
} as unknown as ReportsService;

const repository = {
  shopName: () => Promise.resolve('Chez Fodé'),
} as unknown as IReportsRepository;
const service = new ReportsExportService(repository, reports);

/** Toutes les cellules d'un classeur, ligne par ligne, en texte. */
async function cells(buffer: Buffer): Promise<string[][]> {
  const sheet = await readSheet(buffer);
  return sheet.map((row) => {
    const texts = row.map((cell) => (cell === null ? '' : String(cell)));
    // Excel complète chaque ligne à la largeur du tableau : on retire les cases vides de fin.
    while (texts.length > 0 && texts[texts.length - 1] === '') texts.pop();
    return texts;
  });
}

describe('ReportsExportService', () => {
  it('ventes en Excel : en-tête de la boutique, période, chiffres clés, tableaux, montants en nombres', async () => {
    const file = await service.export(
      'ventes',
      admin,
      { from: '2026-12-01', to: '2026-12-15' },
      'xlsx',
      now,
    );

    expect(file.type).toContain('spreadsheetml.sheet');
    expect(file.filename).toBe('rapport-ventes-2026-12-01_2026-12-15.xlsx');
    const rows = await cells(file.content);
    const flat = rows.map((r) => r.join('|'));
    expect(flat[0]).toBe('Chez Fodé');
    expect(flat[1]).toBe('Rapport des ventes');
    expect(flat[2]).toBe('Du 01/12/2026 au 15/12/2026');
    expect(flat[3]).toContain('Exporté le 2026-12-15 14:30');
    expect(flat).toContain('Total des ventes|30000');
    expect(flat).toContain('Vendu à crédit|6000');
    expect(flat).toContain('Orange Money|20000');
    expect(flat).toContain('Aminata|3|30000');
    expect(flat).toContain('15/12/2026|3|30000');
    expect(flat).toContain('Savon Lux|12.5|30000');
  });

  it('un vrai PDF A4 pour chaque rapport', async () => {
    for (const kind of [
      'ventes',
      'meilleures-ventes',
      'stock',
      'depenses',
      'dettes',
    ] as const) {
      const file = await service.export(kind, admin, {}, 'pdf', now);

      expect(file.type).toBe('application/pdf');
      expect(file.content.subarray(0, 5).toString()).toBe('%PDF-');
      expect(file.filename).toMatch(/^rapport-.+\.pdf$/);
    }
  });

  it('stock : pertes avec leur total, produits qui dorment (« Jamais vendu »)', async () => {
    const file = await service.export('stock', admin, {}, 'xlsx', now);

    const flat = (await cells(file.content)).map((r) => r.join('|'));
    expect(flat).toContain('Valeur du stock (au coût de revient)|900000');
    expect(flat).toContain('Produit endommagé|2|3|4500');
    expect(flat).toContain('Total|||4500');
    expect(flat).toContain('Vieux stock|40|80000|Jamais vendu');
  });

  it('dépenses : total par catégorie et ligne de total', async () => {
    const file = await service.export(
      'depenses',
      admin,
      { from: '2026-12-01', to: '2026-12-15' },
      'xlsx',
      now,
    );

    const flat = (await cells(file.content)).map((r) => r.join('|'));
    expect(flat).toContain('Loyer|2|250000');
    expect(flat).toContain('Total|3|280000');
  });

  it('dettes : pas de période, nommé par la date du jour, clients avec téléphone', async () => {
    const file = await service.export('dettes', admin, {}, 'xlsx', now);

    expect(file.filename).toBe('rapport-dettes-2026-12-15.xlsx');
    const flat = (await cells(file.content)).map((r) => r.join('|'));
    expect(flat[0]).toBe('Chez Fodé');
    expect(flat.some((l) => l.startsWith('Du '))).toBe(false);
    expect(flat).toContain('Mariam Camara|622 11 22 33|30000');
  });

  it('meilleures ventes : le classement demandé est dans le titre', async () => {
    const file = await service.export(
      'meilleures-ventes',
      admin,
      { par: 'montant' },
      'xlsx',
      now,
    );

    expect((await cells(file.content)).map((r) => r[0])).toContain(
      'Meilleures ventes (classées par montant)',
    );
  });
});

describe('rendus', () => {
  const document: ReportDocument = {
    title: 'Essai',
    shop: 'Boutique',
    period: null,
    generatedAt: now,
    figures: [{ label: 'Total', value: 12_000, kind: 'money' }],
    sections: [
      {
        title: 'Vide',
        columns: [{ header: 'A', kind: 'text' }],
        rows: [],
        empty: 'Rien du tout.',
      },
      {
        title: 'Beaucoup',
        columns: [
          { header: 'Nom', kind: 'text' },
          { header: 'Montant', kind: 'money' },
        ],
        rows: Array.from({ length: 120 }, (_, i) => [`Ligne ${i}`, i * 1_000]),
        empty: '',
      },
    ],
  };

  it('une section vide dit « Rien du tout. » et un long tableau passe sur plusieurs pages sans erreur', async () => {
    const pdf = await buildReportPdf(document);
    const text = pdf.toString('latin1');

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
    const xlsx = (await cells(await buildReportXlsx(document))).map((r) =>
      r.join('|'),
    );
    expect(xlsx).toContain('Rien du tout.');
    expect(xlsx).toContain('Ligne 119|119000');
  });

  it('les montants du PDF : « 12 000 GNF » avec espace insécable, nombres avec séparateur', () => {
    expect(formatCell(12_000, 'money')).toBe('12\u00a0000\u00a0GNF');
    expect(formatCell(1_234_567, 'number')).toBe('1\u00a0234\u00a0567');
    expect(formatCell(null, 'money')).toBe('');
    expect(formatCell('Texte', 'money')).toBe('Texte');
  });
});
