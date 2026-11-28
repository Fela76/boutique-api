import {
  allowedReasons,
  assertReason,
  inventoryGap,
  isReversible,
  isSoonExpired,
  stockState,
  StockRuleError,
  suggestedOrderQuantity,
} from './stock-rules';

describe('motifs (RG-24)', () => {
  it('une sortie accepte « Retour au fournisseur », pas « Comptage »', () => {
    expect(allowedReasons('SORTIE')).toContain('RETOUR_FOURNISSEUR');
    expect(() => assertReason('SORTIE', 'COMPTAGE', null)).toThrow(
      StockRuleError,
    );
  });

  it('« Autre » exige une précision', () => {
    expect(() => assertReason('SORTIE', 'AUTRE', null)).toThrow(StockRuleError);
    expect(() => assertReason('SORTIE', 'AUTRE', '  ')).toThrow(StockRuleError);
    expect(() =>
      assertReason('SORTIE', 'AUTRE', 'Don à la mosquée'),
    ).not.toThrow();
  });

  it('une vente ne s’annule pas par un mouvement inverse', () => {
    expect(isReversible('VENTE')).toBe(false);
    expect(isReversible('SORTIE')).toBe(true);
  });
});

describe('état du stock (STK-01)', () => {
  it.each([
    [-2, 10, 'NEGATIF'],
    [0, 10, 'EPUISE'],
    [10, 10, 'FAIBLE'],
    [4.5, 10, 'FAIBLE'],
    [11, 10, 'NORMAL'],
  ] as const)('stock %p, seuil %p → %p', (quantite, seuil, attendu) => {
    expect(stockState(quantite, seuil)).toBe(attendu);
  });
});

describe('bientôt périmé (STK-09)', () => {
  const today = new Date('2026-11-24T00:00:00Z');

  it('dans les 30 jours et en stock', () => {
    expect(isSoonExpired(10, new Date('2026-12-20T00:00:00Z'), today)).toBe(
      true,
    );
  });

  it('pas si le stock est vide ou la date lointaine', () => {
    expect(isSoonExpired(0, new Date('2026-12-01T00:00:00Z'), today)).toBe(
      false,
    );
    expect(isSoonExpired(10, new Date('2027-03-01T00:00:00Z'), today)).toBe(
      false,
    );
    expect(isSoonExpired(10, null, today)).toBe(false);
  });
});

describe('écart d’inventaire (STK-06)', () => {
  it('187 attendus, 183 comptés à 6 000 : −4, soit −24 000 GNF', () => {
    expect(inventoryGap(187, 183, 6_000)).toEqual({
      ecart: -4,
      valeurEcart: -24_000,
    });
  });

  it('un stock négatif compté à 0 donne un écart positif', () => {
    expect(inventoryGap(-2, 0, 18_000)).toEqual({
      ecart: 2,
      valeurEcart: 36_000,
    });
  });

  it('refuse un comptage négatif', () => {
    expect(() => inventoryGap(5, -1, 1_000)).toThrow(StockRuleError);
  });
});

describe('à commander (STK-04)', () => {
  it('rien à commander au-dessus du seuil', () => {
    expect(suggestedOrderQuantity(30, 12, 12)).toBe(0);
  });

  it('remonte à 2 × le seuil, en cartons entiers', () => {
    // 4 en stock, seuil 12 → besoin 20 → 2 cartons de 12.
    expect(suggestedOrderQuantity(4, 12, 12)).toBe(2);
  });

  it('propose au moins un conditionnement', () => {
    expect(suggestedOrderQuantity(12, 12, 50)).toBe(1);
  });
});
