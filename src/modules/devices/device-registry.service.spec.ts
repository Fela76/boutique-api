import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import {
  DeviceRegistryService,
  MAX_ACTIVE_DEVICES,
} from './device-registry.service';
import { InMemoryDevicesRepository } from './testing/in-memory-devices.repository';

const BOUTIQUE = '0193a1f2-0000-7000-8000-00000000b001';
const AUTRE_BOUTIQUE = '0193a1f2-0000-7000-8000-00000000b002';
const install = (n: number) => `install-${String(n).padStart(16, '0')}`;

function setup() {
  const repo = new InMemoryDevicesRepository();
  return { repo, registry: new DeviceRegistryService(repo) };
}

describe('DeviceRegistryService', () => {
  it('enregistre un navigateur nouveau : code A1, nom « Téléphone de … »', async () => {
    const { registry } = setup();
    const device = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    expect(device.code).toBe('A1');
    expect(device.nom).toBe('Téléphone de Vendeur 1');
    expect(device.installationId).toBe(install(1));
  });

  it('note la dernière connexion à chaque résolution', async () => {
    const { registry, repo } = setup();
    const t1 = new Date('2026-12-23T08:00:00Z');
    const t2 = new Date('2026-12-23T09:30:00Z');
    const first = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1', t1);
    expect(first.dernierSyncAt).toEqual(t1);
    await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1', t2);
    expect(repo.devices.get(first.id)?.dernierSyncAt).toEqual(t2);
  });

  it('retrouve toujours le même appareil pour la même installation, quel que soit le vendeur', async () => {
    const { registry, repo } = setup();
    const first = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    const again = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 2');
    expect(again.id).toBe(first.id);
    expect(repo.devices.size).toBe(1);
  });

  it('donne A1 puis A2 à deux navigateurs différents, un même vendeur', async () => {
    const { registry } = setup();
    const a = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    const b = await registry.resolve(BOUTIQUE, install(2), 'Vendeur 1');
    expect([a.code, b.code]).toEqual(['A1', 'A2']);
  });

  it('une réinstallation (nouvel identifiant) est un nouvel appareil', async () => {
    const { registry } = setup();
    const old = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    const fresh = await registry.resolve(BOUTIQUE, install(9), 'Vendeur 1');
    expect(fresh.id).not.toBe(old.id);
    expect(fresh.code).toBe('A2');
  });

  it('les codes sont par boutique', async () => {
    const { registry } = setup();
    await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    const other = await registry.resolve(AUTRE_BOUTIQUE, install(2), 'Vendeur');
    expect(other.code).toBe('A1');
  });

  it('refuse un appareil retiré, avec DEVICE_REVOKED', async () => {
    const { registry, repo } = setup();
    const device = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    await repo.update(device.id, BOUTIQUE, { actif: false });
    await expect(
      registry.resolve(BOUTIQUE, install(1), 'Vendeur 1'),
    ).rejects.toMatchObject({
      code: ErrorCode.DEVICE_REVOKED,
    });
  });

  it('un appareil réactivé redevient utilisable, avec son ancien code', async () => {
    const { registry, repo } = setup();
    const device = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    await repo.update(device.id, BOUTIQUE, { actif: false });
    await repo.update(device.id, BOUTIQUE, { actif: true });
    const back = await registry.resolve(BOUTIQUE, install(1), 'Vendeur 1');
    expect(back.code).toBe('A1');
  });

  it(`n'enregistre plus tout seul au-delà de ${String(MAX_ACTIVE_DEVICES)} appareils actifs`, async () => {
    const { registry } = setup();
    for (let i = 1; i <= MAX_ACTIVE_DEVICES; i += 1) {
      await registry.resolve(BOUTIQUE, install(i), 'Vendeur');
    }
    const error: unknown = await registry
      .resolve(BOUTIQUE, install(99), 'Vendeur')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    expect(error).toMatchObject({
      code: ErrorCode.DEVICE_LIMIT_REACHED,
      details: { max: MAX_ACTIVE_DEVICES },
    });
  });

  it('un appareil retiré libère une place', async () => {
    const { registry, repo } = setup();
    const first = await registry.resolve(BOUTIQUE, install(1), 'Vendeur');
    for (let i = 2; i <= MAX_ACTIVE_DEVICES; i += 1) {
      await registry.resolve(BOUTIQUE, install(i), 'Vendeur');
    }
    await repo.update(first.id, BOUTIQUE, { actif: false });
    const fresh = await registry.resolve(BOUTIQUE, install(99), 'Vendeur');
    expect(fresh.code).toBe(`A${String(MAX_ACTIVE_DEVICES + 1)}`);
  });
});
