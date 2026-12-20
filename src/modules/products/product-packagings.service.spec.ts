import { NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { ProductPackagingsService } from './product-packagings.service';
import type {
  IPackagingsRepository,
  PackagingPlan,
  PackagingRow,
} from './repositories/packagings-repository.interface';
import type {
  IProductsRepository,
  ProductRow,
} from './repositories/products-repository.interface';

const admin: AuthenticatedUser = {
  userId: 'u-1',
  sessionId: 's-1',
  boutiqueId: 'b-1',
  role: 'ADMIN',
  deviceId: null,
  mustChangePassword: false,
};

function product(partial: Partial<ProductRow> = {}): ProductRow {
  return {
    id: 'p-1',
    nom: 'Eau 1,5 l',
    unit: { id: 'u', nom: 'pièce', decimale: false },
    category: null,
    supplierId: null,
    prixVente: 1000n,
    prixMin: null,
    prixGros: null,
    prixMinGros: null,
    prixAchat: 0n,
    coutRevient: 0n,
    seuilAlerte: 0,
    datePeremption: null,
    codeBarres: null,
    imageUrl: null,
    codeInterne: false,
    actif: true,
    stock: 0,
    createdAt: new Date(),
    ...partial,
  };
}

/** Faux dépôt de conditionnements : applique le plan en mémoire. */
class InMemoryPackagings implements IPackagingsRepository {
  rows: PackagingRow[] = [];
  private next = 1;

  list() {
    return Promise.resolve(
      [...this.rows].sort((a, b) => a.quantiteBase - b.quantiteBase),
    );
  }

  apply(_productId: string, _boutiqueId: string, plan: PackagingPlan) {
    for (const row of this.rows) {
      if (plan.deactivate.includes(row.id)) row.actif = false;
    }
    for (const { id, data } of plan.update) {
      const row = this.rows.find((r) => r.id === id);
      if (row !== undefined) Object.assign(row, data, { actif: true });
    }
    for (const data of plan.create) {
      this.rows.push({ id: `k-${this.next++}`, actif: true, ...data });
    }
    return this.list();
  }
}

class StubProducts {
  owner: { productId: string; nom: string } | null = null;
  constructor(public current: ProductRow | null) {}

  findById() {
    return Promise.resolve(this.current);
  }
  findBarcodeOwner() {
    return Promise.resolve(this.owner);
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof AppException ? error.code : 'AUTRE_ERREUR';
  }
  return undefined;
}

describe('ProductPackagingsService', () => {
  let packagings: InMemoryPackagings;
  let products: StubProducts;
  let service: ProductPackagingsService;

  beforeEach(() => {
    packagings = new InMemoryPackagings();
    products = new StubProducts(product());
    service = new ProductPackagingsService(
      products as unknown as IProductsRepository,
      packagings,
    );
  });

  it('crée un carton avec son prix de gros et le prix par pièce qui en découle', async () => {
    const result = await service.replace(admin, 'p-1', {
      conditionnements: [
        {
          nom: 'Carton',
          quantiteBase: 24,
          prixVente: 58000,
          prixMin: null,
          prixGros: null,
          prixMinGros: null,
          codeBarres: '600111',
        },
      ],
    });

    expect(result).toEqual([
      {
        id: 'k-1',
        nom: 'Carton',
        quantiteBase: 24,
        prixVente: 58000,
        prixMin: null,
        prixGros: null,
        prixMinGros: null,
        prixParUnite: 2417,
        codeBarres: '600111',
      },
    ]);
  });

  it('sans prix de gros, pas de prix par pièce', async () => {
    const [carton] = await service.replace(admin, 'p-1', {
      conditionnements: [{ nom: 'Pack', quantiteBase: 6 }],
    });

    expect(carton).toMatchObject({
      prixVente: null,
      prixMin: null,
      prixGros: null,
      prixMinGros: null,
      prixParUnite: null,
    });
  });

  it('remplace la liste : ce qui disparaît est désactivé, pas supprimé, et ne se liste plus', async () => {
    await service.replace(admin, 'p-1', {
      conditionnements: [
        { nom: 'Carton', quantiteBase: 24 },
        { nom: 'Pack', quantiteBase: 6 },
      ],
    });

    const result = await service.replace(admin, 'p-1', {
      conditionnements: [{ nom: 'Carton', quantiteBase: 12 }],
    });

    expect(result.map((p) => [p.nom, p.quantiteBase])).toEqual([
      ['Carton', 12],
    ]);
    expect(packagings.rows).toHaveLength(2);
    expect(packagings.rows.find((r) => r.nom === 'Pack')?.actif).toBe(false);
    expect((await service.list(admin, 'p-1')).map((p) => p.nom)).toEqual([
      'Carton',
    ]);
  });

  it('une liste vide désactive tout', async () => {
    await service.replace(admin, 'p-1', {
      conditionnements: [{ nom: 'Carton', quantiteBase: 24 }],
    });

    expect(
      await service.replace(admin, 'p-1', { conditionnements: [] }),
    ).toEqual([]);
    expect(packagings.rows).toHaveLength(1);
  });

  it('renvoie la liste du plus petit au plus grand', async () => {
    const result = await service.replace(admin, 'p-1', {
      conditionnements: [
        { nom: 'Carton', quantiteBase: 24 },
        { nom: 'Pack', quantiteBase: 6 },
      ],
    });

    expect(result.map((p) => p.nom)).toEqual(['Pack', 'Carton']);
  });

  it('RG-21 : refuse une quantité qui n’est pas un entier supérieur à 1', async () => {
    expect(
      await codeOf(
        service.replace(admin, 'p-1', {
          conditionnements: [{ nom: 'Carton', quantiteBase: 1 }],
        }),
      ),
    ).toBe(ErrorCode.PACKAGING_INVALID_QUANTITY);
    expect(packagings.rows).toHaveLength(0);
  });

  it('RG-15 : refuse le code d’un autre produit actif, avec son nom', async () => {
    products.owner = { productId: 'p-9', nom: 'Savon' };

    const error = await service
      .replace(admin, 'p-1', {
        conditionnements: [
          { nom: 'Carton', quantiteBase: 24, codeBarres: '600111' },
        ],
      })
      .catch((e: unknown) => e);

    expect((error as AppException).code).toBe(ErrorCode.BARCODE_ALREADY_USED);
    expect((error as AppException).message).toContain('Savon');
    expect((error as AppException).details).toEqual({ productId: 'p-9' });
    expect(packagings.rows).toHaveLength(0);
  });

  it('RG-15 : refuse un code identique à celui du produit lui-même', async () => {
    products.current = product({ codeBarres: '600111' });

    expect(
      await codeOf(
        service.replace(admin, 'p-1', {
          conditionnements: [
            { nom: 'Carton', quantiteBase: 24, codeBarres: '600111' },
          ],
        }),
      ),
    ).toBe(ErrorCode.BARCODE_ALREADY_USED);
  });

  it('ne contrôle pas les codes d’un produit désactivé', async () => {
    products.current = product({ actif: false });
    products.owner = { productId: 'p-9', nom: 'Savon' };

    const result = await service.replace(admin, 'p-1', {
      conditionnements: [
        { nom: 'Carton', quantiteBase: 24, codeBarres: '600111' },
      ],
    });

    expect(result).toHaveLength(1);
  });

  it('renvoie « introuvable » pour un produit inconnu', async () => {
    products.current = null;

    await expect(
      service.replace(admin, 'p-1', { conditionnements: [] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.list(admin, 'p-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
