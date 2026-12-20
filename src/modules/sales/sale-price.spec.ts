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

describe('tarifs détail et gros', () => {
  const sac = {
    prixVente: 5_000,
    prixMin: 4_500,
    prixGros: 4_200,
    prixMinGros: 3_900,
  };
  const carton = {
    quantiteBase: 24,
    prixVente: 120_000,
    prixMin: 110_000,
    prixGros: 100_000,
    prixMinGros: 95_000,
  };

  it('sans tarif précisé, c’est le détail, comme avant', () => {
    expect(indicativePrice(sac, null)).toBe(5_000);
    expect(minimumPrice(sac, null)).toBe(4_500);
    expect(indicativePrice(sac, carton)).toBe(120_000);
  });

  it('la pièce au tarif gros', () => {
    expect(indicativePrice(sac, null, 'GROS')).toBe(4_200);
    expect(minimumPrice(sac, null, 'GROS')).toBe(3_900);
  });

  it('le carton au tarif gros, sinon son détail, sinon la pièce × le contenu', () => {
    expect(indicativePrice(sac, carton, 'GROS')).toBe(100_000);
    expect(minimumPrice(sac, carton, 'GROS')).toBe(95_000);
    const sansGros = { ...carton, prixGros: null, prixMinGros: null };
    expect(indicativePrice(sac, sansGros, 'GROS')).toBe(120_000);
    expect(minimumPrice(sac, sansGros, 'GROS')).toBe(110_000);
    const nu = { quantiteBase: 24, prixVente: null, prixMin: null };
    expect(indicativePrice(sac, nu, 'GROS')).toBe(100_800);
    expect(minimumPrice(sac, nu, 'GROS')).toBe(93_600);
    expect(indicativePrice(sac, nu)).toBe(120_000);
    expect(minimumPrice(sac, nu)).toBe(108_000);
  });

  it('un gros vide prend le prix détail (prix et minimum)', () => {
    const detailSeul = { prixVente: 5_000, prixMin: 4_500 };
    expect(indicativePrice(detailSeul, null, 'GROS')).toBe(5_000);
    expect(minimumPrice(detailSeul, null, 'GROS')).toBe(4_500);
  });

  it('un gros réglé sans minimum n’a pas de minimum (il ne retombe pas sur le détail)', () => {
    const grosLibre = { prixVente: 5_000, prixMin: 4_500, prixGros: 4_000 };
    expect(indicativePrice(grosLibre, null, 'GROS')).toBe(4_000);
    expect(minimumPrice(grosLibre, null, 'GROS')).toBeNull();
    expect(minimumPrice(grosLibre, null)).toBe(4_500);
  });

  it('un minimum gros seul garde le prix détail comme prix proposé', () => {
    const minSeul = { prixVente: 5_000, prixMin: 4_500, prixMinGros: 3_800 };
    expect(indicativePrice(minSeul, null, 'GROS')).toBe(5_000);
    expect(minimumPrice(minSeul, null, 'GROS')).toBe(3_800);
  });
});
