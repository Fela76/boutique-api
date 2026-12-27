import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { IImageStorage } from '../../common/images/image-storage';
import type { AuthenticatedUser } from '../../types/auth';
import { AuthProfileService } from './auth-profile.service';
import { PasswordHasher } from './password-hasher';
import type {
  ActiveSession,
  IAuthRepository,
  ProfileChanges,
} from './repositories/auth-repository.interface';
import type { User } from '@prisma/client';

const NOW = new Date('2026-12-19T10:00:00Z');

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    boutiqueId: 'b1',
    nom: 'Mariam',
    identifiant: '622000000',
    telephone: null,
    photoUrl: null,
    passwordHash: 'hash:secret1',
    role: 'VENDEUR',
    actif: true,
    doitChangerMdp: false,
    echecsConnexion: 0,
    bloqueJusqua: null,
    email: null,
    emailVerifiedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

class FakeHasher extends PasswordHasher {
  override verify(plain: string, hash: string): Promise<boolean> {
    return Promise.resolve(hash === `hash:${plain}`);
  }
}

class FakeRepository {
  users = new Map<string, User>([
    ['u1', makeUser()],
    ['u2', makeUser({ id: 'u2', identifiant: 'fatou' })],
  ]);
  sessions: ActiveSession[] = [];
  findUserById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.get(id) ?? null);
  }
  findUserByIdentifiant(identifiant: string): Promise<User | null> {
    return Promise.resolve(
      [...this.users.values()].find((u) => u.identifiant === identifiant) ??
        null,
    );
  }
  updateProfile(id: string, changes: ProfileChanges): Promise<User> {
    const user = { ...makeUser(), ...this.users.get(id), ...changes };
    this.users.set(id, user);
    return Promise.resolve(user);
  }
  updateIdentifiant(user: User, identifiant: string): Promise<User> {
    const updated = { ...user, identifiant };
    this.users.set(user.id, updated);
    return Promise.resolve(updated);
  }
  revoked: { userId: string; except: string }[] = [];
  revokeOtherSessions(userId: string, except: string): Promise<void> {
    this.revoked.push({ userId, except });
    return Promise.resolve();
  }
  listActiveSessions(): Promise<ActiveSession[]> {
    return Promise.resolve(this.sessions);
  }
}

const storage: IImageStorage = {
  store: () => Promise.resolve('https://cdn.example/photo.jpg'),
};
const current: AuthenticatedUser = {
  userId: 'u1',
  sessionId: 's1',
  boutiqueId: 'b1',
  role: 'VENDEUR',
  deviceId: null,
  mustChangePassword: false,
};

function service(repository = new FakeRepository()): AuthProfileService {
  return new AuthProfileService(
    repository as unknown as IAuthRepository,
    storage,
    new FakeHasher(),
  );
}

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof AppException ? error.code : 'AUTRE';
  }
}

describe('AuthProfileService.update', () => {
  it('change le nom, le téléphone et la photo ; un téléphone vide l’efface', async () => {
    const profile = service();
    const first = await profile.update(current, {
      nom: ' Mariam Diallo ',
      telephone: ' 622111222 ',
      photo: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(100),
    });
    expect(first).toMatchObject({
      nom: 'Mariam Diallo',
      telephone: '622111222',
      photoUrl: 'https://cdn.example/photo.jpg',
    });
    const second = await profile.update(current, {
      telephone: '',
      photo: null,
    });
    expect(second.telephone).toBeNull();
    expect(second.photoUrl).toBeNull();
  });
});

describe('AuthProfileService.changeIdentifiant', () => {
  it('exige le mot de passe actuel', async () => {
    expect(
      await codeOf(
        service().changeIdentifiant(current, {
          identifiant: 'mariam',
          motDePasse: 'mauvais1',
        }),
      ),
    ).toBe(ErrorCode.WRONG_PASSWORD);
  });

  it('refuse un identifiant déjà pris sur la plateforme', async () => {
    expect(
      await codeOf(
        service().changeIdentifiant(current, {
          identifiant: 'fatou',
          motDePasse: 'secret1',
        }),
      ),
    ).toBe(ErrorCode.IDENTIFIANT_ALREADY_USED);
  });

  it('change l’identifiant quand tout est bon', async () => {
    const result = await service().changeIdentifiant(current, {
      identifiant: ' mariam ',
      motDePasse: 'secret1',
    });
    expect(result.identifiant).toBe('mariam');
  });
});

describe('AuthProfileService.sessions', () => {
  it('marque l’appareil courant', async () => {
    const repository = new FakeRepository();
    const base = {
      userId: 'u1',
      deviceId: null,
      refreshHash: 'x',
      expireAt: NOW,
      revoqueAt: null,
      dernierUsageAt: NOW,
      createdAt: NOW,
    };
    repository.sessions = [
      { ...base, id: 's1', device: { nom: 'Caisse 1' } },
      { ...base, id: 's2', device: null },
    ];
    const list = await service(repository).sessions(current);
    expect(list.map((s) => [s.id, s.appareil, s.courant])).toEqual([
      ['s1', 'Caisse 1', true],
      ['s2', null, false],
    ]);
  });

  it('« déconnecter les autres » garde la session courante', async () => {
    const repository = new FakeRepository();
    await service(repository).signOutOthers(current);
    expect(repository.revoked).toEqual([{ userId: 'u1', except: 's1' }]);
  });
});
