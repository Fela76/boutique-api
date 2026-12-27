import { Prisma, type Boutique } from '@prisma/client';
import type { IImageStorage } from '../../common/images/image-storage';
import type { AuthenticatedUser } from '../../types/auth';
import { BoutiqueService, changesOf } from './boutique.service';
import type {
  BoutiqueActor,
  BoutiqueChanges,
  IBoutiqueRepository,
} from './repositories/boutique-repository.interface';

const NOW = new Date('2026-12-19T10:00:00Z');
const BOUTIQUE_ID = '0193a1f2-0000-7000-8000-00000000b001';

function makeBoutique(overrides: Partial<Boutique> = {}): Boutique {
  return {
    id: BOUTIQUE_ID,
    nom: 'Chez Mariam',
    profil: 'GENERAL',
    adresse: 'Marché Madina',
    telephone: '622000000',
    logoUrl: null,
    messageRecu: 'Merci de votre visite',
    plafondRemisePct: 5,
    slogan: null,
    quartier: null,
    ville: 'Conakry',
    telephone2: null,
    whatsapp: null,
    email: 'mariam@example.com',
    rccm: 'RCCM-123',
    nif: 'NIF-456',
    recuAfficheLogo: true,
    recuAfficheAdresse: true,
    recuAfficheTelephones: true,
    recuAfficheLegal: false,
    recuAfficheQr: true,
    recuLargeurMm: 80,
    moyensPaiement: ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'],
    numeroMarchand: '622111111',
    seuilParDefaut: new Prisma.Decimal(0),
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

class FakeRepository implements IBoutiqueRepository {
  boutique = makeBoutique();
  lastChanges: BoutiqueChanges | null = null;
  lastActor: BoutiqueActor | null = null;
  findById(): Promise<Boutique | null> {
    return Promise.resolve(this.boutique);
  }
  update(
    _id: string,
    changes: BoutiqueChanges,
    actor: BoutiqueActor,
  ): Promise<Boutique> {
    this.lastChanges = changes;
    this.lastActor = actor;
    this.boutique = { ...this.boutique, ...changes };
    return Promise.resolve(this.boutique);
  }
}

const storage: IImageStorage = {
  store: (dataUrl) => Promise.resolve(`https://cdn.example/${dataUrl.length}`),
};

const admin: AuthenticatedUser = {
  userId: 'u1',
  sessionId: 's1',
  boutiqueId: BOUTIQUE_ID,
  role: 'ADMIN',
  deviceId: null,
  mustChangePassword: false,
};
const vendeur: AuthenticatedUser = { ...admin, userId: 'u2', role: 'VENDEUR' };

describe('changesOf', () => {
  it('un texte vide efface une valeur facultative, le nom reste', () => {
    expect(
      changesOf({ nom: '  Chez Mariam ', slogan: '   ', quartier: ' Madina ' }),
    ).toEqual({ nom: 'Chez Mariam', slogan: null, quartier: 'Madina' });
  });

  it('ne touche pas aux champs non envoyés', () => {
    expect(changesOf({ recuAfficheQr: false })).toEqual({
      recuAfficheQr: false,
    });
  });
});

describe('BoutiqueService', () => {
  it('l’admin reçoit tout', async () => {
    const service = new BoutiqueService(new FakeRepository(), storage);
    const shop = await service.get(admin);
    expect(shop.email).toBe('mariam@example.com');
    expect(shop.rccm).toBe('RCCM-123');
    expect(shop.moyensPaiement).toHaveLength(3);
  });

  it('le vendeur ne reçoit ni l’e-mail ni RCCM/NIF tant que le reçu ne les affiche pas', async () => {
    const repository = new FakeRepository();
    const service = new BoutiqueService(repository, storage);
    const hidden = await service.get(vendeur);
    expect(hidden.email).toBeNull();
    expect(hidden.rccm).toBeNull();
    expect(hidden.nif).toBeNull();
    expect(hidden.numeroMarchand).toBe('622111111');

    repository.boutique = makeBoutique({ recuAfficheLegal: true });
    const shown = await service.get(vendeur);
    expect(shown.rccm).toBe('RCCM-123');
    expect(shown.email).toBeNull();
  });

  it('renvoie le profil de la boutique, à l’admin comme au vendeur', async () => {
    const repository = new FakeRepository();
    repository.boutique = makeBoutique({ profil: 'ELECTRONIQUE' });
    const service = new BoutiqueService(repository, storage);
    expect((await service.get(admin)).profil).toBe('ELECTRONIQUE');
    expect((await service.get(vendeur)).profil).toBe('ELECTRONIQUE');
  });

  it('transmet qui modifie pour le journal d’audit', async () => {
    const repository = new FakeRepository();
    const service = new BoutiqueService(repository, storage);
    await service.update(admin, { slogan: 'Tout pour la maison' });
    expect(repository.lastActor).toEqual({ userId: 'u1', deviceId: null });
    expect(repository.lastChanges).toEqual({ slogan: 'Tout pour la maison' });
  });

  it('envoie le logo au service d’images et ne garde que l’adresse', async () => {
    const repository = new FakeRepository();
    const service = new BoutiqueService(repository, storage);
    const image = `data:image/png;base64,iVBORw0KGgoA${'A'.repeat(400)}`;
    const shop = await service.setLogo(admin, image);
    expect(shop.logoUrl).toBe(`https://cdn.example/${String(image.length)}`);
  });

  it('retirer le logo remet null', async () => {
    const repository = new FakeRepository();
    repository.boutique = makeBoutique({ logoUrl: 'https://x/y.png' });
    const service = new BoutiqueService(repository, storage);
    expect((await service.removeLogo(admin)).logoUrl).toBeNull();
  });
});
