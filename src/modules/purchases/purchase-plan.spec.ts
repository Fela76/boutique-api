import {
  paymentStatus,
  planLine,
  PurchaseRuleError,
  remainingToPay,
} from './purchase-plan';

describe('planLine — une ligne saisie en conditionnement (RG-13)', () => {
  it('10 cartons de 24 à 252 000 : 240 pièces à 10 500, pour 2 520 000 GNF', () => {
    expect(planLine(10, 252_000, 24)).toEqual({
      quantite: 240,
      coutTotal: 2_520_000,
      coutUnitaire: 10_500,
    });
  });

  it('à l’unité de base, le conditionnement vaut 1', () => {
    expect(planLine(12, 1_800, 1)).toEqual({
      quantite: 12,
      coutTotal: 21_600,
      coutUnitaire: 1_800,
    });
  });

  it('accepte une quantité décimale (riz en vrac) sans erreur d’arrondi', () => {
    expect(planLine(42.5, 7_600, 1)).toEqual({
      quantite: 42.5,
      coutTotal: 323_000,
      coutUnitaire: 7_600,
    });
    expect(planLine(0.1, 3_000, 1).quantite).toBe(0.1);
  });

  it('arrondit le coût unitaire et le total au franc', () => {
    // 100 000 le carton de 24 : 4 166,67 la pièce.
    expect(planLine(3, 100_000, 24)).toEqual({
      quantite: 72,
      coutTotal: 300_000,
      coutUnitaire: 4_167,
    });
  });

  it('un coût à zéro est permis (échantillon gratuit)', () => {
    expect(planLine(2, 0, 6)).toEqual({
      quantite: 12,
      coutTotal: 0,
      coutUnitaire: 0,
    });
  });

  it('refuse une quantité nulle ou négative, et un coût négatif', () => {
    expect(() => planLine(0, 1_000, 1)).toThrow(PurchaseRuleError);
    expect(() => planLine(-2, 1_000, 1)).toThrow(PurchaseRuleError);
    expect(() => planLine(1, -1, 1)).toThrow(PurchaseRuleError);
    expect(() => planLine(1, Number.NaN, 1)).toThrow(PurchaseRuleError);
  });
});

describe('paymentStatus', () => {
  it('payé, partiel, non payé', () => {
    expect(paymentStatus(100_000, 100_000)).toBe('PAYE');
    expect(paymentStatus(100_000, 30_000)).toBe('PARTIEL');
    expect(paymentStatus(100_000, 0)).toBe('NON_PAYE');
  });

  it('un achat à 0 GNF est soldé', () => {
    expect(paymentStatus(0, 0)).toBe('PAYE');
  });

  it('un trop-payé reste « payé »', () => {
    expect(paymentStatus(100_000, 120_000)).toBe('PAYE');
  });
});

describe('remainingToPay', () => {
  it('total − payé, jamais négatif', () => {
    expect(remainingToPay(100_000, 30_000)).toBe(70_000);
    expect(remainingToPay(100_000, 100_000)).toBe(0);
    expect(remainingToPay(100_000, 150_000)).toBe(0);
  });
});
