import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import * as Sentry from '@sentry/node';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { setupSwagger } from './common/swagger/setup-swagger';
import type { Env } from './config/env.validation';

/** Les montants BigInt (GNF) partent en nombre JSON : sûr jusqu'à 9 × 10^15. */
function enableBigIntJson(): void {
  Object.defineProperty(BigInt.prototype, 'toJSON', {
    value: function toJSON(this: bigint): number {
      return Number(this);
    },
    configurable: true,
  });
}

async function bootstrap(): Promise<void> {
  enableBigIntJson();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  // Un logo ou une photo de profil arrive en base 64 (≤ 200 Ko, soit ≈ 270 Ko de texte).
  app.useBodyParser('json', { limit: '600kb' });
  // L'API ne voit que le conteneur Next.js. Sans ce réglage, la limitation de
  // débit (5 connexions / minute) serait partagée par tous les utilisateurs.
  // On fait confiance à un seul intermédiaire : l'adresse du client vient de
  // l'en-tête X-Forwarded-For posé par Caddy et relayé par le proxy Next.js.
  app.set('trust proxy', 1);

  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.use(helmet());
  app.setGlobalPrefix('api');
  // Toute route sans version explicite répond sur /api/v1/… ; `health` reste
  // hors versionnage.
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  // L'API n'est appelée que par le proxy Next.js ; CORS limité à son origine.
  app.enableCors({
    origin: config.get('WEB_ORIGIN', { infer: true }),
    credentials: true,
  });
  app.enableShutdownHooks();

  const sentryDsn = config.get('SENTRY_DSN', { infer: true });
  if (sentryDsn !== '') {
    Sentry.init({
      dsn: sentryDsn,
      environment: config.get('NODE_ENV', { infer: true }),
    });
  }

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    setupSwagger(app);
  }

  // 0.0.0.0 : indispensable dans un conteneur Docker.
  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
}

void bootstrap();
