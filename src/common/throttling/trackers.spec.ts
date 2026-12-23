import { JwtService } from '@nestjs/jwt';
import { loginTracker, userOrIpTracker } from './trackers';

const SECRET = 'secret-de-test-0123456789-abcdefghijklmnop';

describe('limite de débit : qui compte pour une même personne', () => {
  const track = userOrIpTracker(SECRET);
  const bearer = (secret: string, sub: string) => ({
    authorization: `Bearer ${new JwtService().sign({ sub }, { secret })}`,
  });

  it('deux personnes derrière la même adresse ont chacune leur compteur', () => {
    const a = track({ ip: '10.0.0.1', headers: bearer(SECRET, 'a') });
    const b = track({ ip: '10.0.0.1', headers: bearer(SECRET, 'b') });
    expect([a, b]).toEqual(['user:a', 'user:b']);
  });

  it('un jeton inventé ne crée pas un nouveau compteur', () => {
    const forged = bearer('un-autre-secret-0123456789-abcdefgh', 'x');
    expect(track({ ip: '10.0.0.1', headers: forged })).toBe('ip:10.0.0.1');
    expect(track({ ip: '10.0.0.1' })).toBe('ip:10.0.0.1');
  });

  it('la connexion compte par compte et par adresse', () => {
    const req = (identifiant: string) => ({
      ip: '10.0.0.1',
      body: { identifiant },
    });
    expect(loginTracker(req(' Fode '))).toBe(loginTracker(req('fode')));
    expect(loginTracker(req('fode'))).not.toBe(loginTracker(req('awa')));
  });
});
