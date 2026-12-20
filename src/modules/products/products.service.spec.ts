import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type { CreateProductDto, ListProductsQueryDto } from './dto/product.dto';
import { internalEan13, isInternalEan13 } from './ean13';
import type { CatalogQueryDto } from './dto/catalog.dto';
import { ProductsService } from './products.service';
import type {
  CatalogRow,
  IProductsRepository,
  NewProduct,
  ProductChanges,
  ProductListFilters,
  ProductRow,
} from './repositories/products-repository.interface';

const BOUTIQUE = 'b-1';
const UNIT_PIECE = {
  id: 'u-piece',
  nom: 'pièce',
  decimale: false,
  actif: true,
};
const UNIT_KG = { id: 'u-kg', nom: 'kg', decimale: true, actif: true };
const UNIT_OFF = { id: 'u-off', nom: 'lot', decimale: false, actif: false };

const admin: AuthenticatedUser = {
  userId: 'u-1',
  sessionId: 's-1',
  boutiqueId: BOUTIQUE,
  role: 'ADMIN',
  deviceId: null,
  mustChangePassword: false,
};
const vendeur: AuthenticatedUser = { ...admin, userId: 'u-2', role: 'VENDEUR' };

interface PriceLine {
  productId: string;
  prixVente: bigint | null;
  prixAchat: bigint;
  userId: string;
}

/** Faux repository en mémoire : teste les règles sans base de données. */
class InMemoryProductsRepository implements IProductsRepository {
  rows: ProductRow[] = [];
  history: PriceLine[] = [];
  lastFilters: ProductListFilters | null = null;
  units = [UNIT_PIECE, UNIT_KG, UNIT_OFF];
  categories = [
    { id: 'c-ok', actif: true },
    { id: 'c-off', actif: false },
  ];
  suppliers = [{ id: 's-ok', actif: true }];
  private next = 1;

  add(partial: Partial<ProductRow> & { nom: string }): ProductRow {
    const row: ProductRow = {
      id: `p-${this.next++}`,
      unit: UNIT_PIECE,
      category: null,
      supplierId: null,
      prixVente: 1000n,
      prixMin: null,
      prixGros: null,
      prixMinGros: null,
      prixAchat: 700n,
      coutRevient: 650n,
      seuilAlerte: 0,
      datePeremption: null,
      codeBarres: null,
      imageUrl: null,
      codeInterne: false,
      actif: true,
      stock: 0,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      ...partial,
    };
    this.rows.push(row);
    return row;
  }

  list(_boutiqueId: string, filters: ProductListFilters) {
    this.lastFilters = filters;
    return Promise.resolve({ items: this.rows, total: this.rows.length });
  }

  findById(id: string) {
    return Promise.resolve(this.rows.find((r) => r.id === id) ?? null);
  }

  findActiveByBarcode(_boutiqueId: string, code: string) {
    const product = this.rows.find((r) => r.actif && r.codeBarres === code);
    return Promise.resolve(
      product === undefined ? null : { product, packaging: null },
    );
  }

  findBarcodeOwner(_boutiqueId: string, code: string, exclude?: string) {
    const owner = this.rows.find(
      (r) => r.actif && r.codeBarres === code && r.id !== exclude,
    );
    return Promise.resolve(
      owner === undefined ? null : { productId: owner.id, nom: owner.nom },
    );
  }

  findUnit(id: string) {
    return Promise.resolve(this.units.find((u) => u.id === id) ?? null);
  }
  findCategory(id: string) {
    return Promise.resolve(this.categories.find((c) => c.id === id) ?? null);
  }
  findSupplier(id: string) {
    return Promise.resolve(this.suppliers.find((s) => s.id === id) ?? null);
  }

  create(_boutiqueId: string, userId: string, data: NewProduct) {
    const unit = this.units.find((u) => u.id === data.unitId) ?? UNIT_PIECE;
    const row = this.add({
      nom: data.nom,
      unit,
      supplierId: data.supplierId,
      prixVente: data.prixVente,
      prixAchat: data.prixAchat,
      coutRevient: 0n,
      seuilAlerte: data.seuilAlerte,
      datePeremption: data.datePeremption,
      codeBarres: data.codeBarres,
      imageUrl: data.imageUrl,
    });
    this.history.push({
      productId: row.id,
      prixVente: row.prixVente,
      prixAchat: row.prixAchat,
      userId,
    });
    return Promise.resolve(row);
  }

