import { UnprocessableEntityException } from '@nestjs/common';

/** Le prix minimum ne dépasse jamais le prix indicatif, quand les deux sont donnés (PRD-01). */
export function assertMinimumBelowPrice(
  prixVente: bigint | null,
  prixMin: bigint | null,
  nom?: string,
): void {
  if (prixVente === null || prixMin === null || prixMin <= prixVente) return;
  const where = nom === undefined ? '' : `« ${nom} » : `;
  throw new UnprocessableEntityException(
    `${where}le prix minimum ne peut pas dépasser le prix de vente.`,
  );
}
