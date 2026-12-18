/**
 * Un remboursement de dette est enregistré sur le client, pas sur une vente. Pour dire sur
 * chaque vente « remboursé X, reste Y », on répartit les remboursements du plus ancien au plus
 * récent sur les ventes à crédit, de la plus ancienne à la plus récente (la dette la plus
 * vieille se solde d'abord). Rien n'est écrit : c'est un calcul, il suit toujours la dette
 * réelle du client.
 */
export interface CreditSale {
  id: string;
  resteDu: bigint;
}

export interface CustomerPayment {
  id: string;
  montant: bigint;
  moyen: string;
  occurredAt: Date;
}

export interface RepaymentPart {
  paymentId: string;
  montant: bigint;
  moyen: string;
  occurredAt: Date;
}

export interface SaleRepayments {
  rembourse: bigint;
  parts: RepaymentPart[];
}

/**
 * @param sales ventes à crédit validées, de la plus ancienne à la plus récente
 * @param payments remboursements, du plus ancien au plus récent
 */
export function allocateRepayments(
  sales: readonly CreditSale[],
  payments: readonly CustomerPayment[],
): Map<string, SaleRepayments> {
  const result = new Map<string, SaleRepayments>(
    sales.map((sale) => [sale.id, { rembourse: 0n, parts: [] }]),
  );
  const open = sales.map((sale) => ({ id: sale.id, left: sale.resteDu }));
  let index = 0;
  for (const payment of payments) {
    let remaining = payment.montant;
    while (remaining > 0n && index < open.length) {
      const target = open[index];
      const entry = target === undefined ? undefined : result.get(target.id);
      if (target === undefined || entry === undefined) break;
      if (target.left <= 0n) {
        index += 1;
        continue;
      }
      const part = remaining < target.left ? remaining : target.left;
      target.left -= part;
      remaining -= part;
      entry.rembourse += part;
      entry.parts.push({
        paymentId: payment.id,
        montant: part,
        moyen: payment.moyen,
        occurredAt: payment.occurredAt,
      });
      if (target.left === 0n) index += 1;
    }
  }
  return result;
}
