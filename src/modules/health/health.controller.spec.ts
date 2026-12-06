import { HealthController } from './health.controller';
import type { HealthService } from './health.service';

describe('HealthController', () => {
  it('la sonde légère répond sans toucher à la base', () => {
    const health = { check: jest.fn() } as unknown as HealthService;

    expect(new HealthController(health).live()).toEqual({ status: 'ok' });
    expect(health.check).not.toHaveBeenCalled();
  });
});
