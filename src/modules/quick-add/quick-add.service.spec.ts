import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { ProductsService } from '../products/products.service';
import type { PurchasesService } from '../purchases/purchases.service';
import { ToCompleteQueryDto } from './dto/quick-add.dto';
import { QUICK_PURCHASE_ORIGIN, QuickAddService } from './quick-add.service';
import type {
  IQuickAddRepository,
  QuickProduct,
  ToCompleteRow,
} from './repositories/quick-add-repository.interface';

const B = '00000000-0000-4000-8000-000000000001';
const UNIT = '00000000-0000-4000-8000-0000000000a1';
const PRODUCT = '00000000-0000-4000-8000-0000000000b1';
const CARTON = '00000000-0000-4000-8000-0000000000c1';
const now = new Date('2026-12-24T10:00:00Z');

const patron: AuthenticatedUser = {
  userId: 'u-admin',
  sessionId: 's',
  boutiqueId: B,
  role: 'ADMIN',
  deviceId: null,
  mustChangePassword: false,
};
const vendeur: AuthenticatedUser = {
  ...patron,
  userId: 'u-vendeur',
  role: 'VENDEUR',
};

const savon: QuickProduct = {
  id: PRODUCT,
  nom: 'Savon',
  actif: true,
  unite: { nom: 'pièce', decimale: false },
  stock: 30,
  coutConnu: false,
  aCompleter: true,
};

type Mocks = { [K in keyof IQuickAddRepository]: jest.Mock };

function build() {
  const repository: Mocks = {
    defaultThreshold: jest.fn().mockResolvedValue(0),
    setDefaultThreshold: jest.fn().mockResolvedValue(undefined),
    findActiveByName: jest.fn().mockResolvedValue(null),
    findUnit: jest
      .fn()
      .mockResolvedValue({ nom: 'pièce', decimale: false, actif: true }),
    findProduct: jest.fn().mockResolvedValue(savon),
    findPackaging: jest.fn().mockResolvedValue(null),
    findMovement: jest.fn().mockResolvedValue(null),
    recordStartingStock: jest.fn().mockResolvedValue('m-1'),
    recordArrival: jest.fn().mockResolvedValue('m-2'),
    listToComplete: jest.fn().mockResolvedValue([]),
    markSeen: jest.fn().mockResolvedValue(true),
  };
  const products = {
    create: jest.fn(
      async (
        _u: AuthenticatedUser,
        _dto: unknown,
        hook?: (tx: Prisma.TransactionClient, id: string) => Promise<void>,
      ) => {
        await hook?.({} as Prisma.TransactionClient, PRODUCT);
        return {
          id: PRODUCT,
          nom: 'Savon',
          unite: { nom: 'pièce' },
          stock: 30,
        };
      },
    ),
  };
  const purchases = { create: jest.fn().mockResolvedValue({ id: 'achat-1' }) };
  const service = new QuickAddService(
    repository,
    products as unknown as ProductsService,
    purchases as unknown as PurchasesService,
  );
  return { service, repository, products, purchases };
}

