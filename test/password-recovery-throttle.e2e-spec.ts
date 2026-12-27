/** Limites de débit de « mot de passe oublié » et de la réinitialisation (application neuve : compteurs à zéro). */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { createValidationPipe } from '../src/common/validation/validation-error';
import { PrismaService } from '../src/prisma/prisma.service';
import { resetDatabase } from './helpers/reset-database';

describe('Limites de la récupération (e2e)', () => {
  let app: INestApplication;
  let server: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    server = app.getHttpServer() as App;
    await resetDatabase(app.get(PrismaService));
  });

  afterAll(async () => {
    await app.close();
  });

  const oublie = (identifiant: string) =>
    request(server).post('/api/v1/auth/forgot-password').send({ identifiant });

  it('3 demandes par heure pour un même compte, quelle que soit sa façon d’être écrit', async () => {
    await oublie('622000777').expect(200);
    await oublie('622 00 07 77').expect(200);
    await oublie('+224622000777').expect(200);
    await oublie('622000777').expect(429);
    // Un autre compte n'est pas touché.
    await oublie('622000888').expect(200);
  });

  it('10 demandes par heure et par adresse, tous comptes confondus', async () => {
    // 4 déjà faites plus haut ; 6 de plus atteignent 10.
    for (let i = 0; i < 6; i += 1) {
      await oublie(`6221000${i}0`).expect(200);
    }
    await oublie('622999999').expect(429);
  });

  it('10 réinitialisations par heure et par adresse', async () => {
    for (let i = 0; i < 10; i += 1) {
      await request(server)
        .post('/api/v1/auth/reset-password')
        .send({ jeton: `x${i}`, nouveauMotDePasse: 'valide-mdp1' })
        .expect(410);
    }
    await request(server)
      .post('/api/v1/auth/reset-password')
      .send({ jeton: 'x', nouveauMotDePasse: 'valide-mdp1' })
      .expect(429);
  });
});
