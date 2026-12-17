import { baseQuantity, lineLabel, SalePlanError } from './sale-plan';

const carton = { nom: 'Carton', quantiteBase: 24, prixVente: 58_000n };

describe('lineLabel', () => {
  it('« pièce » ou « Carton de 24 »', () => {
    expect(lineLabel('pièce', null)).toBe('pièce');
    expect(lineLabel('pièce', carton)).toBe('Carton de 24');
  });
});

describe('baseQuantity — ce qui sort du stock', () => {
  it('2 cartons de 24 : 48 pièces', () => {
    expect(baseQuantity(2, carton)).toBe(48);
  });

  it('à l’unité de base, la quantité telle quelle, décimales comprises', () => {
    expect(baseQuantity(3, null)).toBe(3);
    expect(baseQuantity(1.5, null)).toBe(1.5);
    expect(baseQuantity(0.1, null)).toBe(0.1);
  });

  it('une quantité nulle ou négative est refusée', () => {
    expect(() => baseQuantity(0, carton)).toThrow(SalePlanError);
    expect(() => baseQuantity(-1, null)).toThrow(SalePlanError);
  });
});
