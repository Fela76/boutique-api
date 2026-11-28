import { allocateReceptionFees, CostAllocationError } from './cost-allocation';

describe('répartition des frais de réception (RG-22)', () => {
  it('sans frais, le coût de revient est le coût d’achat', () => {
    expect(
      allocateReceptionFees([{ quantite: 240, coutUnitaire: 10_500 }], 0),
    ).toEqual([{ frais: 0, coutRevientUnitaire: 10_500 }]);
  });

  it('ajoute les frais d’une ligne seule au coût unitaire', () => {
    // 120 bouteilles à 21 000 + 60 000 de transport = 21 500 la bouteille.
    expect(
      allocateReceptionFees([{ quantite: 120, coutUnitaire: 21_000 }], 60_000),
    ).toEqual([{ frais: 60_000, coutRevientUnitaire: 21_500 }]);
  });

  it('répartit au prorata de la valeur des lignes', () => {
    const result = allocateReceptionFees(
      [
        { quantite: 100, coutUnitaire: 3_000 }, // 300 000
        { quantite: 50, coutUnitaire: 2_000 }, // 100 000
      ],
      40_000,
    );
    expect(result.map((line) => line.frais)).toEqual([30_000, 10_000]);
    expect(result.map((line) => line.coutRevientUnitaire)).toEqual([
      3_300, 2_200,
    ]);
  });

  it('la somme des parts vaut exactement les frais', () => {
    const result = allocateReceptionFees(
      [
        { quantite: 3, coutUnitaire: 1_000 },
        { quantite: 3, coutUnitaire: 1_000 },
        { quantite: 3, coutUnitaire: 1_000 },
      ],
      10_000,
    );
    expect(result.reduce((sum, line) => sum + line.frais, 0)).toBe(10_000);
    expect(result.map((line) => line.frais)).toEqual([3_334, 3_333, 3_333]);
  });

  it('accepte une quantité décimale (riz en vrac)', () => {
    const [line] = allocateReceptionFees(
      [{ quantite: 42.5, coutUnitaire: 7_600 }],
      8_500,
    );
    expect(line).toEqual({ frais: 8_500, coutRevientUnitaire: 7_800 });
  });

  it('refuse des frais négatifs et une quantité nulle', () => {
    expect(() =>
      allocateReceptionFees([{ quantite: 1, coutUnitaire: 1 }], -1),
    ).toThrow(CostAllocationError);
    expect(() =>
      allocateReceptionFees([{ quantite: 0, coutUnitaire: 1 }], 0),
    ).toThrow(CostAllocationError);
  });
});
