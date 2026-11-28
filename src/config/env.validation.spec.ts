import { validateEnv } from './env.validation';

const valide = {
  DATABASE_URL: 'postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/db',
  DIRECT_URL: 'postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/db',
  JWT_ACCESS_SECRET: 'x'.repeat(48),
  WEB_ORIGIN: 'http://localhost:3001',
};

describe('validateEnv', () => {
  it('applique les valeurs par défaut', () => {
    const env = validateEnv(valide);
    expect(env.PORT).toBe(3000);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_TTL_DAYS).toBe(30);
    expect(env.SWAGGER_ENABLED).toBe(true);
  });

  it('masque Swagger par défaut en production', () => {
    expect(
      validateEnv({ ...valide, NODE_ENV: 'production' }).SWAGGER_ENABLED,
    ).toBe(false);
  });

  it('liste toutes les variables manquantes en une fois', () => {
    expect(() => validateEnv({})).toThrow(
      /DATABASE_URL[\s\S]*DIRECT_URL[\s\S]*JWT_ACCESS_SECRET[\s\S]*WEB_ORIGIN/,
    );
  });

  it('refuse un secret JWT trop court', () => {
    expect(() =>
      validateEnv({ ...valide, JWT_ACCESS_SECRET: 'court' }),
    ).toThrow(/32 caractères/);
  });

  it('refuse un entier invalide', () => {
    expect(() => validateEnv({ ...valide, PORT: 'abc' })).toThrow(/PORT/);
  });
});
