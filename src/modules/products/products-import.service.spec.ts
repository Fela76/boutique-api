import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import type { CategoryRef, UnitRef } from './import/import-rows';
import { ProductsImportService } from './products-import.service';
import {
  ImportConflictError,
  type IImportRepository,
} from './repositories/import-repository.interface';
import type { NewProduct } from './repositories/products-repository.interface';

const admin: AuthenticatedUser = {
  userId: 'u-1',
  sessionId: 's-1',
  boutiqueId: 'b-1',
  role: 'ADMIN',
  deviceId: null,
  mustChangePassword: false,
};

/** Faux dépôt en mémoire : enregistre ce que le service lui demande. */
class FakeImportRepository implements IImportRepository {
  units: UnitRef[] = [
    {
      id: 'u-piece',
      code: 'PIECE',
      nom: 'pièce',
      decimale: false,
      actif: true,
    },
    { id: 'u-kg', code: 'KG', nom: 'kg', decimale: true, actif: true },
  ];
  categories: CategoryRef[] = [
    { id: 'c-hyg', nom: 'Hygiène et beauté', actif: true },
  ];
  used = new Map<string, string>();
  created: NewProduct[] = [];
  barcodeQueries: string[][] = [];
  failWith: Error | null = null;

  listUnits() {
    return Promise.resolve(this.units);
  }
  listCategories() {
    return Promise.resolve(this.categories);
  }
  findUsedBarcodes(_boutiqueId: string, codes: readonly string[]) {
    this.barcodeQueries.push([...codes]);
    return Promise.resolve(this.used);
  }
  createMany(
    _boutiqueId: string,
    _userId: string,
    products: readonly NewProduct[],
  ) {
    if (this.failWith !== null) return Promise.reject(this.failWith);
    this.created.push(...products);
    return Promise.resolve(products.length);
  }
}

const file = (text: string) => Buffer.from(text, 'utf8');

const CSV = [
  'Nom;Unité;Prix minimum;Catégorie;Code-barres',
  'Savon Lux;pièce;2500;Hygiène et beauté;6001234567890',
  'Riz;kg;12000;;',
  'Mauvais;planche;abc;;',
].join('\n');

describe('ProductsImportService', () => {
  let repository: FakeImportRepository;
  let service: ProductsImportService;

  beforeEach(() => {
    repository = new FakeImportRepository();
    service = new ProductsImportService(repository);
  });

  it('importe les lignes valides et liste les lignes en erreur', async () => {
    const report = await service.run(admin, file(CSV), false);

    expect(report).toMatchObject({
      simulation: false,
      lignes: 3,
      valides: 2,
      importes: 2,
    });
    expect(report.erreurs).toEqual([
      expect.objectContaining({ ligne: 4, produit: 'Mauvais' }),
    ]);
    expect(report.erreurs[0]?.message).toContain('Unité « planche » inconnue.');
    expect(repository.created.map((p) => p.nom)).toEqual(['Savon Lux', 'Riz']);
    expect(repository.created[0]).toMatchObject({
      unitId: 'u-piece',
      categoryId: 'c-hyg',
      prixVente: null,
      prixMin: 2500n,
      prixGros: null,
      prixMinGros: null,
      codeBarres: '6001234567890',
    });
  });

  it('en simulation, vérifie sans rien enregistrer', async () => {
    const report = await service.run(admin, file(CSV), true);

    expect(report).toMatchObject({ simulation: true, valides: 2, importes: 0 });
    expect(report.erreurs).toHaveLength(1);
    expect(repository.created).toEqual([]);
  });

  it("n'enregistre rien quand aucune ligne n'est valide", async () => {
    const report = await service.run(
      admin,
      file('Nom;Unité;Prix\nA;planche;1\nB;planche;2'),
      false,
    );

    expect(report).toMatchObject({ lignes: 2, valides: 0, importes: 0 });
    expect(report.erreurs).toHaveLength(2);
    expect(repository.created).toEqual([]);
  });

  it('ne demande à la base que les codes-barres présents dans le fichier', async () => {
    await service.run(admin, file(CSV), true);

    expect(repository.barcodeQueries).toEqual([['6001234567890']]);
  });

  it('refuse un code-barres déjà porté par un produit actif, avec son nom', async () => {
    repository.used.set('6001234567890', 'Eau 1,5 l');

    const report = await service.run(admin, file(CSV), false);

    expect(report.valides).toBe(1);
    expect(report.erreurs.map((e) => e.ligne)).toEqual([2, 4]);
    expect(report.erreurs[0]?.message).toContain('« Eau 1,5 l »');
  });

  it('refuse une requête sans fichier', async () => {
    await expect(service.run(admin, undefined, false)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('transforme un fichier inutilisable en erreur claire, sans rien enregistrer', async () => {
    const error = await service
      .run(admin, file('Nom;Catégorie\nEau;Boissons'), false)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).message).toContain(
      'Colonne obligatoire manquante',
    );
    expect(repository.created).toEqual([]);
  });

  it("répond 409 si un code-barres est pris pendant l'enregistrement", async () => {
    repository.failWith = new ImportConflictError();

    await expect(service.run(admin, file(CSV), false)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('laisse remonter une panne inattendue', async () => {
    repository.failWith = new Error('base indisponible');

    await expect(service.run(admin, file(CSV), false)).rejects.toThrow(
      'base indisponible',
    );
  });
});
