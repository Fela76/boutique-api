import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { CategoriesService } from './categories.service';
import type {
  CategoryChanges,
  CategoryRow,
  ICategoriesRepository,
} from './repositories/categories-repository.interface';

const BOUTIQUE = 'b-1';
const AUTRE_BOUTIQUE = 'b-2';

const admin: AuthenticatedUser = {
  userId: 'u-1',
  sessionId: 's-1',
  boutiqueId: BOUTIQUE,
  role: 'ADMIN',
  deviceId: null,
  mustChangePassword: false,
};

/** Faux repository en mémoire : teste les règles sans base de données. */
class InMemoryCategoriesRepository implements ICategoriesRepository {
  rows: (CategoryRow & { boutiqueId: string })[] = [];
  private next = 1;

  seed(boutiqueId: string, nom: string, produits = 0): CategoryRow {
    const row = {
      id: `cat-${this.next++}`,
      boutiqueId,
      nom,
      actif: true,
      produits,
    };
    this.rows.push(row);
    return row;
  }

  list(boutiqueId: string): Promise<CategoryRow[]> {
    return Promise.resolve(
      this.rows
        .filter((row) => row.boutiqueId === boutiqueId)
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    );
  }

  create(boutiqueId: string, nom: string): Promise<CategoryRow> {
    return Promise.resolve(this.seed(boutiqueId, nom));
  }

  update(
    id: string,
    boutiqueId: string,
    changes: CategoryChanges,
  ): Promise<CategoryRow | null> {
    const row = this.rows.find(
      (r) => r.id === id && r.boutiqueId === boutiqueId,
    );
    if (row === undefined) {
      return Promise.resolve(null);
    }
    Object.assign(row, changes);
    return Promise.resolve(row);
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

describe('CategoriesService', () => {
  let repository: InMemoryCategoriesRepository;
  let service: CategoriesService;

  beforeEach(() => {
    repository = new InMemoryCategoriesRepository();
    service = new CategoriesService(repository);
  });

  describe('list', () => {
    it('ne renvoie que les catégories de la boutique, avec leur nombre de produits', async () => {
      repository.seed(BOUTIQUE, 'Boissons', 12);
      repository.seed(BOUTIQUE, 'Alimentation', 3);
      repository.seed(AUTRE_BOUTIQUE, 'Divers', 1);

      const result = await service.list(admin);

      expect(result.map((c) => [c.nom, c.produits])).toEqual([
        ['Alimentation', 3],
        ['Boissons', 12],
      ]);
    });
  });

  describe('create', () => {
    it('crée une catégorie active, nom nettoyé', async () => {
      const category = await service.create(admin, { nom: '  Boissons ' });

      expect(category).toMatchObject({
        nom: 'Boissons',
        actif: true,
        produits: 0,
      });
    });

    it('refuse un nom déjà pris, sans tenir compte de la casse ni des accents', async () => {
      repository.seed(BOUTIQUE, 'Hygiène et beauté');

      expect(
        await codeOf(service.create(admin, { nom: 'HYGIENE ET BEAUTE' })),
      ).toBe(ErrorCode.NAME_ALREADY_USED);
    });

    it('accepte un nom pris par une autre boutique', async () => {
      repository.seed(AUTRE_BOUTIQUE, 'Boissons');

      const category = await service.create(admin, { nom: 'Boissons' });

      expect(category.nom).toBe('Boissons');
    });

    it('refuse un nom vide', async () => {
      await expect(
        service.create(admin, { nom: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('update', () => {
    it('renomme une catégorie', async () => {
      const row = repository.seed(BOUTIQUE, 'Boisson', 4);

      const category = await service.update(admin, row.id, { nom: 'Boissons' });

      expect(category).toMatchObject({ nom: 'Boissons', produits: 4 });
    });

    it('désactive une catégorie qui contient des produits : ils restent, rien ne se supprime', async () => {
      const row = repository.seed(BOUTIQUE, 'Boissons', 12);

      const category = await service.update(admin, row.id, { actif: false });

      expect(category).toMatchObject({ actif: false, produits: 12 });
      expect(repository.rows).toHaveLength(1);
    });

    it('réactive une catégorie', async () => {
      const row = repository.seed(BOUTIQUE, 'Boissons');
      await service.update(admin, row.id, { actif: false });

      expect((await service.update(admin, row.id, { actif: true })).actif).toBe(
        true,
      );
    });

    it('autorise de changer la casse de son propre nom', async () => {
      const row = repository.seed(BOUTIQUE, 'divers');

      expect((await service.update(admin, row.id, { nom: 'Divers' })).nom).toBe(
        'Divers',
      );
    });

    it("refuse de prendre le nom d'une autre catégorie", async () => {
      repository.seed(BOUTIQUE, 'Boissons');
      const other = repository.seed(BOUTIQUE, 'Alimentation');

      expect(
        await codeOf(service.update(admin, other.id, { nom: 'boissons' })),
      ).toBe(ErrorCode.NAME_ALREADY_USED);
    });

    it("renvoie « introuvable » pour une catégorie d'une autre boutique", async () => {
      const foreign = repository.seed(AUTRE_BOUTIQUE, 'Divers');

      await expect(
        service.update(admin, foreign.id, { actif: false }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(foreign.actif).toBe(true);
    });
  });
});
