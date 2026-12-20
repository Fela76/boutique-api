import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import type { LabelsQueryDto } from './dto/labels.dto';
import { ProductLabelsService } from './product-labels.service';
import type {
  IPackagingsRepository,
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
    nom: 'Eau minérale 1,5 l',
    unit: { id: 'u', nom: 'pièce', decimale: false },
    category: null,
    supplierId: null,
    prixVente: 4000n,
    prixMin: null,
    prixGros: null,
    prixMinGros: null,
    prixAchat: 0n,
    coutRevient: 0n,
    seuilAlerte: 0,
    datePeremption: null,
    codeBarres: '2000000000015',
    imageUrl: null,
    codeInterne: true,
    actif: true,
    stock: 0,
    createdAt: new Date(),
    ...partial,
  };
}

const carton: PackagingRow = {
  id: 'k-1',
  nom: 'Carton',
  quantiteBase: 6,
  prixVente: 22000n,
  prixMin: null,
  prixGros: null,
  prixMinGros: null,
  codeBarres: '6009999999990',
  actif: true,
};

const query = (partial: Partial<LabelsQueryDto> = {}): LabelsQueryDto => ({
  copies: 24,
  ...partial,
});

function setup(current: ProductRow | null, rows: PackagingRow[] = [carton]) {
  const products = {
    findById: () => Promise.resolve(current),
  } as unknown as IProductsRepository;
  const packagings = {
    list: () => Promise.resolve(rows),
  } as unknown as IPackagingsRepository;
  return new ProductLabelsService(products, packagings);
}

describe('ProductLabelsService', () => {
  it('produit un PDF et un nom de fichier sûr', async () => {
    const { pdf, filename } = await setup(product()).generate(
      admin,
      'p-1',
      query({ copies: 3 }),
    );

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(filename).toBe('etiquettes-eau-minerale-1-5-l.pdf');
  });

  it("refuse un produit sans code-barres, en disant d'en générer un", async () => {
    const service = setup(product({ codeBarres: null, codeInterne: false }));

    await expect(service.generate(admin, 'p-1', query())).rejects.toThrow(
      UnprocessableEntityException,
    );
    await expect(service.generate(admin, 'p-1', query())).rejects.toThrow(
      /code interne/,
    );
  });

  it('imprime un code qui n’est pas un EAN-13 en Code 128', async () => {
    const { pdf } = await setup(product({ codeBarres: 'ABC-123' })).generate(
      admin,
      'p-1',
      query({ copies: 1 }),
    );

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('étiquette un conditionnement : son nom, son code', async () => {
    const { filename } = await setup(product()).generate(
      admin,
      'p-1',
      query({ packagingId: 'k-1', copies: 1 }),
    );

    expect(filename).toBe('etiquettes-eau-minerale-1-5-l-carton.pdf');
  });

  it('un conditionnement sans code-barres ne peut pas être étiqueté', async () => {
    const service = setup(product(), [{ ...carton, codeBarres: null }]);

    await expect(
      service.generate(admin, 'p-1', query({ packagingId: 'k-1' })),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('refuse un conditionnement inconnu ou désactivé', async () => {
    const service = setup(product(), [{ ...carton, actif: false }]);

    await expect(
      service.generate(admin, 'p-1', query({ packagingId: 'k-1' })),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.generate(admin, 'p-1', query({ packagingId: 'inconnu' })),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('renvoie « introuvable » pour un produit inconnu', async () => {
    await expect(
      setup(null).generate(admin, 'p-1', query()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