  packagingsOf: Record<string, CatalogRow['packagings']> = {};

  listCatalog(_boutiqueId: string, page: { skip: number; take: number }) {
    const active = this.rows.filter((row) => row.actif);
    const items: CatalogRow[] = active
      .slice(page.skip, page.skip + page.take)
      .map((row) => ({
        id: row.id,
        nom: row.nom,
        unitId: row.unit.id,
        categoryId: row.category?.id ?? null,
        supplierId: row.supplierId,
        prixVente: row.prixVente,
        prixMin: row.prixMin,
        prixGros: null,
        prixMinGros: null,
        prixAchat: row.prixAchat,
        coutRevient: row.coutRevient,
        seuilAlerte: row.seuilAlerte,
        codeBarres: row.codeBarres,
        imageUrl: row.imageUrl,
        createdAt: new Date('2026-01-01T00:00:00Z'),
        stock: row.stock,
        packagings: this.packagingsOf[row.id] ?? [],
      }));
    return Promise.resolve({ items, total: active.length });
  }

  assignInternalCode(id: string) {
    const row = this.rows.find((r) => r.id === id);
    if (row === undefined) return Promise.resolve(null);
    const taken = this.rows.filter((r) => r.codeInterne).length;
    row.codeBarres = internalEan13(taken + 1, 0);
    row.codeInterne = true;
    return Promise.resolve(row);
  }

  update(
    id: string,
    _boutiqueId: string,
    userId: string,
    changes: ProductChanges,
    recordPrice: boolean,
  ) {
    const row = this.rows.find((r) => r.id === id);
    if (row === undefined) return Promise.resolve(null);
    const { categoryId: _categoryId, ...rest } = changes;
    Object.assign(row, rest);
    if (recordPrice) {
      this.history.push({
        productId: id,
        prixVente: row.prixVente,
        prixAchat: row.prixAchat,
        userId,
      });
    }
    return Promise.resolve(row);
  }
}

async function failureOf(
  promise: Promise<unknown>,
): Promise<AppException | Error | null> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  return null;
}

const baseDto: CreateProductDto = {
  nom: 'Savon Lux 125 g',
  unitId: UNIT_PIECE.id,
  prixVente: 2500,
};

const images = {
  store: jest.fn((dataUrl: string) =>
    Promise.resolve(`https://res.cloudinary.com/demo/${dataUrl.length}.jpg`),
  ),
};

