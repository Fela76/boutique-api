export const RECEPTIONS_REPOSITORY = Symbol('RECEPTIONS_REPOSITORY');

export interface ReceiveLine {
  purchaseItemId: string;
  /** En unité de base, positive. */
  quantite: number;
  /** AAAA-MM-JJ. */
  datePeremption: string | null;
}

export interface ReceiveInput {
  /** AAAA-MM-JJ. */
  date: string;
  /** GNF entiers, répartis sur les lignes au prorata de leur valeur (RG-22). */
  frais: number;
  lignes: ReceiveLine[];
  userId: string;
  deviceId: string | null;
  now: Date;
}

/** Le repository dit ce qui s'est passé ; le service traduit en erreurs HTTP. */
export type ReceiveOutcome =
  | { kind: 'received'; receptionId: string }
  | { kind: 'notFound' }
  | { kind: 'unknownLine'; purchaseItemId: string }
  | { kind: 'decimal'; unit: string }
  | { kind: 'exceeds'; purchaseItemId: string; restant: number; nom: string };

export interface IReceptionsRepository {
  /**
   * Une réception, en une transaction (RG-02, RG-14, RG-22) : lignes reçues, frais
   * répartis, mouvements RECEPTION par le grand livre, coût de revient des produits,
   * état de réception de l'achat. L'achat est verrouillé : deux réceptions
   * simultanées passent l'une après l'autre.
   */
  receive(
    boutiqueId: string,
    purchaseId: string,
    input: ReceiveInput,
  ): Promise<ReceiveOutcome>;
}
