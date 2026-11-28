/**
 * Exporte le contrat OpenAPI dans `openapi.json`, que le web copie pour
 * générer ses types (`pnpm api:types`). Ne se connecte pas à la base.
 *
 *   npm run openapi:export
 */
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { AppModule } from '../src/app.module';
import { buildOpenApiDocument } from '../src/common/swagger/setup-swagger';

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  writeFileSync(
    'openapi.json',
    JSON.stringify(buildOpenApiDocument(app), null, 2),
  );
  await app.close();
  console.warn('openapi.json écrit.');
}

void exportOpenApi();