describe('ProductsService', () => {
  let repository: InMemoryProductsRepository;
  let service: ProductsService;

  beforeEach(() => {
    repository = new InMemoryProductsRepository();
    service = new ProductsService(repository, images);
  });

  describe('photo', () => {
    it('envoie une photo de l’appareil au service d’images et ne garde que l’adresse', async () => {
      const product = await service.create(admin, {
        ...baseDto,
        imageUrl: 'data:image/jpeg;base64,AAAA',
      });

      expect(product.imageUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
      expect(images.store).toHaveBeenCalledWith('data:image/jpeg;base64,AAAA');
    });

    it('une adresse déjà en ligne reste telle quelle', async () => {
      images.store.mockClear();
      const product = await service.create(admin, {
        ...baseDto,
        imageUrl: 'https://exemple.com/a.jpg',
      });

      expect(product.imageUrl).toBe('https://exemple.com/a.jpg');
      expect(images.store).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('crée un produit et écrit la première ligne de l’historique des prix', async () => {
      const product = await service.create(admin, {
        ...baseDto,
        prixAchat: 1800,
        seuilAlerte: 5,
        codeBarres: ' 6001234567890 ',
        datePeremption: '2027-03-31',
        categoryId: 'c-ok',
        supplierId: 's-ok',
      });

      expect(product).toMatchObject({
        nom: 'Savon Lux 125 g',
        prixVente: 2500,
        prixAchat: 1800,
        seuilAlerte: 5,
        codeBarres: '6001234567890',
        datePeremption: '2027-03-31',
        actif: true,
        etatStock: 'EPUISE',
      });
      expect(repository.history).toEqual([
        {
          productId: product.id,
          prixVente: 2500n,
          prixAchat: 1800n,
          userId: 'u-1',
        },
      ]);
    });

    it('refuse une unité inconnue ou désactivée', async () => {
      expect(
        await failureOf(service.create(admin, { ...baseDto, unitId: 'nope' })),
      ).toBeInstanceOf(BadRequestException);
      expect(
        await failureOf(
          service.create(admin, { ...baseDto, unitId: UNIT_OFF.id }),
        ),
      ).toBeInstanceOf(BadRequestException);
    });

    it('refuse une catégorie ou un fournisseur inconnu ou désactivé', async () => {
      expect(
        await failureOf(
          service.create(admin, { ...baseDto, categoryId: 'c-off' }),
        ),
      ).toBeInstanceOf(BadRequestException);
      expect(
        await failureOf(
          service.create(admin, { ...baseDto, supplierId: 'inconnu' }),
        ),
      ).toBeInstanceOf(BadRequestException);
    });

    it('RG-17 : refuse un seuil décimal sur une unité entière', async () => {
      const error = await failureOf(
        service.create(admin, { ...baseDto, seuilAlerte: 2.5 }),
      );

      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe(ErrorCode.DECIMAL_NOT_ALLOWED);
      expect((error as AppException).details).toEqual({ unit: 'pièce' });
    });

    it('RG-17 : accepte un seuil décimal sur une unité au poids', async () => {
      const product = await service.create(admin, {
        ...baseDto,
        unitId: UNIT_KG.id,
        seuilAlerte: 2.5,
      });

      expect(product.seuilAlerte).toBe(2.5);
    });

    it('RG-15 : refuse un code-barres déjà porté par un produit actif, avec son nom', async () => {
      const owner = repository.add({ nom: 'Eau 1,5 l', codeBarres: '123456' });

      const error = await failureOf(
        service.create(admin, { ...baseDto, codeBarres: '123456' }),
      );

      expect((error as AppException).code).toBe(ErrorCode.BARCODE_ALREADY_USED);
      expect((error as AppException).message).toContain('Eau 1,5 l');
      expect((error as AppException).details).toEqual({ productId: owner.id });
    });

    it('RG-15 : reprend le code d’un produit désactivé', async () => {
      repository.add({ nom: 'Ancien', codeBarres: '123456', actif: false });

      const product = await service.create(admin, {
        ...baseDto,
        codeBarres: '123456',
      });

      expect(product.codeBarres).toBe('123456');
    });

    it('traite un code vide comme absent', async () => {
      const product = await service.create(admin, {
        ...baseDto,
        codeBarres: '   ',
      });

      expect(product.codeBarres).toBeNull();
    });
  });

  describe('coûts (products.read-cost)', () => {
    it("l'admin voit prix d'achat et coût de revient", async () => {
      const row = repository.add({ nom: 'Riz 25 kg' });

      const product = await service.get(admin, row.id);

      expect(product.prixAchat).toBe(700);
      expect(product.coutRevient).toBe(650);
    });

    it('le vendeur ne les voit pas : les champs sont absents, pas à zéro', async () => {
      const row = repository.add({ nom: 'Riz 25 kg' });

      const product = await service.get(vendeur, row.id);
      const list = await service.list(vendeur, {
        skip: 0,
        limit: 20,
        page: 1,
        sortOrder: 'asc',
      });

      expect(product).not.toHaveProperty('prixAchat');
      expect(product).not.toHaveProperty('coutRevient');
      expect(list.items[0]).not.toHaveProperty('prixAchat');
      expect(product.prixVente).toBe(1000);
    });
  });

  describe('update', () => {
    it('un changement de prix s’ajoute à l’historique', async () => {
      const row = repository.add({
        nom: 'Riz',
        prixVente: 1000n,
        prixMin: null,
        prixGros: null,
        prixMinGros: null,
        prixAchat: 700n,
      });

      await service.update(admin, row.id, { prixVente: 1200 });

      expect(repository.history).toEqual([
        {
          productId: row.id,
          prixVente: 1200n,
          prixAchat: 700n,
          userId: 'u-1',
        },
      ]);
    });

    it('sans changement de prix, pas de ligne d’historique', async () => {
      const row = repository.add({ nom: 'Riz', prixVente: 1000n });

      await service.update(admin, row.id, {
        nom: 'Riz parfumé',
        prixVente: 1000,
      });

      expect(repository.history).toHaveLength(0);
      expect(row.nom).toBe('Riz parfumé');
    });

    it('désactive un produit sans le supprimer', async () => {
      const row = repository.add({ nom: 'Riz' });

      const product = await service.update(admin, row.id, { actif: false });

      expect(product.actif).toBe(false);
      expect(repository.rows).toHaveLength(1);
    });

    it('RG-17 : vérifie le seuil par rapport à l’unité du produit', async () => {
      const row = repository.add({ nom: 'Riz' });

      const error = await failureOf(
        service.update(admin, row.id, { seuilAlerte: 1.5 }),
      );

      expect((error as AppException).code).toBe(ErrorCode.DECIMAL_NOT_ALLOWED);
    });

    it('RG-15 : refuse de prendre le code d’un autre produit actif', async () => {
      repository.add({ nom: 'Eau', codeBarres: '111111' });
      const row = repository.add({ nom: 'Riz' });

      const error = await failureOf(
        service.update(admin, row.id, { codeBarres: '111111' }),
      );

      expect((error as AppException).code).toBe(ErrorCode.BARCODE_ALREADY_USED);
    });

    it('autorise de garder son propre code', async () => {
      const row = repository.add({ nom: 'Eau', codeBarres: '111111' });

      const product = await service.update(admin, row.id, {
        codeBarres: '111111',
        nom: 'Eau 1 l',
      });

      expect(product.codeBarres).toBe('111111');
    });

    it('RG-15 : refuse de réactiver un produit dont le code est repris', async () => {
      repository.add({ nom: 'Nouveau', codeBarres: '222222' });
      const old = repository.add({
        nom: 'Ancien',
        codeBarres: '222222',
        actif: false,
      });

      const error = await failureOf(
        service.update(admin, old.id, { actif: true }),
      );

      expect((error as AppException).code).toBe(ErrorCode.BARCODE_ALREADY_USED);
    });

    it('efface le code avec null', async () => {
      const row = repository.add({ nom: 'Eau', codeBarres: '111111' });

      const product = await service.update(admin, row.id, { codeBarres: null });

      expect(product.codeBarres).toBeNull();
    });

    it('renvoie « introuvable » pour un produit inconnu', async () => {
      await expect(
        service.update(admin, 'nope', { actif: false }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('code interne (PRD-03)', () => {
    it('donne un EAN-13 interne valide à un produit sans code', async () => {
      const row = repository.add({ nom: 'Riz en vrac' });

      const product = await service.generateInternalCode(admin, row.id);

      expect(product.codeInterne).toBe(true);
      expect(product.codeBarres).not.toBeNull();
      expect(isInternalEan13(product.codeBarres ?? '')).toBe(true);
    });

    it('donne des codes différents à deux produits', async () => {
      const a = repository.add({ nom: 'A' });
      const b = repository.add({ nom: 'B' });

      const first = await service.generateInternalCode(admin, a.id);
      const second = await service.generateInternalCode(admin, b.id);

      expect(first.codeBarres).not.toBe(second.codeBarres);
    });

    it("n'écrase jamais un code existant", async () => {
      const row = repository.add({ nom: 'Eau', codeBarres: '6001234567890' });

      await expect(
        service.generateInternalCode(admin, row.id),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(row.codeBarres).toBe('6001234567890');
    });

    it('renvoie « introuvable » pour un produit inconnu', async () => {
      await expect(
        service.generateInternalCode(admin, 'nope'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('un code saisi à la main remplace le code interne et lève le drapeau', async () => {
      const row = repository.add({ nom: 'Riz' });
      await service.generateInternalCode(admin, row.id);

      const product = await service.update(admin, row.id, {
        codeBarres: '6009876543210',
      });

      expect(product.codeBarres).toBe('6009876543210');
      expect(product.codeInterne).toBe(false);
    });
  });

  describe('catalogue pour l’appareil (SYN-03)', () => {
    const query = (page = 1, limit = 500) =>
      ({ page, limit, skip: (page - 1) * limit }) as CatalogQueryDto;

    it('renvoie les produits actifs avec leurs conditionnements et leur stock', async () => {
      const riz = repository.add({
        nom: 'Riz 25 kg',
        stock: 40,
        codeBarres: '600',
      });
      repository.add({ nom: 'Ancien', actif: false });
      repository.packagingsOf[riz.id] = [
        {
          id: 'k1',
          nom: 'Sac',
          quantiteBase: 25,
          prixVente: 250000n,
          prixMin: null,
          prixGros: null,
          prixMinGros: null,
          codeBarres: '601',
        },
      ];

      const result = await service.catalog(admin, query());

      expect(result.total).toBe(1);
      expect(result.items).toEqual([
        expect.objectContaining({
          id: riz.id,
          nom: 'Riz 25 kg',
          stock: 40,
          codeBarres: '600',
          prixVente: 1000,
          conditionnements: [
            {
              id: 'k1',
              nom: 'Sac',
              quantiteBase: 25,
              prixVente: 250000,
              prixMin: null,
              prixGros: null,
              prixMinGros: null,
              codeBarres: '601',
            },
          ],
        }),
      ]);
    });

    it("l'admin reçoit les coûts, le vendeur jamais : ils ne sont pas copiés sur son appareil (SYN-04)", async () => {
      repository.add({ nom: 'Riz' });

      const [forAdmin] = (await service.catalog(admin, query())).items;
      const [forSeller] = (await service.catalog(vendeur, query())).items;

      expect(forAdmin).toMatchObject({ prixAchat: 700, coutRevient: 650 });
      expect(forSeller).not.toHaveProperty('prixAchat');
      expect(forSeller).not.toHaveProperty('coutRevient');
      expect(forSeller?.prixVente).toBe(1000);
    });

    it('un prix de gros absent reste null', async () => {
      const eau = repository.add({ nom: 'Eau' });
      repository.packagingsOf[eau.id] = [
        {
          id: 'k2',
          nom: 'Pack',
          quantiteBase: 6,
          prixVente: null,
          prixMin: null,
          prixGros: null,
          prixMinGros: null,
          codeBarres: null,
        },
      ];

      const [item] = (await service.catalog(admin, query())).items;

      expect(item?.conditionnements[0]).toMatchObject({
        prixVente: null,
        prixMin: null,
        prixGros: null,
        prixMinGros: null,
        codeBarres: null,
      });
    });

    it('découpe en pages et garde le total', async () => {
      for (let i = 1; i <= 5; i += 1) repository.add({ nom: `Produit ${i}` });

      const second = await service.catalog(admin, query(2, 2));

      expect(second.total).toBe(5);
      expect(second.items.map((item) => item.nom)).toEqual([
        'Produit 3',
        'Produit 4',
      ]);
      expect(second.page).toBe(2);
      expect(second.totalPages).toBe(3);
    });
  });

  describe('by-barcode', () => {
    it('trouve un produit actif par son code', async () => {
      repository.add({ nom: 'Eau', codeBarres: '111111' });

      const result = await service.findByBarcode(admin, ' 111111 ');

      expect(result.produit.nom).toBe('Eau');
      expect(result.conditionnement).toBeNull();
    });

    it('ne trouve pas un produit désactivé', async () => {
      repository.add({ nom: 'Eau', codeBarres: '111111', actif: false });

      await expect(
        service.findByBarcode(admin, '111111'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('list', () => {
    const query = (
      extra: Partial<ListProductsQueryDto>,
    ): ListProductsQueryDto => ({
      page: 2,
      limit: 10,
      skip: 10,
      sortOrder: 'asc',
      ...extra,
    });

    it('transmet les filtres au repository, tri par nom par défaut', async () => {
      await service.list(
        admin,
        query({
          search: 'sav',
          etatStock: 'FAIBLE',
          sansFournisseur: true,
          actif: true,
        }),
      );

      expect(repository.lastFilters).toEqual({
        search: 'sav',
        stockState: 'FAIBLE',
        withoutSupplier: true,
        actif: true,
        sortBy: 'nom',
        sortOrder: 'asc',
        skip: 10,
        take: 10,
      });
    });

    it('refuse un tri inconnu', async () => {
      await expect(
        service.list(admin, query({ sortBy: 'prixAchat' })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
