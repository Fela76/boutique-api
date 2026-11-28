import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('API Gestion de boutique')
    .setDescription(
      'API de la V1. Toutes les réponses suivent `{ success, data, meta }` ou ' +
        '`{ success: false, error }` — voir docs/error-codes.md.',
    )
    .setVersion(process.env['npm_package_version'] ?? '0.1.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app), {
    swaggerOptions: { persistAuthorization: true, docExpansion: 'none' },
    customSiteTitle: 'Gestion de boutique — API',
  });
}
