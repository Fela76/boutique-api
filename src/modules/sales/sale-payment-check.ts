import { HttpStatus } from '@nestjs/common';
import type { PaymentMethod } from '@prisma/client';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { issues, type SaleIssue } from './offline-issues';

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  ESPECES: 'Espèces',
  ORANGE_MONEY: 'Orange Money',
  MTN_MOMO: 'MTN Mobile Money',
};

/**
 * Un moyen de paiement désactivé dans les réglages est refusé. Une vente déjà encaissée hors
 * ligne est gardée telle quelle : l'écart est signalé « à vérifier » (`found` non nul).
 */
export function checkPaymentMethods(
  payments: readonly { moyen: PaymentMethod; montant: number }[],
  accepted: readonly PaymentMethod[],
  found: SaleIssue[] | null,
): void {
  const used = new Set(
    payments.filter((p) => p.montant > 0).map((p) => p.moyen),
  );
  for (const moyen of used) {
    if (accepted.includes(moyen)) continue;
    if (found !== null) {
      found.push(issues.paymentDisabled(PAYMENT_LABELS[moyen]));
      continue;
    }
    throw new AppException({
      code: ErrorCode.PAYMENT_METHOD_DISABLED,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: `${PAYMENT_LABELS[moyen]} n'est pas accepté par la boutique.`,
      details: { moyen },
    });
  }
}
