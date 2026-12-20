/**
 * Ce qui a changé sur le serveur pendant qu'une vente déjà encaissée attendait d'être envoyée
 * (SYN-07). La vente est gardée telle qu'elle a été faite ; chacun de ces points la marque
 * « à vérifier » pour l'admin.
 */
export interface SaleIssue {
  type: 'PRIX_DIFFERENT' | 'PRODUIT_DESACTIVE' | 'MODIFICATION_CONCURRENTE';
  message: string;
}

const gnf = (amount: number): string =>
  `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} GNF`;

export const issues = {
  belowMinimum: (
    name: string,
    paid: number,
    minimum: number,
    tarif: 'DETAIL' | 'GROS' = 'DETAIL',
  ): SaleIssue => ({
    type: 'PRIX_DIFFERENT',
    message: `${name} : vendu ${gnf(paid)}, sous le prix minimum${tarif === 'GROS' ? ' de gros' : ''} de ${gnf(minimum)}.`,
  }),
  discountBelowMinimum: (discount: number): SaleIssue => ({
    type: 'PRIX_DIFFERENT',
    message: `La remise de ${gnf(discount)} fait passer un article sous son prix minimum.`,
  }),
  productDisabled: (name: string): SaleIssue => ({
    type: 'PRODUIT_DESACTIVE',
    message: `${name} a été désactivé avant que cette vente soit envoyée.`,
  }),
  packagingDisabled: (name: string, packaging: string): SaleIssue => ({
    type: 'PRODUIT_DESACTIVE',
    message: `${name} (${packaging}) a été désactivé avant que cette vente soit envoyée.`,
  }),
  customerDisabled: (): SaleIssue => ({
    type: 'MODIFICATION_CONCURRENTE',
    message: 'Le client a été désactivé avant que cette vente soit envoyée.',
  }),
  paymentDisabled: (label: string): SaleIssue => ({
    type: 'MODIFICATION_CONCURRENTE',
    message: `${label} a été désactivé dans les réglages avant que cette vente soit envoyée.`,
  }),
  discount: (discount: number, ceilingPct: number): SaleIssue => ({
    type: 'PRIX_DIFFERENT',
    message: `Remise de ${gnf(discount)}, au-dessus du plafond actuel de ${String(ceilingPct)} %.`,
  }),
};
