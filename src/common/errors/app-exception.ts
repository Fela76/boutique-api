import { HttpException } from '@nestjs/common';
import type { ErrorCodeValue } from './error-code';

export interface AppExceptionOptions {
  code: ErrorCodeValue;
  status: number;
  /** Phrase destinée à l'utilisateur, avec son contexte chiffré. */
  message: string;
  /** Données qui permettent à l'interface d'agir. Jamais de secret. */
  details?: Record<string, unknown>;
}

/**
 * Exception métier portant un code stable. Étend `HttpException` : le filtre
 * global la traite comme les autres et ajoute `code` et `details` au corps.
 *
 * ```ts
 * throw new AppException({
 *   code: ErrorCode.PAYMENT_EXCEEDS_DEBT,
 *   status: 422,
 *   message: `Le client doit ${resteDu} GNF, pas ${montant} GNF.`,
 *   details: { resteDu },
 * });
 * ```
 */
export class AppException extends HttpException {
  readonly code: ErrorCodeValue;
  readonly details: Record<string, unknown> | undefined;

  constructor(options: AppExceptionOptions) {
    super(options.message, options.status);
    this.code = options.code;
    this.details = options.details;
  }
}

export function isAppException(value: unknown): value is AppException {
  return value instanceof AppException;
}
