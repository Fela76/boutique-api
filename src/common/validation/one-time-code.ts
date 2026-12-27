import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateBy, type ValidationArguments } from 'class-validator';
import { MessageCode } from './rules';

const SIX_DIGITS = /^\d{6}$/;

/**
 * Code à usage unique reçu par e-mail : exactement 6 chiffres. Les espaces collés avec le code
 * (« 123 456 ») sont retirés avant le contrôle. Le message ne répète jamais le code saisi.
 */
export function OneTimeCode(): PropertyDecorator {
  const check = (value: unknown): string | null => {
    if (typeof value !== 'string') return MessageCode.textType;
    return SIX_DIGITS.test(value) ? null : MessageCode.codeInvalid;
  };
  return applyDecorators(
    Transform(
      ({ value }: { value: unknown }) =>
        typeof value === 'string' ? value.replace(/\s+/g, '') : value,
      { toClassOnly: true },
    ),
    ValidateBy({
      name: 'oneTimeCode',
      validator: {
        validate: (value: unknown): boolean => check(value) === null,
        defaultMessage: (args?: ValidationArguments): string =>
          check(args?.value) ?? 'oneTimeCode',
      },
    }),
  );
}
