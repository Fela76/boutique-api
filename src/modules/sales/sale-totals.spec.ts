import {
  computeSaleTotals,
  isDiscountAllowed,
  lineTotal,
  SaleTotalsError,
} from './sale-totals';

describe('lineTotal', () => {
  it('multiplie quantité et prix', () => {
    expect(lineTotal({ quantite: 3, prixUnitaire: 2500 })).toBe(7500);
  });

  it('accepte une quantité décimale (kg, litre) et arrondit au franc', () => {
    expect(lineTotal({ quantite: 1.5, prixUnitaire: 12000 })).toBe(18000);
    expect(lineTotal({ quantite: 0.333, prixUnitaire: 1000 })).toBe(333);
  });

  it('refuse une quantité nulle', () => {
    expect(() => lineTotal({ quantite: 0, prixUnitaire: 100 })).toThrow(
      SaleTotalsError,
    );
  });
});

describe('computeSaleTotals', () => {
  const panier = [
    { quantite: 2, prixUnitaire: 15000 },
    { quantite: 1, prixUnitaire: 5000 },
  ];

  it('vente en espèces avec monnaie à rendre (RG-07)', () => {
    const t = computeSaleTotals({
      lignes: panier,
      remise: 0,
      paiements: [{ moyen: 'ESPECES', montant: 35000 }],
      especesDonnees: 50000,
    });
    expect(t).toEqual({
      sousTotal: 35000,
      total: 35000,
      montantRegle: 35000,
      monnaieRendue: 15000,
      resteDu: 0,
      estACredit: false,
    });
  });

  it('paiement partagé espèces + Orange Money', () => {
    const t = computeSaleTotals({
      lignes: panier,
      remise: 0,
      paiements: [
        { moyen: 'ESPECES', montant: 20000 },
        { moyen: 'ORANGE_MONEY', montant: 15000 },
      ],
      especesDonnees: 20000,
    });
    expect(t.montantRegle).toBe(35000);
    expect(t.monnaieRendue).toBe(0);
  });

  it('vente à crédit : le reste est dû (RG-08)', () => {
    const t = computeSaleTotals({
      lignes: panier,
      remise: 5000,
      paiements: [{ moyen: 'MTN_MOMO', montant: 10000 }],
    });
    expect(t.total).toBe(30000);
    expect(t.resteDu).toBe(20000);
    expect(t.estACredit).toBe(true);
  });

  it('refuse des paiements supérieurs au total', () => {
    expect(() =>
      computeSaleTotals({
        lignes: panier,
        remise: 0,
        paiements: [{ moyen: 'ORANGE_MONEY', montant: 40000 }],
      }),
    ).toThrow('Les paiements dépassent le total de la vente.');
  });

  it('refuse un montant donné inférieur à la part en espèces', () => {
    expect(() =>
      computeSaleTotals({
        lignes: panier,
        remise: 0,
        paiements: [{ moyen: 'ESPECES', montant: 35000 }],
        especesDonnees: 30000,
      }),
    ).toThrow(SaleTotalsError);
  });

  it('refuse une remise supérieure au sous-total', () => {
    expect(() =>
      computeSaleTotals({ lignes: panier, remise: 40000, paiements: [] }),
    ).toThrow('La remise dépasse le sous-total.');
  });

  it('refuse une vente vide', () => {
    expect(() =>
      computeSaleTotals({ lignes: [], remise: 0, paiements: [] }),
    ).toThrow(SaleTotalsError);
  });
});

describe('isDiscountAllowed (RG-04)', () => {
  it('refuse toute remise quand le plafond est 0 %', () => {
    expect(isDiscountAllowed(1, 10000, 0)).toBe(false);
    expect(isDiscountAllowed(0, 10000, 0)).toBe(true);
  });

  it('accepte jusqu’au plafond inclus', () => {
    expect(isDiscountAllowed(500, 10000, 5)).toBe(true);
    expect(isDiscountAllowed(501, 10000, 5)).toBe(false);
  });
});
