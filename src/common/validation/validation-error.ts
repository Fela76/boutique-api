import {
  HttpStatus,
  ValidationPipe,
  type ValidationError,
} from '@nestjs/common';
import { AppException } from '../errors/app-exception';
import { ErrorCode } from '../errors/error-code';

/** Un champ refusé : son chemin (« lignes.0.quantite ») et un code de message stable. */
export interface FieldError {
  field: string;
  code: string;
}

export const VALIDATION_MESSAGE = 'Certaines informations sont incorrectes.';

/** Début du motif d'une opération de synchronisation refusée pour sa saisie (le rejeu y reconnaît `VALIDATION_ERROR`). */
export const SYNC_REFUSAL_PREFIX = 'Saisie refusée';

/** Un code de notre catalogue : « phone.invalid », « name.no-letter »… */
const OWN_CODE = /^[a-z0-9-]+\.[a-z0-9-]+$/;

/** Les contrôles de class-validator qui ne portent pas un de nos codes, ramenés à un code stable. */
const GENERIC_CODES: Record<string, string> = {
  whitelistValidation: 'field.unknown',
  isUuid: 'id.invalid',
  isEnum: 'choice.invalid',
  isIn: 'choice.invalid',
  isBoolean: 'boolean.invalid',
  isArray: 'list.invalid',
  arrayMinSize: 'list.size',
  arrayMaxSize: 'list.size',
  arrayUnique: 'list.duplicate',
  isObject: 'object.invalid',
  isDateString: 'date.invalid',
  isIso8601: 'date.invalid',
  matches: 'field.invalid',
  isInt: 'amount.invalid',
  isNumber: 'quantity.invalid',
};

function codeOf(constraints: Record<string, string>): string {
  const [name, message] = Object.entries(constraints)[0] ?? ['', ''];
  if (OWN_CODE.test(message)) {
    return message;
  }
  return GENERIC_CODES[name] ?? 'field.invalid';
}

/** Aplatit les erreurs de class-validator (y compris les objets et listes imbriqués). */
export function toFieldErrors(
  errors: readonly ValidationError[],
  parent = '',
): FieldError[] {
  return errors.flatMap((error) => {
    const field =
      parent === '' ? error.property : `${parent}.${error.property}`;
    const own: FieldError[] =
      error.constraints === undefined
        ? []
        : [{ field, code: codeOf(error.constraints) }];
    return [...own, ...toFieldErrors(error.children ?? [], field)];
  });
}

/** L'erreur 400 `VALIDATION_ERROR` : jamais de valeur saisie, seulement champ et code. */
export function validationException(
  fields: readonly FieldError[],
  message: string = VALIDATION_MESSAGE,
): AppException {
  return new AppException({
    code: ErrorCode.VALIDATION_ERROR,
    status: HttpStatus.BAD_REQUEST,
    message,
    details: { fields },
  });
}

/** Le contrôle de toutes les routes (et des tests e2e) : liste blanche stricte et erreurs par champ. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => validationException(toFieldErrors(errors)),
  });
}
