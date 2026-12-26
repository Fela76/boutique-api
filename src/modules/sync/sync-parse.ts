import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  SYNC_REFUSAL_PREFIX,
  toFieldErrors,
  validationException,
} from '../../common/validation/validation-error';
import type { PushOperationDto } from './dto/sync.dto';

export type Constructor<T> = new () => T;

/** L'heure de l'opération sur l'appareil ; une horloge en avance ne date rien dans le futur. */
export function doneAt(op: PushOperationDto, now: Date): Date {
  const at = new Date(op.occurredAt);
  return at.getTime() < now.getTime() ? at : now;
}

/** Le corps d'une opération, validé comme le serait celui de la route HTTP équivalente. */
export async function parse<T extends object>(
  cls: Constructor<T>,
  payload: unknown,
): Promise<T> {
  const instance = plainToInstance(cls, payload);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length > 0) {
    const fields = toFieldErrors(errors);
    // Les codes disent quoi corriger ; jamais la valeur saisie.
    throw validationException(
      fields,
      `${SYNC_REFUSAL_PREFIX} : ${fields.map((f) => `${f.field} (${f.code})`).join(', ')}.`,
    );
  }
  return instance;
}
