import {
  assertPackagingQuantity,
  packagingSalePrice,
  PackagingError,
  splitIntoPackagings,
  toBaseQuantity,
  unitPriceFromPackaging,
} from './packaging';

describe('conditionnements (RG-21)', () => {
  it('convertit des cartons en unités de base', () => {
    expect(toBaseQuantity(10, 24)).toBe(240);
    expect(toBaseQuantity(1, 24)).toBe(24);
  });

  it('accepte une quantité décimale dans l’unité de base', () => {
    expect(toBaseQuantity(2.5, 1)).toBe(2.5);
  });

  it('refuse une quantité nulle ou négative', () => {
    expect(() => toBaseQuantity(0, 24)).toThrow(PackagingError);
    expect(() => toBaseQuantity(-1, 24)).toThrow(PackagingError);
  });

  it('refuse un conditionnement de 1 ou non entier', () => {
    expect(() => assertPackagingQuantity(1)).toThrow(PackagingError);
    expect(() => assertPackagingQuantity(12.5)).toThrow(PackagingError);
    expect(() => assertPackagingQuantity(24)).not.toThrow();
  });

  it('découpe un stock en cartons et pièces : 34 = 2 × 12 + 10', () => {
    expect(splitIntoPackagings(34, 12)).toEqual({
      conditionnements: 2,
      reste: 10,
    });
  });

  it('garde un stock négatif tel quel', () => {
    expect(splitIntoPackagings(-2, 12)).toEqual({
      conditionnements: 0,
      reste: -2,
    });
  });

  it('prend le prix de gros du carton quand il existe', () => {
    expect(packagingSalePrice(12, 25_000, 290_000)).toBe(290_000);
    expect(packagingSalePrice(12, 25_000, null)).toBe(300_000);
  });

  it('donne le prix par pièce d’un carton, arrondi au franc', () => {
    expect(unitPriceFromPackaging(290_000, 12)).toBe(24_167);
  });
});
