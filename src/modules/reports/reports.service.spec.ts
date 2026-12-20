import { BadRequestException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import type { CustomersService } from '../customers/customers.service';
import type { ExpensesService } from '../expenses/expenses.service';
import type { StockService } from '../stock/stock.service';
import type {
  IReportsRepository,
  Range,
} from './repositories/reports-repository.interface';
import { ReportsController } from './reports.controller';
import { ReportsService, resolvePeriod } from './reports.service';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;
const now = new Date('2026-12-15T14:30:00.000Z');

describe('resolvePeriod', () => {
  it('sans dates : ce mois, du 1er à aujourd’hui, en jours entiers', () => {
    const { from, to, range } = resolvePeriod({}, now);

    expect(from).toBe('2026-12-01');
    expect(to).toBe('2026-12-15');
    expect(range.from.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(range.to.toISOString()).toBe('2026-12-15T23:59:59.999Z');
  });

  it('des dates choisies sont gardées', () => {
    expect(
      resolvePeriod({ from: '2026-11-01', to: '2026-11-30' }, now),
    ).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('une période à l’envers est refusée', () => {
    expect(() =>
      resolvePeriod({ from: '2026-12-10', to: '2026-12-01' }, now),
    ).toThrow(BadRequestException);
  });
});

class FakeRepository implements IReportsRepository {
  practicedPrices() {
    return Promise.resolve([]);
  }

  ranges: Range[] = [];
  shopName() {
    return Promise.resolve('Chez Fodé');
  }
  salesFigures(_b: string, range: Range) {
    this.ranges.push(range);
    return Promise.resolve({
      nombre: 3,
      total: 30_000n,
      regle: 24_000n,
      credit: 6_000n,
      remises: 1_000n,
      margeLignes: 12_000n,
    });
  }
  repayments() {
    return Promise.resolve(5_000n);
  }
  expensesTotal() {
    return Promise.resolve(2_000n);
  }
  recentSales() {
    return Promise.resolve([
      {
        id: 's1',
        numero: 'W-000003',
        statut: 'VALIDEE' as const,
        total: 10_000n,
        occurredAt: new Date('2026-12-15T10:00:00.000Z'),
        clientNom: 'Aminata K.',
        moyen: 'ESPECES' as const,
      },
    ]);
  }
  openAnomalies() {
    return Promise.resolve(2);
  }
  byMethod() {
    return Promise.resolve([{ moyen: 'ESPECES' as const, montant: 20_000n }]);
  }
  bySeller() {
    return Promise.resolve([
      { vendeurId: 'u2', vendeur: 'Aminata', nombre: 3, total: 30_000n },
    ]);
  }
  byTarif() {
    return Promise.resolve([
      { tarif: 'DETAIL' as const, ventes: 2, montant: 20_000n },
      { tarif: 'GROS' as const, ventes: 1, montant: 10_000n },
    ]);
  }
  byDay() {
    return Promise.resolve([{ date: '2026-12-15', nombre: 3, total: 30_000n }]);
  }
  topProducts() {
    return Promise.resolve([
      { productId: 'p1', nom: 'Savon', quantite: 12, montant: 30_000n },
    ]);
  }
  losses() {
    return Promise.resolve([
      {
        motif: 'PRODUIT_ENDOMMAGE',
        mouvements: 2,
        quantite: 3,
        valeur: 4_500n,
      },
      { motif: 'DATE_DEPASSEE', mouvements: 1, quantite: 1, valeur: 500n },
    ]);
  }
  dormant() {
    return Promise.resolve([
      {
        productId: 'p9',
        nom: 'Vieux stock',
        stock: 40,
        valeur: 80_000n,
        derniereVente: null,
      },
    ]);
  }
}

const stock = {
  summary: () =>
    Promise.resolve({
      valeurTotale: 900_000,
      produits: 50,
      etats: { normal: 40, faible: 6, epuise: 3, negatif: 1 },
      bientotPerimes: 4,
      aCommander: 10,
      parCategorie: [],
    }),
} as unknown as StockService;
const expenses = {
  summary: jest
    .fn()
    .mockResolvedValue({ total: 7_000, nombre: 2, parCategorie: [] }),
} as unknown as ExpensesService;
const customers = {
  summary: () => Promise.resolve({ totalDette: 50_000, avecDette: 2 }),
  list: () =>
    Promise.resolve({
      items: [{ id: 'c1', nom: 'Mariam', telephone: '622', dette: 30_000 }],
    }),
} as unknown as CustomersService;

const build = (repository = new FakeRepository()) =>
  new ReportsService(repository, stock, expenses, customers);

describe('ReportsService.dashboard (RAP-01)', () => {
  it('le jour : ventes (RG-10), encaissé avec remboursements (RG-09), bénéfice après remises', async () => {
    const repository = new FakeRepository();

    const result = await build(repository).dashboard(admin, now);

    expect(result.date).toBe('2026-12-15');
    expect(result.ventes).toEqual({ nombre: 3, total: 30_000, credit: 6_000 });
    expect(result.encaisse).toBe(29_000);
    expect(result.remboursements).toBe(5_000);
    expect(result.beneficeEstime).toBe(11_000);
    expect(result.depenses).toBe(2_000);
    expect(repository.ranges[0]?.from.toISOString()).toBe(
      '2026-12-15T00:00:00.000Z',
    );
    expect(repository.ranges[0]?.to.toISOString()).toBe(
      '2026-12-15T23:59:59.999Z',
    );
  });

  it('à surveiller : stock faible, épuisés (négatifs compris), bientôt périmés, ventes à vérifier', async () => {
    const result = await build().dashboard(admin, now);

    expect(result.aSurveiller).toEqual({
      stockFaible: 6,
      epuises: 4,
      bientotPerimes: 4,
      ventesAVerifier: 2,
    });
    expect(result.dernieresVentes).toEqual([
      {
        id: 's1',
        numero: 'W-000003',
        statut: 'VALIDEE',
        total: 10_000,
        occurredAt: '2026-12-15T10:00:00.000Z',
        clientNom: 'Aminata K.',
        moyen: 'ESPECES',
      },
    ]);
  });
});

describe('ReportsService — rapports', () => {
  it('ventes : encaissé, crédit, remises, marge, par moyen, vendeur et jour', async () => {
    const result = await build().sales(
      admin,
      { from: '2026-12-01', to: '2026-12-15' },
      now,
    );

    expect(result).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-15',
      nombre: 3,
      total: 30_000,
      encaisse: 29_000,
      credit: 6_000,
      remises: 1_000,
      marge: 11_000,
      parMoyen: [{ moyen: 'ESPECES', montant: 20_000 }],
      parVendeur: [{ vendeur: 'Aminata', nombre: 3, total: 30_000 }],
      parTarif: [
        { tarif: 'DETAIL', ventes: 2, montant: 20_000 },
        { tarif: 'GROS', ventes: 1, montant: 10_000 },
      ],
      parJour: [{ date: '2026-12-15', nombre: 3, total: 30_000 }],
    });
  });

  it('meilleures ventes : par montant par défaut', async () => {
    const result = await build().topProducts(admin, {}, now);

    expect(result).toEqual({
      par: 'montant',
      produits: [
        { productId: 'p1', nom: 'Savon', quantite: 12, montant: 30_000 },
      ],
    });
  });

  it('stock : valeur, pertes par motif avec leur total, produits qui dorment', async () => {
    const result = await build().stockReport(admin, {}, now);

    expect(result.valeur).toBe(900_000);
    expect(result.produits).toBe(50);
    expect(result.totalPertes).toBe(5_000);
    expect(result.pertes[0]).toEqual({
      motif: 'PRODUIT_ENDOMMAGE',
      mouvements: 2,
      quantite: 3,
      valeur: 4_500,
    });
    expect(result.jours).toBe(30);
    expect(result.dorment).toEqual([
      {
        productId: 'p9',
        nom: 'Vieux stock',
        stock: 40,
        valeur: 80_000,
        derniereVente: null,
      },
    ]);
  });

  it('dépenses : le résumé du module des dépenses sur la période', async () => {
    const result = await build().expensesReport(
      admin,
      { from: '2026-12-01', to: '2026-12-15' },
      now,
    );

    expect(result.total).toBe(7_000);
    expect(expenses.summary).toHaveBeenCalledWith(admin, {
      from: '2026-12-01',
      to: '2026-12-15',
    });
  });

  it('dettes : total, nombre de clients et plus gros débiteurs', async () => {
    const result = await build().debts(admin);

    expect(result).toEqual({
      totalDette: 50_000,
      avecDette: 2,
      clients: [{ id: 'c1', nom: 'Mariam', telephone: '622', dette: 30_000 }],
    });
  });
});

describe('ReportsController — permissions', () => {
  it('tout exige reports.read (admin)', () => {
    const reflector = new Reflector();
    for (const name of [
      'dashboard',
      'sales',
      'topProducts',
      'stock',
      'expenses',
      'debts',
    ] as const) {
      expect(
        reflector.get<string | undefined>(
          PERMISSION_KEY,
          ReportsController.prototype[name],
        ),
      ).toBe('reports.read');
    }
  });
});
