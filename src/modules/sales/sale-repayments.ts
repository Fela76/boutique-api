import type { SaleDto } from './dto/sale.dto';
import type { SaleRow } from './repositories/sales-repository.interface';
import type { SaleRepayments } from './repayment-allocation';

const METHODS = ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'] as const;
type Method = (typeof METHODS)[number];

const asMethod = (value: string): Method =>
  METHODS.find((method) => method === value) ?? 'ESPECES';

/** Ajoute à une vente ce qui a déjà été remboursé dessus, et ce qui reste à payer. */
export function saleWithRepayments(
  sale: SaleDto,
  repayments: SaleRepayments,
): SaleDto {
  const rembourse = Number(repayments.rembourse);
  return {
    ...sale,
    rembourse,
    resteActuel:
      sale.statut === 'ANNULEE' ? 0 : Math.max(sale.resteDu - rembourse, 0),
    remboursements: repayments.parts.map((part) => ({
      le: part.occurredAt.toISOString(),
      montant: Number(part.montant),
      moyen: asMethod(part.moyen),
    })),
  };
}

const nullable = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

/** Une vente telle que l'API la renvoie ; les remboursements s'y ajoutent ensuite. */
export function toDto(row: SaleRow): SaleDto {
  return {
    id: row.id,
    numero: row.numero,
    statut: row.statut,
    occurredAt: row.occurredAt.toISOString(),
    vendeur: row.vendeur,
    client: row.client,
    lignes: row.lignes.map((line) => ({
      id: line.id,
      productId: line.productId,
      nom: line.nom,
      libelle: line.libelle,
      quantiteSaisie: line.quantiteSaisie,
      quantite: line.quantite,
      prixUnitaire: Number(line.prixUnitaire),
      prixIndicatif: nullable(line.prixIndicatif),
      tarif: line.tarif,
      totalLigne: Number(line.totalLigne),
    })),
    paiements: row.paiements.map((payment) => ({
      moyen: payment.moyen,
      montant: Number(payment.montant),
      reference: payment.reference,
    })),
    sousTotal: Number(row.sousTotal),
    remise: Number(row.remise),
    total: Number(row.total),
    montantRegle: Number(row.montantRegle),
    monnaieRendue: Number(row.monnaieRendue),
    resteDu: Number(row.resteDu),
    rembourse: 0,
    resteActuel: row.statut === 'ANNULEE' ? 0 : Number(row.resteDu),
    remboursements: [],
    annulation:
      row.annulation === null
        ? null
        : {
            le: row.annulation.le.toISOString(),
            motif: row.annulation.motif,
            par: row.annulation.par,
          },
  };
}
