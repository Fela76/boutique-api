import type { AuthenticatedUser } from '../../types/auth';
import type { ExportSalesQueryDto } from './dto/sale-admin.dto';
import type {
  ISalesAdminRepository,
  SaleListFilters,
  SaleListRow,
  SaleSort,
} from './repositories/sales-admin-repository.interface';
import { SalesExportService } from './sales-export.service';
import { salesFilters } from './sales-filters';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
  deviceId: null,
} as AuthenticatedUser;
const vendeur = {
  ...admin,
  userId: 'u2',
  role: 'VENDEUR',
} as AuthenticatedUser;

const row = (
  numero: string,
  statut: 'VALIDEE' | 'ANNULEE' = 'VALIDEE',
): SaleListRow => ({
  id: numero,
  numero,
  statut,
  occurredAt: new Date('2026-12-02T09:15:00.000Z'),
  vendeur: 'Aminata',
  client: 'Mariam Camara',
  clientId: 'c1',
  articles: 2,
  total: 10_000n,
  montantRegle: 4_000n,
  resteDu: 6_000n,
});

class FakeRepository implements ISalesAdminRepository {
  filters: SaleListFilters | undefined;
  page: { skip: number; take: number } | undefined;
  sort: SaleSort | undefined;
  list(
    _b: string,
    filters: SaleListFilters,
    page: { skip: number; take: number },
    sort?: SaleSort,
  ) {
    this.filters = filters;
    this.page = page;
    this.sort = sort;
    return Promise.resolve({
      items: [row('W-000002'), row('W-000001', 'ANNULEE')],
      total: 2,
    });
  }
  summary() {
    return Promise.resolve({
      nombre: 1,
      total: 10_000n,
      encaisse: 4_000n,
      credit: 6_000n,
      remises: 0n,
    });
  }
  shopName() {
    return Promise.resolve('Chez Fodé');
  }
  cancel() {
    return Promise.resolve('cancelled' as const);
  }
}

const query = (extra: Partial<ExportSalesQueryDto> = {}) =>
  ({
    page: 1,
    limit: 20,
    skip: 0,
    sortBy: 'date',
    sortOrder: 'desc',
    format: 'pdf',
    ...extra,
  }) as ExportSalesQueryDto;

describe('salesFilters', () => {
  it('l’admin peut cibler un vendeur, le vendeur reste limité à lui-même', () => {
    expect(salesFilters(admin, query({ vendeurId: 'u9' }))).toMatchObject({
      userId: 'u9',
    });
    expect(salesFilters(admin, query()).userId).toBeUndefined();
    expect(salesFilters(vendeur, query({ vendeurId: 'u9' }))).toMatchObject({
      userId: 'u2',
    });
  });

  it('transmet tous les filtres de l’historique', () => {
    expect(
      salesFilters(
        admin,
        query({
          deviceId: 'd1',
          moyen: 'ORANGE_MONEY',
          type: 'CREDIT',
          customerId: 'c1',
          categoryId: 'k1',
          minTotal: 1_000,
          maxTotal: 50_000,
        }),
      ),
    ).toEqual({
      deviceId: 'd1',
      moyen: 'ORANGE_MONEY',
      type: 'CREDIT',
      customerId: 'c1',
      categoryId: 'k1',
      minTotal: 1_000,
      maxTotal: 50_000,
    });
  });
});

describe('SalesExportService', () => {
  const now = new Date('2026-12-03T08:00:00.000Z');

  it('PDF : un vrai fichier PDF nommé par la date, avec les mêmes filtres et tri que la liste', async () => {
    const repository = new FakeRepository();

    const file = await new SalesExportService(repository).export(
      admin,
      query({ search: 'mariam', sortBy: 'total', sortOrder: 'asc' }),
      now,
    );

    expect(file.type).toBe('application/pdf');
    expect(file.filename).toBe('ventes-2026-12-03.pdf');
    expect(file.content.subarray(0, 5).toString()).toBe('%PDF-');
    expect(repository.filters).toMatchObject({ search: 'mariam' });
    expect(repository.sort).toEqual({ by: 'total', order: 'asc' });
    expect(repository.page).toEqual({ skip: 0, take: 5000 });
  });

  it('Excel : un vrai classeur .xlsx (archive zip)', async () => {
    const file = await new SalesExportService(new FakeRepository()).export(
      admin,
      query({ format: 'xlsx' }),
      now,
    );

    expect(file.filename).toBe('ventes-2026-12-03.xlsx');
    expect(file.type).toContain('spreadsheetml.sheet');
    expect(file.content.subarray(0, 2).toString()).toBe('PK');
  });
});
