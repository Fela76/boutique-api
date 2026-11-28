import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AppException } from '../errors/app-exception';
import { ErrorCode } from '../errors/error-code';
import {
  buildErrorBody,
  INTERNAL_ERROR_MESSAGE,
} from './all-exceptions.filter';

describe('buildErrorBody', () => {
  it('garde le statut et le message d’une HttpException', () => {
    const body = buildErrorBody(
      new NotFoundException('Produit introuvable.'),
      '/api/v1/products/x',
    );
    expect(body.statusCode).toBe(404);
    expect(body.message).toBe('Produit introuvable.');
    expect(body.path).toBe('/api/v1/products/x');
    expect(body.code).toBeUndefined();
  });

  it('garde le tableau de messages de validation', () => {
    const body = buildErrorBody(
      new BadRequestException(['nom ne doit pas être vide']),
      '/api/v1/products',
    );
    expect(body.message).toEqual(['nom ne doit pas être vide']);
  });

  it('ajoute code et details pour une AppException', () => {
    const body = buildErrorBody(
      new AppException({
        code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
        status: 422,
        message: 'Le client doit 15 000 GNF.',
        details: { resteDu: 15000 },
      }),
      '/api/v1/customers/c1/payments',
    );
    expect(body.statusCode).toBe(422);
    expect(body.code).toBe('PAYMENT_EXCEEDS_DEBT');
    expect(body.details).toEqual({ resteDu: 15000 });
  });

  it('masque le détail d’une erreur inattendue', () => {
    const body = buildErrorBody(
      new Error('connexion refusée à 10.0.0.3'),
      '/api/v1/sales',
    );
    expect(body.statusCode).toBe(500);
    expect(body.message).toBe(INTERNAL_ERROR_MESSAGE);
  });
});
