import type { PaymentMethod } from '@prisma/client';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  Changed,
  DeletedChange,
  ISyncPullRepository,
  ProductChange,
  StockChange,
} from './repositories/sync-pull-repository.interface';
import { SyncPullService } from './sync-pull.service';

const admin = {
  userId: 'u1',
  boutiqueId: 'b1',
  role: 'ADMIN',
} as AuthenticatedUser;
const vendeur = {
  ...admin,
  userId: 'u2',
  role: 'VENDEUR',
} as AuthenticatedUser;

const product = (id: string, seq: number): Changed<ProductChange> => ({
  seq: BigInt(seq),
  row: {
    id,
    nom: id,
    categoryId: null,
    unitId: 'u',
    supplierId: null,
    prixVente: 2_500n,
    prixMin: null,
    prixMinGros: null,
    prixAchat: 1_000n,
    coutRevient: 1_100n,
    seuilAlerte: 5,
    codeBarres: null,
    imageUrl: null,
    actif: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  },
});
const stock = (productId: string, seq: number): Changed<StockChange> => ({
  seq: BigInt(seq),
  row: { productId, quantite: 3 },
});

class FakeRepository implements ISyncPullRepository {
  constructor(
    private readonly data: {
      products?: Changed<ProductChange>[];
      stock?: Changed<StockChange>[];
      deleted?: Changed<DeletedChange>[];
    } = {},
  ) {}
  private after<T>(
    rows: Changed<T>[] | undefined,
    since: bigint,
    limit: number,
  ) {
    return Promise.resolve(
      (rows ?? []).filter((r) => r.seq > since).slice(0, limit),
    );
  }
  device(_b: string, deviceId: string) {
    return Promise.resolve({
      id: deviceId,
      code: 'A1',
      nom: 'Téléphone de Mariam',
      dernierNumero: 41,
    });
  }
  products(_b: string, since: bigint, limit: number) {
    return this.after(this.data.products, since, limit);
  }
  stock(_b: string, since: bigint, limit: number) {
    return this.after(this.data.stock, since, limit);
  }
  deleted(_b: string, since: bigint, limit: number) {
    return this.after(this.data.deleted, since, limit);
  }
  packagings() {
    return Promise.resolve([]);
  }
  categories() {
    return Promise.resolve([]);
  }
  units() {
    return Promise.resolve([]);
  }
  customers() {
    return Promise.resolve([]);
  }
  boutique() {
    return Promise.resolve({
      nom: 'Chez Fodé',
      profil: 'GENERAL' as const,
      adresse: null,
      telephone: null,
      plafondRemisePct: 5,
      slogan: null,
      quartier: null,
      ville: null,
      telephone2: null,
      whatsapp: null,
      rccm: null,
      nif: null,
      recuAfficheLogo: true,
      recuAfficheAdresse: true,
      recuAfficheTelephones: true,
      recuAfficheLegal: false,
      recuAfficheQr: true,
      recuLargeurMm: 80,
      messageRecu: null,
      moyensPaiement: ['ESPECES'] as PaymentMethod[],
      numeroMarchand: null,
    });
  }
}

describe('SyncPullService — fiches supprimées', () => {
  it('renvoie les fiches supprimées depuis le curseur, et avance le curseur', async () => {
    const repository = new FakeRepository({
      deleted: [
        { seq: 50n, row: { entity: 'product', id: 'p9' } },
        { seq: 60n, row: { entity: 'customer', id: 'c9' } },
      ],
    });

    const page = await new SyncPullService(repository).pull(admin, {
      since: '40',
    });

    expect(page.supprimes).toEqual([
      { entity: 'product', id: 'p9' },
      { entity: 'customer', id: 'c9' },
    ]);
    expect(page.cursor).toBe('60');
  });

  it("donne à l'appareil son code et son dernier numéro de reçu (compteur local)", async () => {
    const page = await new SyncPullService(new FakeRepository()).pull(
      { ...admin, deviceId: 'd1' },
      {},
    );
    expect(page.appareil).toEqual({
      id: 'd1',
      code: 'A1',
      nom: 'Téléphone de Mariam',
      dernierNumero: 41,
    });
  });

  it("session sans appareil : pas d'appareil dans le pull", async () => {
    const page = await new SyncPullService(new FakeRepository()).pull(
      { ...admin, deviceId: null },
      {},
    );
    expect(page.appareil).toBeNull();
  });

  it('rien de supprimé : liste vide', async () => {
    const page = await new SyncPullService(new FakeRepository()).pull(
      admin,
      {},
    );

    expect(page.supprimes).toEqual([]);
  });
});

describe('SyncPullService', () => {
  it('rien de neuf : le curseur ne bouge pas, pas de page suivante, les réglages sont toujours là', async () => {
    const page = await new SyncPullService(new FakeRepository()).pull(admin, {
      since: '40',
    });

    expect(page).toMatchObject({
      cursor: '40',
      hasMore: false,
      boutique: { nom: 'Chez Fodé', plafondRemisePct: 5 },
      produits: [],
      stocks: [],
    });
  });

  it('le curseur avance jusqu’au changement le plus récent, toutes tables confondues', async () => {
    const service = new SyncPullService(
      new FakeRepository({
        products: [product('p1', 10)],
        stock: [stock('p1', 12)],
      }),
    );

    const page = await service.pull(admin, {});

    expect(page.cursor).toBe('12');
    expect(page.hasMore).toBe(false);
    expect(page.produits).toHaveLength(1);
    expect(page.stocks).toEqual([{ productId: 'p1', quantite: 3 }]);
  });

  it('une table pleine arrête le curseur : les lignes des autres tables au-delà reviennent au tour suivant', async () => {
    const service = new SyncPullService(
      new FakeRepository({
        products: [product('p1', 1), product('p2', 2), product('p3', 3)],
        stock: [stock('p1', 5)],
      }),
    );

    const first = await service.pull(admin, { limit: 2 });

    expect(first.hasMore).toBe(true);
    expect(first.cursor).toBe('2');
    expect(first.produits.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(first.stocks).toEqual([]);

    const second = await service.pull(admin, { since: first.cursor, limit: 2 });

    expect(second.hasMore).toBe(false);
    expect(second.cursor).toBe('5');
    expect(second.produits.map((p) => p.id)).toEqual(['p3']);
    expect(second.stocks).toHaveLength(1);
  });

  it('les coûts n’arrivent que pour qui peut les lire (SYN-04)', async () => {
    const repository = new FakeRepository({ products: [product('p1', 1)] });
    const service = new SyncPullService(repository);

    const asAdmin = await service.pull(admin, {});
    const asSeller = await service.pull(vendeur, {});

    expect(asAdmin.produits[0]).toMatchObject({
      prixAchat: 1_000,
      coutRevient: 1_100,
    });
    expect(asSeller.produits[0]).not.toHaveProperty('prixAchat');
    expect(asSeller.produits[0]).not.toHaveProperty('coutRevient');
    expect(asSeller.produits[0]).toMatchObject({ prixVente: 2_500 });
  });
});
