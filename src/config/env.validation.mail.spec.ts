import { validateEnv } from './env.validation';

const valide = {
  DATABASE_URL: 'postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/db',
  DIRECT_URL: 'postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/db',
  JWT_ACCESS_SECRET: 'x'.repeat(48),
  WEB_ORIGIN: 'http://localhost:3011',
};

describe('validateEnv — e-mails', () => {
  it('envoie dans la console par défaut, sans clé à fournir', () => {
    const env = validateEnv(valide);
    expect(env.MAIL_PROVIDER).toBe('console');
    expect(env.MAIL_FROM_NAME).toBe('Boutik');
  });

  it('reprend WEB_ORIGIN quand WEB_URL est vide, sans barre finale', () => {
    expect(
      validateEnv({ ...valide, WEB_ORIGIN: 'https://b.app/' }).WEB_URL,
    ).toBe('https://b.app');
    expect(
      validateEnv({ ...valide, WEB_URL: 'https://boutik.example/' }).WEB_URL,
    ).toBe('https://boutik.example');
  });

  it('refuse brevo sans clé ni expéditeur, avec un message clair', () => {
    expect(() => validateEnv({ ...valide, MAIL_PROVIDER: 'brevo' })).toThrow(
      /BREVO_API_KEY est obligatoire[\s\S]*MAIL_FROM_EMAIL est obligatoire/,
    );
  });

  it('accepte brevo quand la clé et l’expéditeur sont donnés', () => {
    const env = validateEnv({
      ...valide,
      MAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: 'cle',
      MAIL_FROM_EMAIL: 'boutik@exemple.com',
    });
    expect(env.MAIL_PROVIDER).toBe('brevo');
  });

  it('refuse un fournisseur inconnu', () => {
    expect(() => validateEnv({ ...valide, MAIL_PROVIDER: 'smtp' })).toThrow(
      /MAIL_PROVIDER doit valoir console ou brevo/,
    );
  });
});
