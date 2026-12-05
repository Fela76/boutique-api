import type { AuthenticatedUser } from '../../types/auth';
import { ListStockQueryDto } from './dto/stock.dto';
import type {
  IStockRepository,
  StockListFilters,
  StockRow,
  StockSummaryRow,
} from './repositories/stock-repository.interface';
import { StockService } from './stock.service';

const NOW = new Date('2026-12-01T08:00:00Z');
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  role: 'ADMIN',
} as unknown as AuthenticatedUser;

function row(partial: Partial<StockRow> = {}): StockRow {
  return {
    productId: 'p1',
    nom: 'Savon Lux 125 g',
    unit: { id: 'u', nom: 'pièce', decimale: false },
    category: { id: 'c1', nom: 'Hygiène' },
    imageUrl: null,
    supplierId: null,
    quantite: 34,
    seuilAlerte: 5,
    coutRevient: 1800n,
    datePeremption: null,
    packagings: [{ id: 'k1', nom: 'Carton', quantiteBase: 24 }],
    ...partial,
  };
}

class FakeRepository implements IStockRepository {
  lastFilters: StockListFilters | undefined;
  lastExpiry: Date | undefined;
  constructor(
    private readonly rows: StockRow[] = [],
    private readonly summaryRows: StockSummaryRow[] = [],
  ) {}

  list(_boutiqueId: string, filters: StockListFilters) {
    this.lastFilters = filters;
    return Promise.resolve({ items: this.rows, total: this.rows.length });
  }

  summary(_boutiqueId: string, expiresBefore: Date) {
    this.lastExpiry = expiresBefore;
    return Promise.resolve(this.summaryRows);
  }
}

function query(partial: Partial<ListStockQueryDto> = {}): ListStockQueryDto {
  return Object.assign(new ListStockQueryDto(), partial);
}

describe('StockService.list', () => {
  it('donne l’état, la valeur au coût de revient et les conditionnements', async () => {
    const service = new StockService(new FakeRepository([row()]));

    const page = await service.list(admin, query(), NOW);

    expect(page.items[0]).toMatchObject({
      productId: 'p1',
      stock: 34,
      etat: 'NORMAL',
      valeur: 61200,
      bientotPerime: false,
      datePeremption: null,
      conditionnements: [{ id: 'k1', nom: 'Carton', quantiteBase: 24 }],
    });
    expect(page).toMatchObject({ total: 1, page: 1, limit: 20 });
  });

  it('un stock faible, épuisé ou négatif ne vaut que ce qu’il reste', async () => {
    const service = new StockService(
      new FakeRepository([
        row({ productId: 'a', quantite: 3 }),
        row({ productId: 'b', quantite: 0 }),
        row({ productId: 'c', quantite: -4 }),
      ]),
    );

    const { items } = await service.list(admin, query(), NOW);

    expect(items.map((i) => [i.etat, i.valeur])).toEqual([
      ['FAIBLE', 5400],
      ['EPUISE', 0],
      ['NEGATIF', 0],
    ]);
  });

  it('arrondit la valeur d’une quantité décimale au franc', async () => {
    const service = new StockService(
      new FakeRepository([row({ quantite: 3.5, coutRevient: 8333n })]),
    );

    const { items } = await service.list(admin, query(), NOW);

    expect(items[0]?.valeur).toBe(29166);
  });

  it('signale la péremption proche et donne la date en AAAA-MM-JJ', async () => {
    const service = new StockService(
      new FakeRepository([
        row({
          productId: 'a',
          datePeremption: new Date('2026-12-20T00:00:00Z'),
        }),
        row({
          productId: 'b',
          datePeremption: new Date('2027-06-01T00:00:00Z'),
        }),
        row({
          productId: 'c',
          quantite: 0,
          datePeremption: new Date('2026-12-05T00:00:00Z'),
        }),
      ]),
    );

    const { items } = await service.list(admin, query(), NOW);

    expect(items.map((i) => i.bientotPerime)).toEqual([true, false, false]);
    expect(items[0]?.datePeremption).toBe('2026-12-20');
  });

  it('transmet les filtres et la fenêtre de 30 jours', async () => {
    const repository = new FakeRepository();
    const service = new StockService(repository);

    await service.list(
      admin,
      query({
        search: 'savon',
        categoryId: 'c1',
        etatStock: 'FAIBLE',
        bientotPerime: true,
        sortBy: 'stock',
        sortOrder: 'desc',
        page: 2,
        limit: 10,
      }),
      NOW,
    );

    expect(repository.lastFilters).toEqual({
      search: 'savon',
      categoryId: 'c1',
      state: 'FAIBLE',
      expiresBefore: new Date('2026-12-31T08:00:00Z'),
      sortBy: 'stock',
      sortOrder: 'desc',
      skip: 10,
      take: 10,
    });
  });

  it('sans filtre : tri par nom croissant, pas de fenêtre de péremption', async () => {
    const repository = new FakeRepository();

    await new StockService(repository).list(admin, query(), NOW);

    expect(repository.lastFilters).toEqual({
      sortBy: 'nom',
      sortOrder: 'asc',
      skip: 0,
      take: 20,
    });
  });
});

describe('StockService.summary', () => {
  const summaryRows: StockSummaryRow[] = [
    {
      categoryId: 'c1',
      categoryNom: 'Hygiène',
      produits: 10,
      valeur: 500000n,
      normal: 6,
      faible: 2,
      epuise: 1,
      negatif: 1,
      bientotPerimes: 1,
    },
    {
      categoryId: null,
      categoryNom: null,
      produits: 4,
      valeur: 120000n,
      normal: 3,
      faible: 1,
      epuise: 0,
      negatif: 0,
      bientotPerimes: 0,
    },
  ];

  it('additionne la valeur, les produits et les états', async () => {
    const repository = new FakeRepository([], summaryRows);

    const summary = await new StockService(repository).summary(admin, NOW);

    expect(summary).toEqual({
      valeurTotale: 620000,
      produits: 14,
      etats: { normal: 9, faible: 3, epuise: 1, negatif: 1 },
      bientotPerimes: 1,
      aCommander: 5,
      parCategorie: [
        { categoryId: 'c1', nom: 'Hygiène', produits: 10, valeur: 500000 },
        {
          categoryId: null,
          nom: 'Sans catégorie',
          produits: 4,
          valeur: 120000,
        },
      ],
    });
    expect(repository.lastExpiry).toEqual(new Date('2026-12-31T08:00:00Z'));
  });

  it('une boutique sans produit : tout à zéro', async () => {
    const summary = await new StockService(new FakeRepository()).summary(
      admin,
      NOW,
    );

    expect(summary).toMatchObject({
      valeurTotale: 0,
      produits: 0,
      parCategorie: [],
    });
  });
});
