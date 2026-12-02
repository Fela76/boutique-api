import type { PaymentMethodValue } from './purchases-repository.interface';

export const PAYMENTS_REPOSITORY = Symbol('PAYMENTS_REPOSITORY');

export interface PaymentInput {
  /** GNF entiers, positifs. */
  montant: bigint;
  moyen: PaymentMethodValue;
  userId: string;
  deviceId: string | null;
  now: Date;
}

export interface PaymentShare {
  purchaseId: string | null;
  numero: string | null;
  montant: bigint;
}

/** Le repository dit ce qui s'est passé ; le service traduit en erreurs HTTP. */
export type PayPurchaseOutcome =
  | { kind: 'paid' }
  | { kind: 'notFound' }
  | { kind: 'exceeds'; resteDu: bigint };

export type PaySupplierOutcome =
  | { kind: 'paid'; repartition: PaymentShare[] }
  | { kind: 'notFound' }
  | { kind: 'exceeds'; resteDu: bigint };

export interface IPaymentsRepository {
  /**
   * Un paiement sur un achat (ACH-04). L'achat est verrouillé : deux paiements
   * simultanés ne peuvent pas, à eux deux, dépasser le reste dû.
   */
  payPurchase(
    boutiqueId: string,
    purchaseId: string,
    input: PaymentInput,
  ): Promise<PayPurchaseOutcome>;

  /**
   * Un paiement à un fournisseur : réparti sur ses achats non soldés, les plus anciens
   * d'abord ; le surplus éventuel (dette héritée de paiements sans achat) reste rattaché
   * au fournisseur. Jamais plus que ce qu'on lui doit.
   */
  paySupplier(
    boutiqueId: string,
    supplierId: string,
    input: PaymentInput,
  ): Promise<PaySupplierOutcome>;
}
