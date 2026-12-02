import { NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import {
  CreateSupplierDto,
  ListSuppliersQueryDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';
import type {
  ISuppliersRepository,
  NewSupplier,
  SupplierChanges,
  SupplierListFilters,
  SupplierRow,
} from './repositories/suppliers-repository.interface';
import { SuppliersService } from './suppliers.service';

const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
} as unknown as AuthenticatedUser;

function row(partial: Partial<SupplierRow> = {}): SupplierRow {
  return {
    id: 's1',
    nom: 'Grossiste Diallo',
    contact: 'Mamadou',
    telephone: '622 00 00 00',
    quartier: 'Madina',
    adresse: null,
    email: null,
    actif: true,
    dette: 150000n,
    achats: 4,
    createdAt: new Date('2026-12-02T09:00:00Z'),
    ...partial,
  };
}

class FakeRepository implements ISuppliersRepository {
  filters: SupplierListFilters | undefined;
  created: NewSupplier | undefined;
  changes: SupplierChanges | undefined;
  constructor(private readonly found: SupplierRow | null = row()) {}

  list(_boutiqueId: string, filters: SupplierListFilters) {
    this.filters = filters;
    return Promise.resolve({ items: [row()], total: 1 });
  }

  summary() {
    return Promise.resolve({ totalDette: 325000n, avecDette: 3 });
  }

  findById() {
    return Promise.resolve(this.found);
  }

  create(_boutiqueId: string, input: NewSupplier) {
    this.created = input;
    return Promise.resolve(row({ ...input, dette: 0n, achats: 0 }));
  }

  update(_id: string, _boutiqueId: string, changes: SupplierChanges) {
    this.changes = changes;
    return Promise.resolve(this.found === null ? null : row(changes));
  }
}

const query = (partial: Partial<ListSuppliersQueryDto> = {}) =>
  Object.assign(new ListSuppliersQueryDto(), partial);
const createDto = (partial: Partial<CreateSupplierDto> = {}) =>
  Object.assign(new CreateSupplierDto(), {
    nom: 'Grossiste Diallo',
    ...partial,
  });
const updateDto = (partial: Partial<UpdateSupplierDto>) =>
  Object.assign(new UpdateSupplierDto(), partial);

describe('SuppliersService', () => {
  it('liste avec ce qu’on doit à chacun, en nombre de GNF', async () => {
    const page = await new SuppliersService(new FakeRepository()).list(
      admin,
      query(),
    );

    expect(page.items[0]).toMatchObject({
      id: 's1',
      nom: 'Grossiste Diallo',
      dette: 150000,
      achats: 4,
      createdAt: '2026-12-02T09:00:00.000Z',
    });
    expect(page).toMatchObject({ total: 1, page: 1, limit: 20 });
  });

  it('transmet recherche, statut, filtre « avec dette », tri et pagination', async () => {
    const repository = new FakeRepository();

    await new SuppliersService(repository).list(
      admin,
      query({
        search: 'diallo',
        actif: true,
        avecDette: true,
        sortBy: 'dette',
        sortOrder: 'desc',
        page: 3,
        limit: 10,
      }),
    );

    expect(repository.filters).toEqual({
      search: 'diallo',
      actif: true,
      avecDette: true,
      sortBy: 'dette',
      sortOrder: 'desc',
      skip: 20,
      take: 10,
    });
  });

  it('sans filtre : par nom croissant, actifs et désactivés', async () => {
    const repository = new FakeRepository();

    await new SuppliersService(repository).list(admin, query());

    expect(repository.filters).toEqual({
      sortBy: 'nom',
      sortOrder: 'asc',
      skip: 0,
      take: 20,
    });
  });

  it('le résumé donne le total dû et le nombre de fournisseurs concernés', async () => {
    expect(
      await new SuppliersService(new FakeRepository()).summary(admin),
    ).toEqual({
      totalDette: 325000,
      avecDette: 3,
    });
  });

  it('une fiche inconnue ou d’une autre boutique : 404', async () => {
    const service = new SuppliersService(new FakeRepository(null));

    await expect(service.get(admin, 'zz')).rejects.toThrow(NotFoundException);
    await expect(
      service.update(admin, 'zz', updateDto({ nom: 'Autre' })),
    ).rejects.toThrow(NotFoundException);
  });

  it('crée une fiche : nom nettoyé, champs vides ou blancs deviennent « pas de valeur »', async () => {
    const repository = new FakeRepository();

    const created = await new SuppliersService(repository).create(
      admin,
      createDto({
        nom: '  Grossiste Diallo ',
        contact: '   ',
        telephone: ' 622 00 00 00 ',
        quartier: null,
      }),
    );

    expect(repository.created).toEqual({
      nom: 'Grossiste Diallo',
      contact: null,
      telephone: '622 00 00 00',
      quartier: null,
      adresse: null,
      email: null,
    });
    expect(created).toMatchObject({ dette: 0, achats: 0 });
  });

  it('modifie seulement ce qui est envoyé ; vider un champ l’efface', async () => {
    const repository = new FakeRepository();

    await new SuppliersService(repository).update(
      admin,
      's1',
      updateDto({ telephone: '', quartier: ' Kaloum ' }),
    );

    expect(repository.changes).toEqual({ telephone: null, quartier: 'Kaloum' });
  });

  it('désactive une fiche sans la supprimer', async () => {
    const repository = new FakeRepository();

    const result = await new SuppliersService(repository).update(
      admin,
      's1',
      updateDto({ actif: false }),
    );

    expect(repository.changes).toEqual({ actif: false });
    expect(result.actif).toBe(false);
  });
});
