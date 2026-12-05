import type { AuthenticatedUser } from '../../types/auth';
import { ReorderQueryDto } from './dto/reorder.dto';
import type {
  IReorderRepository,
  ReorderFilters,
  ReorderRow,
} from './repositories/reorder-repository.interface';
import { StockReorderService } from './stock-reorder.service';

const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
} as unknown as AuthenticatedUser;

function row(partial: Partial<ReorderRow> & { productId: string }): ReorderRow {
  return {
    nom: 'Savon Lux',
    unit: { id: 'u', nom: 'pièce', decimale: false },
    supplier: null,
    imageUrl: null,
    category: null,
    quantite: 3,
    seuilAlerte: 10,
    coutRevient: 1000n,
    packaging: null,
    ...partial,
  };
}

class FakeRepository implements IReorderRepository {
  lastFilters: ReorderFilters | undefined;
  constructor(private readonly rows: ReorderRow[] = []) {}

  list(_boutiqueId: string, filters: ReorderFilters) {
    this.lastFilters = filters;
    return Promise.resolve(this.rows);
  }
}

const query = (partial: Partial<ReorderQueryDto> = {}) =>
  Object.assign(new ReorderQueryDto(), partial);

const carton = { id: 'k1', nom: 'Carton', quantiteBase: 24 };
const diallo = { id: 's1', nom: 'Grossiste Diallo' };
const camara = { id: 's2', nom: 'Camara & Fils' };

describe('StockReorderService', () => {
  it('propose de quoi remonter à 2 × le seuil, en conditionnements entiers, avec son coût', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({ productId: 'p1', supplier: diallo, packaging: carton }),
      ]),
    );

    const result = await service.list(admin, query());

    // Seuil 10, stock 3 : besoin 17, un carton de 24 suffit.
    expect(result.groupes[0]?.lignes[0]).toEqual({
      productId: 'p1',
      nom: 'Savon Lux',
      imageUrl: null,
      categorie: null,
      unite: { id: 'u', nom: 'pièce', decimale: false },
      stock: 3,
      seuilAlerte: 10,
      etat: 'FAIBLE',
      proposition: { quantite: 1, conditionnement: carton, quantiteBase: 24 },
      cout: 24000,
    });
  });

  it('sans conditionnement : on commande à l’unité', async () => {
    const service = new StockReorderService(
      new FakeRepository([row({ productId: 'p1', supplier: diallo })]),
    );

    const line = (await service.list(admin, query())).groupes[0]?.lignes[0];

    expect(line?.proposition).toEqual({
      quantite: 17,
      conditionnement: null,
      quantiteBase: 17,
    });
    expect(line?.cout).toBe(17000);
  });

  it('plusieurs conditionnements nécessaires : arrondi au conditionnement supérieur', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({
          productId: 'p1',
          quantite: 0,
          seuilAlerte: 30,
          packaging: { id: 'k', nom: 'Pack', quantiteBase: 6 },
        }),
      ]),
    );

    const line = (await service.list(admin, query())).groupes[0]?.lignes[0];

    // 60 à remonter, des packs de 6 : 10 packs.
    expect(line?.proposition).toMatchObject({ quantite: 10, quantiteBase: 60 });
    expect(line?.etat).toBe('EPUISE');
  });

  it('un stock négatif se rattrape aussi', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({ productId: 'p1', quantite: -4, seuilAlerte: 10 }),
      ]),
    );

    const line = (await service.list(admin, query())).groupes[0]?.lignes[0];

    expect(line?.etat).toBe('NEGATIF');
    expect(line?.proposition.quantiteBase).toBe(24);
  });

  it('coût du produit inconnu : pas de coût estimé, et le total ne le compte pas', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({ productId: 'p1', coutRevient: 0n }),
        row({ productId: 'p2', nom: 'Riz', supplier: null, coutRevient: 500n }),
      ]),
    );

    const result = await service.list(admin, query());

    const lines = result.groupes.flatMap((group) => group.lignes);
    expect(lines.find((l) => l.productId === 'p1')?.cout).toBeNull();
    expect(result.total).toBe(17 * 500);
  });

  it('groupe par fournisseur principal : alphabétique, « sans fournisseur » en dernier', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({ productId: 'a', nom: 'A', supplier: null }),
        row({ productId: 'b', nom: 'B', supplier: diallo }),
        row({ productId: 'c', nom: 'C', supplier: camara }),
        row({ productId: 'd', nom: 'D', supplier: diallo }),
      ]),
    );

    const result = await service.list(admin, query());

    expect(
      result.groupes.map((g) => [g.fournisseur, g.fournisseurId, g.produits]),
    ).toEqual([
      ['Camara & Fils', 's2', 1],
      ['Grossiste Diallo', 's1', 2],
      [null, null, 1],
    ]);
    expect(result.produits).toBe(4);
  });

  it('dans un groupe, le plus urgent d’abord : stock le plus bas par rapport au seuil', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({
          productId: 'a',
          nom: 'Presque bon',
          quantite: 9,
          seuilAlerte: 10,
        }),
        row({ productId: 'b', nom: 'Épuisé', quantite: 0, seuilAlerte: 10 }),
        row({ productId: 'c', nom: 'Moitié', quantite: 5, seuilAlerte: 10 }),
      ]),
    );

    const lines = (await service.list(admin, query())).groupes[0]?.lignes;

    expect(lines?.map((l) => l.productId)).toEqual(['b', 'c', 'a']);
  });

  it('additionne le coût par groupe et au total', async () => {
    const service = new StockReorderService(
      new FakeRepository([
        row({ productId: 'a', supplier: diallo, packaging: carton }),
        row({
          productId: 'b',
          supplier: diallo,
          packaging: carton,
          coutRevient: 2000n,
        }),
        row({ productId: 'c', supplier: camara }),
      ]),
    );

    const result = await service.list(admin, query());

    expect(result.groupes.map((g) => g.total)).toEqual([17000, 24000 + 48000]);
    expect(result.total).toBe(17000 + 72000);
  });

  it('rien à commander : liste vide', async () => {
    const result = await new StockReorderService(new FakeRepository()).list(
      admin,
      query(),
    );

    expect(result).toEqual({ produits: 0, total: 0, groupes: [] });
  });

  it('transmet les filtres', async () => {
    const repository = new FakeRepository();

    await new StockReorderService(repository).list(
      admin,
      query({ search: 'savon', supplierId: 's1' }),
    );
    expect(repository.lastFilters).toEqual({
      search: 'savon',
      supplierId: 's1',
    });

    await new StockReorderService(repository).list(
      admin,
      query({ sansFournisseur: true }),
    );
    expect(repository.lastFilters).toEqual({ withoutSupplier: true });
  });
});
