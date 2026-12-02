import { baseQuantity, lineLabel, SalePlanError, unitPrice } from './sale-plan';

const savon = { prixVente: 2_500n };
const carton = { nom: 'Carton', quantiteBase: 24, prixVente: 58_000n };
const cartonSansPrix = { nom: 'Carton', quantiteBase: 24, prixVente: null };

describe('unitPrice — le prix vient du produit, jamais du vendeur (RG-04)', () => {
  it('l’unité de base : le prix du produit', () => {
    expect(unitPrice(savon, null)).toBe(2_500);
  });

  it('un conditionnement avec son prix de gros : ce prix', () => {
    expect(unitPrice(savon, carton)).toBe(58_000);
  });

  it('un conditionnement sans prix : le contenu × le prix de l’unité (RG-21)', () => {
    expect(unitPrice(savon, cartonSansPrix)).toBe(60_000);
  });
});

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
