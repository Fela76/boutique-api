/**
 * Validation des variables d'environnement au démarrage.
 *
 * Une variable manquante ou invalide arrête l'application immédiatement, avec
 * la liste de tous les problèmes, plutôt qu'un 500 opaque à la première
 * requête qui en aurait besoin (même principe que SmartSMS).
 */
export interface Env {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  DIRECT_URL: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL_SECONDS: number;
  REFRESH_TTL_DAYS: number;
  WEB_ORIGIN: string;
  THROTTLE_TTL_MS: number;
  THROTTLE_LIMIT: number;
  SWAGGER_ENABLED: boolean;
  SENTRY_DSN: string;
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_API_SECRET: string;
  MAIL_PROVIDER: 'console' | 'brevo';
  BREVO_API_KEY: string;
  MAIL_FROM_EMAIL: string;
  MAIL_FROM_NAME: string;
  /** Adresse publique du site, pour les liens des e-mails (jamais l'en-tête Host). */
  WEB_URL: string;
}

const NODE_ENVS = ['development', 'test', 'production'] as const;
const MIN_SECRET_LENGTH = 32;

type Raw = Record<string, unknown>;

function readString(raw: Raw, key: string, errors: string[]): string {
  const value = raw[key];
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(`${key} est obligatoire.`);
    return '';
  }
  return value.trim();
}

function readOptionalString(raw: Raw, key: string): string {
  const value = raw[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readInt(
  raw: Raw,
  key: string,
  fallback: number,
  errors: string[],
): number {
  const value = raw[key];
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    const shown = typeof value === 'string' ? value : typeof value;
    errors.push(`${key} doit être un entier positif (reçu : ${shown}).`);
    return fallback;
  }
  return parsed;
}

function readBoolean(raw: Raw, key: string, fallback: boolean): boolean {
  const value = raw[key];
  if (value === undefined || value === '') {
    return fallback;
  }
  return value === 'true' || value === true;
}

function readNodeEnv(raw: Raw, errors: string[]): Env['NODE_ENV'] {
  const value = raw['NODE_ENV'] ?? 'development';
  const match = NODE_ENVS.find((env) => env === value);
  if (match === undefined) {
    errors.push(`NODE_ENV doit valoir ${NODE_ENVS.join(', ')}.`);
    return 'development';
  }
  return match;
}

function readMailProvider(raw: Raw, errors: string[]): Env['MAIL_PROVIDER'] {
  const value = readOptionalString(raw, 'MAIL_PROVIDER') || 'console';
  if (value === 'console' || value === 'brevo') return value;
  errors.push('MAIL_PROVIDER doit valoir console ou brevo.');
  return 'console';
}

export function validateEnv(raw: Raw): Env {
  const errors: string[] = [];
  const nodeEnv = readNodeEnv(raw, errors);

  const env: Env = {
    NODE_ENV: nodeEnv,
    PORT: readInt(raw, 'PORT', 3000, errors),
    DATABASE_URL: readString(raw, 'DATABASE_URL', errors),
    DIRECT_URL: readString(raw, 'DIRECT_URL', errors),
    JWT_ACCESS_SECRET: readString(raw, 'JWT_ACCESS_SECRET', errors),
    JWT_ACCESS_TTL_SECONDS: readInt(raw, 'JWT_ACCESS_TTL_SECONDS', 900, errors),
    REFRESH_TTL_DAYS: readInt(raw, 'REFRESH_TTL_DAYS', 30, errors),
    WEB_ORIGIN: readString(raw, 'WEB_ORIGIN', errors),
    THROTTLE_TTL_MS: readInt(raw, 'THROTTLE_TTL_MS', 60_000, errors),
    THROTTLE_LIMIT: readInt(raw, 'THROTTLE_LIMIT', 100, errors),
    SWAGGER_ENABLED: readBoolean(
      raw,
      'SWAGGER_ENABLED',
      nodeEnv !== 'production',
    ),
    SENTRY_DSN: readOptionalString(raw, 'SENTRY_DSN'),
    CLOUDINARY_CLOUD_NAME: readOptionalString(raw, 'CLOUDINARY_CLOUD_NAME'),
    CLOUDINARY_API_KEY: readOptionalString(raw, 'CLOUDINARY_API_KEY'),
    CLOUDINARY_API_SECRET: readOptionalString(raw, 'CLOUDINARY_API_SECRET'),
    MAIL_PROVIDER: readMailProvider(raw, errors),
    BREVO_API_KEY: readOptionalString(raw, 'BREVO_API_KEY'),
    MAIL_FROM_EMAIL: readOptionalString(raw, 'MAIL_FROM_EMAIL'),
    MAIL_FROM_NAME: readOptionalString(raw, 'MAIL_FROM_NAME') || 'Boutik',
    WEB_URL: '',
  };
  env.WEB_URL = (readOptionalString(raw, 'WEB_URL') || env.WEB_ORIGIN).replace(
    /\/+$/,
    '',
  );

  if (env.MAIL_PROVIDER === 'brevo') {
    if (env.BREVO_API_KEY === '') {
      errors.push(
        'BREVO_API_KEY est obligatoire quand MAIL_PROVIDER vaut brevo.',
      );
    }
    if (env.MAIL_FROM_EMAIL === '') {
      errors.push(
        'MAIL_FROM_EMAIL est obligatoire quand MAIL_PROVIDER vaut brevo.',
      );
    }
  }

  if (
    env.JWT_ACCESS_SECRET !== '' &&
    env.JWT_ACCESS_SECRET.length < MIN_SECRET_LENGTH
  ) {
    errors.push(
      `JWT_ACCESS_SECRET doit faire au moins ${MIN_SECRET_LENGTH} caractères.`,
    );
  }

  if (errors.length > 0) {
    throw new Error(
      `Configuration invalide :\n- ${errors.join('\n- ')}\nVoir .env.example.`,
    );
  }
  return env;
}