describe('QuickAddService — ajouter un produit', () => {
  it('patron avec prix et seuil : coût connu, rien à compléter, stock de départ écrit', async () => {
    const { service, repository } = build();
    const result = await service.createProduct(
      patron,
      {
        nom: 'Savon',
        unitId: UNIT,
        quantite: 30,
        prixAchat: 5000,
        seuilAlerte: 10,
      },
      now,
    );
    expect(result).toMatchObject({
      stock: 30,
      coutConnu: true,
      aCompleter: false,
      mouvementId: 'm-1',
    });
    expect(repository.recordStartingStock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        quantite: 30,
        coutConnu: true,
        aCompleter: false,
      }),
    );
  });

  it('sans prix : coût inconnu et produit à compléter', async () => {
    const { service } = build();
    const result = await service.createProduct(
      patron,
      { nom: 'Savon', unitId: UNIT, quantite: 30, seuilAlerte: 10 },
      now,
    );
    expect(result).toMatchObject({ coutConnu: false, aCompleter: true });
  });

  it('prix d’achat à 0 : le coût reste inconnu (pas de faux coût)', async () => {
    const { service } = build();
    const result = await service.createProduct(
      patron,
      { nom: 'Savon', unitId: UNIT, quantite: 1, prixAchat: 0, seuilAlerte: 5 },
      now,
    );
    expect(result.coutConnu).toBe(false);
  });

  it('le seuil proposé par défaut est appliqué quand aucun seuil n’est donné', async () => {
    const { service, products, repository } = build();
    repository.defaultThreshold.mockResolvedValue(6);
    const result = await service.createProduct(
      patron,
      { nom: 'Savon', unitId: UNIT, quantite: 3, prixAchat: 100 },
      now,
    );
    expect(products.create).toHaveBeenCalledWith(
      patron,
      expect.objectContaining({ seuilAlerte: 6 }),
      expect.any(Function),
    );
    expect(result.aCompleter).toBe(false);
  });

  it('un produit créé par un vendeur est toujours à compléter', async () => {
    const { service } = build();
    const result = await service.createProduct(
      vendeur,
      { nom: 'Savon', unitId: UNIT, quantite: 3, seuilAlerte: 5 },
      now,
    );
    expect(result.aCompleter).toBe(true);
  });

  it('refuse au vendeur le prix d’achat, même envoyé à la main', async () => {
    const { service, products } = build();
    await expect(
      service.createProduct(
        vendeur,
        { nom: 'Savon', unitId: UNIT, quantite: 3, prixAchat: 5000 },
        now,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(products.create).not.toHaveBeenCalled();
  });

  it('refuse au vendeur les prix de vente, les minimums et le fournisseur', async () => {
    const { service } = build();
    for (const extra of [
      { prixVente: 100 },
      { prixMin: 50 },
      { prixMinGros: 40 },
      { supplierId: B },
    ]) {
      await expect(
        service.createProduct(
          vendeur,
          { nom: 'Savon', unitId: UNIT, quantite: 1, ...extra },
          now,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('un nom déjà pris : PRODUCT_NAME_EXISTS avec le produit existant', async () => {
    const { service, repository, products } = build();
    repository.findActiveByName.mockResolvedValue({
      id: PRODUCT,
      nom: 'Savon',
    });
    const error: unknown = await service
      .createProduct(patron, { nom: 'savon', unitId: UNIT, quantite: 1 }, now)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    expect((error as AppException).code).toBe(ErrorCode.PRODUCT_NAME_EXISTS);
    expect((error as AppException).details).toEqual({
      productId: PRODUCT,
      nom: 'Savon',
    });
    expect(products.create).not.toHaveBeenCalled();
  });

  it('« créer quand même » ignore le doublon de nom', async () => {
    const { service, repository, products } = build();
    repository.findActiveByName.mockResolvedValue({
      id: PRODUCT,
      nom: 'Savon',
    });
    await service.createProduct(
      patron,
      { nom: 'Savon', unitId: UNIT, quantite: 1, ignorerDoublon: true },
      now,
    );
    expect(products.create).toHaveBeenCalled();
  });

  it('un envoi répété (même id) ne crée ni ne recompte rien', async () => {
    const { service, repository, products } = build();
    await service.createProduct(
      patron,
      { id: PRODUCT, nom: 'Savon', unitId: UNIT, quantite: 30 },
      now,
    );
    expect(products.create).not.toHaveBeenCalled();
    expect(repository.recordStartingStock).not.toHaveBeenCalled();
  });

  it('une unité entière refuse une quantité décimale', async () => {
    const { service } = build();
    await expect(
      service.createProduct(
        patron,
        { nom: 'Savon', unitId: UNIT, quantite: 2.5 },
        now,
      ),
    ).rejects.toBeInstanceOf(AppException);
  });
});

describe('QuickAddService — ajouter du stock', () => {
  it('patron avec prix : un achat arrivé et payé, origine « ajout rapide »', async () => {
    const { service, purchases, repository } = build();
    repository.findPackaging.mockResolvedValue({
      id: CARTON,
      quantiteBase: 12,
    });
    const result = await service.addStock(
      patron,
      {
        productId: PRODUCT,
        quantite: 5,
        prixUnitaire: 216000,
        packagingId: CARTON,
      },
      now,
    );
    repository.findPackaging.mockResolvedValue({
      id: CARTON,
      quantiteBase: 12,
    });
    expect(result.achatId).toBe('achat-1');
    expect(repository.recordArrival).not.toHaveBeenCalled();
    expect(purchases.create).toHaveBeenCalledWith(
      patron,
      expect.objectContaining({
        paiement: { montant: 1_080_000, moyen: 'ESPECES' },
        reception: {},
      }),
      now,
      QUICK_PURCHASE_ORIGIN,
    );
  });

  it('sans prix : mouvement d’arrivage, quantité en unité de base, à compléter', async () => {
    const { service, repository } = build();
    repository.findPackaging.mockResolvedValue({
      id: CARTON,
      quantiteBase: 12,
    });
    const result = await service.addStock(
      patron,
      { productId: PRODUCT, quantite: 5, packagingId: CARTON },
      now,
    );
    expect(repository.recordArrival).toHaveBeenCalledWith(
      expect.objectContaining({ productId: PRODUCT, quantite: 60 }),
    );
    expect(result).toMatchObject({ mouvementId: 'm-2', achatId: null });
  });

  it('un vendeur ajoute du stock sans prix, jamais avec un prix ou un fournisseur', async () => {
    const { service, repository } = build();
    await service.addStock(vendeur, { productId: PRODUCT, quantite: 4 }, now);
    expect(repository.recordArrival).toHaveBeenCalledTimes(1);
    await expect(
      service.addStock(
        vendeur,
        { productId: PRODUCT, quantite: 4, prixUnitaire: 10 },
        now,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.addStock(
        vendeur,
        { productId: PRODUCT, quantite: 4, supplierId: B },
        now,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.recordArrival).toHaveBeenCalledTimes(1);
  });

  it('un envoi répété (même mouvement) ne compte qu’une fois', async () => {
    const { service, repository } = build();
    repository.findMovement.mockResolvedValue({
      id: 'm-9',
      productId: PRODUCT,
    });
    const result = await service.addStock(
      patron,
      { id: 'm-9', productId: PRODUCT, quantite: 4 },
      now,
    );
    expect(repository.recordArrival).not.toHaveBeenCalled();
    expect(result.mouvementId).toBe('m-9');
  });

  it('produit désactivé ou introuvable : refusé', async () => {
    const { service, repository } = build();
    repository.findProduct.mockResolvedValue({ ...savon, actif: false });
    await expect(
      service.addStock(patron, { productId: PRODUCT, quantite: 1 }, now),
    ).rejects.toThrow('introuvable');
  });
});

const query = (fields: Partial<ToCompleteQueryDto>): ToCompleteQueryDto =>
  Object.assign(new ToCompleteQueryDto(), fields);

describe('QuickAddService — à compléter', () => {
  const row = (over: Partial<ToCompleteRow>): ToCompleteRow => ({
    id: 'p',
    nom: 'Lait',
    imageUrl: null,
    unite: 'boîte',
    stock: 6,
    seuilAlerte: 0,
    coutConnu: false,
    derniereEntree: null,
    ...over,
  });

  it('dit pourquoi chaque produit est dans la liste, et qui l’a ajouté', async () => {
    const { service, repository } = build();
    repository.listToComplete.mockResolvedValue([
      row({
        id: 'a',
        derniereEntree: {
          motif: 'STOCK_DE_DEPART',
          userNom: 'Vendeur 1',
          parVendeur: true,
          occurredAt: now,
        },
      }),
      row({
        id: 'b',
        coutConnu: true,
        seuilAlerte: 5,
        derniereEntree: {
          motif: 'ARRIVAGE',
          userNom: 'Vendeur 2',
          parVendeur: true,
          occurredAt: now,
        },
      }),
    ]);
    const result = await service.toComplete(patron, query({}));
    expect(result.items[0]).toMatchObject({
      raisons: ['SANS_PRIX_ACHAT', 'SANS_SEUIL', 'AJOUT_PAR_VENDEUR'],
      ajoutePar: 'Vendeur 1',
    });
    expect(result.items[1]?.raisons).toEqual(['ARRIVAGE_A_VERIFIER']);
  });

  it('filtre par raison et compte le total', async () => {
    const { service, repository } = build();
    repository.listToComplete.mockResolvedValue([
      row({ id: 'a' }),
      row({ id: 'b', coutConnu: true, seuilAlerte: 0 }),
    ]);
    const result = await service.toComplete(
      patron,
      query({ raison: 'SANS_PRIX_ACHAT' }),
    );
    expect(result.total).toBe(1);
    expect(result.items.map((i) => i.id)).toEqual(['a']);
  });

  it('« vu » : le produit sort de la liste ; inconnu : introuvable', async () => {
    const { service, repository } = build();
    await expect(service.markSeen(patron, PRODUCT)).resolves.toBeUndefined();
    repository.markSeen.mockResolvedValue(false);
    await expect(service.markSeen(patron, PRODUCT)).rejects.toThrow(
      'introuvable',
    );
  });
});
