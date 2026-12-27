import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateBy, type ValidationArguments } from 'class-validator';
import { normalizeIdentifiant } from './identifiant';
import { LIMITS, MessageCode } from './rules';

function field(
  name: string,
  check: (value: unknown) => string | null,
): PropertyDecorator {
  return ValidateBy({
    name,
    validator: {
      validate: (value: unknown): boolean => check(value) === null,
      defaultMessage: (args?: ValidationArguments): string =>
        check(args?.value) ?? name,
    },
  });
}

/**
 * « Mot de passe oublié » : un identifiant OU une adresse e-mail, mis sous la même forme que
 * ceux qu'on enregistre. 3 à 120 caractères ; aucune autre exigence (la réponse ne dit jamais
 * si le compte existe).
 */
export function RecoveryLookup(): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => normalizeIdentifiant(value), {
      toClassOnly: true,
    }),
    field('recoveryLookup', (value) => {
      if (typeof value !== 'string') return MessageCode.textType;
      if (value.length < 3) return MessageCode.textTooShort;
      return value.length > LIMITS.email.max ? MessageCode.textTooLong : null;
    }),
  );
}

/** Jeton d'un lien de réinitialisation : un texte, 200 caractères au plus. Jamais nettoyé. */
export function ResetToken(): PropertyDecorator {
  return field('resetToken', (value) => {
    if (typeof value !== 'string') return MessageCode.textType;
    if (value.length < 1) return MessageCode.textRequired;
    return value.length > 200 ? MessageCode.textTooLong : null;
  });
}
