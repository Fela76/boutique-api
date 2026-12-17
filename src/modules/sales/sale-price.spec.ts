import {
  indicativePrice,
  isBelowMinimum,
  maxDiscountKeepingFloors,
  minimumPrice,
} from './sale-price';

const riz = { prixVente: 350_000, prixMin: 320_000 };
const libre = { prixVente: null, prixMin: null };

describe('prix indicatif', () => {
  it('est celui de la pièce, ou rien', () => {
    expect(indicativePrice(riz, null)).toBe(350_000);
    expect(indicativePrice(libre, null)).toBeNull();
  });
  it('est celui du carton, sinon la pièce × le contenu', () => {
    const p = { prixVente: 5_000, prixMin: null };
    expect(
      indicativePrice(p, {
        quantiteBase: 24,
        prixVente: 100_000,
        prixMin: null,
      }),
    ).toBe(100_000);
    expect(
      indicativePrice(p, { quantiteBase: 24, prixVente: null, prixMin: null }),
    ).toBe(120_000);
    expect(
      indicativePrice(libre, {
        quantiteBase: 24,
        prixVente: null,
        prixMin: null,
      }),
    ).toBeNull();
  });
});

describe('prix minimum', () => {
  it('est celui du carton, sinon celui de la pièce × le contenu', () => {
    const p = { prixVente: 5_000, prixMin: 4_000 };
    expect(
      minimumPrice(p, { quantiteBase: 24, prixVente: null, prixMin: 90_000 }),
    ).toBe(90_000);
    expect(
      minimumPrice(p, { quantiteBase: 24, prixVente: null, prixMin: null }),
    ).toBe(96_000);
    expect(minimumPrice(libre, null)).toBeNull();
  });
  it('refuse en dessous, accepte à égalité', () => {
    expect(isBelowMinimum(319_999, 320_000)).toBe(true);
    expect(isBelowMinimum(320_000, 320_000)).toBe(false);
    expect(isBelowMinimum(1, null)).toBe(false);
  });
});

describe('remise permise', () => {
  it('est nulle quand une ligne est déjà au minimum ou dessous', () => {
    expect(
      maxDiscountKeepingFloors(320_000, [
        { prixUnitaire: 320_000, plancher: 320_000 },
      ]),
    ).toBe(0);
    expect(
      maxDiscountKeepingFloors(310_000, [
        { prixUnitaire: 310_000, plancher: 320_000 },
      ]),
    ).toBe(0);
  });
  it('va jusqu’au minimum, pas plus', () => {
    expect(
      maxDiscountKeepingFloors(350_000, [
        { prixUnitaire: 350_000, plancher: 320_000 },
      ]),
    ).toBe(30_000);
  });
  it('ne se laisse pas contourner en ajoutant un article sans minimum', () => {
    expect(
      maxDiscountKeepingFloors(700_000, [
        { prixUnitaire: 350_000, plancher: 320_000 },
        { prixUnitaire: 350_000, plancher: null },
      ]),
    ).toBe(60_000);
  });
  it('est libre sans aucun minimum', () => {
    expect(
      maxDiscountKeepingFloors(10_000, [
        { prixUnitaire: 10_000, plancher: null },
      ]),
    ).toBe(10_000);
  });
});
