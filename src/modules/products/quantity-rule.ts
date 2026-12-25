import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';

/** RG-17 : une quantité décimale n'a de sens que pour une unité au poids, au volume ou à la longueur. */
export function assertQuantityAllowed(
  unit: { nom: string; decimale: boolean },
  quantity: number,
): void {
  if (!unit.decimale && !Number.isInteger(quantity)) {
    throw new AppException({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `L'unité « ${unit.nom} » se compte en entiers : ${quantity} n'est pas permis.`,
      details: { unit: unit.nom },
    });
  }
}
