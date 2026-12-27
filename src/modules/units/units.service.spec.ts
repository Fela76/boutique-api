import { NotFoundException } from '@nestjs/common';
import type { Unit } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import type {
  IUnitsRepository,
  NewUnit,
  UnitChanges,
} from './repositories/units-repository.interface';
import { UnitsService } from './units.service';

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
class InMemoryUnitsRepository implements IUnitsRepository {
  units: Unit[] = [];
  private next = 1;

  seed(boutiqueId: string, code: string, nom: string, decimale = false): Unit {
    const unit = this.build(boutiqueId, { code, nom, decimale });
    this.units.push(unit);
    return unit;
  }

  list(boutiqueId: string): Promise<Unit[]> {
    return Promise.resolve(
      this.units
        .filter((unit) => unit.boutiqueId === boutiqueId)
        .sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, 'fr')),
    );
  }

  create(boutiqueId: string, data: NewUnit): Promise<Unit> {
    const unit = this.build(boutiqueId, data);
    this.units.push(unit);
    return Promise.resolve(unit);
  }

  update(
    id: string,
    boutiqueId: string,
    changes: UnitChanges,
  ): Promise<Unit | null> {
    const unit = this.units.find(
      (u) => u.id === id && u.boutiqueId === boutiqueId,
    );
    if (unit === undefined) {
      return Promise.resolve(null);
    }
    Object.assign(unit, changes);
    return Promise.resolve(unit);
  }

  private build(boutiqueId: string, data: NewUnit): Unit {
    const id = `unit-${this.next++}`;
    return {
      id,
      boutiqueId,
      ...data,
      ordre: data.ordre ?? 0,
      actif: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      changeSeq: 0n,
    };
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

describe('UnitsService', () => {
  let repository: InMemoryUnitsRepository;
  let service: UnitsService;

  beforeEach(() => {
    repository = new InMemoryUnitsRepository();
    service = new UnitsService(repository);
  });

  describe('list', () => {
    it('ne renvoie que les unités de la boutique, actives ou non', async () => {
      repository.seed(BOUTIQUE, 'KG', 'kg', true);
      const inactive = repository.seed(BOUTIQUE, 'LOT', 'lot');
      inactive.actif = false;
      repository.seed(AUTRE_BOUTIQUE, 'SAC', 'sac');

      const result = await service.list(admin);

      expect(result.map((u) => u.nom)).toEqual(['kg', 'lot']);
      expect(result.find((u) => u.nom === 'lot')?.actif).toBe(false);
    });
  });

  describe('create', () => {
    it('crée une unité entière avec un code déduit du nom', async () => {
      const unit = await service.create(admin, {
        nom: ' Planche ',
        decimale: false,
      });

      expect(unit).toMatchObject({
        code: 'PLANCHE',
        nom: 'Planche',
        decimale: false,
        actif: true,
      });
    });

    it('garde ordre 0 quand la boutique n’a pas d’ordre (profil GENERAL)', async () => {
      repository.seed(BOUTIQUE, 'SAC', 'sac');
      const unit = await service.create(admin, {
        nom: 'planche',
        decimale: false,
      });

      expect(unit.ordre).toBe(0);
    });

    it('met la nouvelle unité à la suite quand la boutique a un ordre (profil ELECTRONIQUE)', async () => {
      const first = repository.seed(BOUTIQUE, 'PIECE', 'pièce');
      first.ordre = 1;
      const second = repository.seed(BOUTIQUE, 'PAIRE', 'paire');
      second.ordre = 2;

      const unit = await service.create(admin, {
        nom: 'planche',
        decimale: false,
      });
      const listed = await service.list(admin);

      expect(unit.ordre).toBe(3);
      expect(listed.map((u) => u.nom)).toEqual(['pièce', 'paire', 'planche']);
    });

    it('garde le choix décimal', async () => {
      const unit = await service.create(admin, { nom: 'fût', decimale: true });

      expect(unit.code).toBe('FUT');
      expect(unit.decimale).toBe(true);
    });

    it('refuse un nom déjà pris, sans tenir compte de la casse ni des accents', async () => {
      repository.seed(BOUTIQUE, 'BOITE', 'boîte');

      expect(
        await codeOf(service.create(admin, { nom: 'BOITE', decimale: false })),
      ).toBe(ErrorCode.NAME_ALREADY_USED);
      expect(
        await codeOf(
          service.create(admin, { nom: ' Boîte ', decimale: false }),
        ),
      ).toBe(ErrorCode.NAME_ALREADY_USED);
    });

    it('accepte un nom pris par une autre boutique', async () => {
      repository.seed(AUTRE_BOUTIQUE, 'SAC', 'sac');

      const unit = await service.create(admin, { nom: 'sac', decimale: false });

      expect(unit.code).toBe('SAC');
    });

    it('numérote le code quand une unité renommée garde le sien', async () => {
      repository.seed(BOUTIQUE, 'PIECE', 'unité');

      const unit = await service.create(admin, {
        nom: 'pièce',
        decimale: false,
      });

      expect(unit.code).toBe('PIECE_2');
    });

    it('refuse un nom sans lettre ni chiffre', async () => {
      await expect(
        service.create(admin, { nom: '---', decimale: false }),
      ).rejects.toThrow('au moins une lettre ou un chiffre');
    });
  });

  describe('update', () => {
    it('renomme sans toucher au code ni au caractère décimal', async () => {
      const kg = repository.seed(BOUTIQUE, 'KG', 'kg', true);

      const unit = await service.update(admin, kg.id, { nom: 'kilo' });

      expect(unit).toMatchObject({ code: 'KG', nom: 'kilo', decimale: true });
    });

    it('désactive et réactive une unité', async () => {
      const lot = repository.seed(BOUTIQUE, 'LOT', 'lot');

      expect(
        (await service.update(admin, lot.id, { actif: false })).actif,
      ).toBe(false);
      expect((await service.update(admin, lot.id, { actif: true })).actif).toBe(
        true,
      );
    });

    it('autorise de garder son propre nom en changeant la casse', async () => {
      const kg = repository.seed(BOUTIQUE, 'KG', 'kg', true);

      const unit = await service.update(admin, kg.id, { nom: 'KG' });

      expect(unit.nom).toBe('KG');
    });

    it("refuse de prendre le nom d'une autre unité", async () => {
      repository.seed(BOUTIQUE, 'KG', 'kg', true);
      const g = repository.seed(BOUTIQUE, 'G', 'g', true);

      expect(await codeOf(service.update(admin, g.id, { nom: 'KG' }))).toBe(
        ErrorCode.NAME_ALREADY_USED,
      );
    });

    it("renvoie « introuvable » pour une unité d'une autre boutique", async () => {
      const foreign = repository.seed(AUTRE_BOUTIQUE, 'SAC', 'sac');

      await expect(
        service.update(admin, foreign.id, { actif: false }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(foreign.actif).toBe(true);
    });
  });
});
