import type { RawRow } from './import-parser';
import {
  validateRows,
  type ImportReference,
  type ValidationResult,
} from './import-rows';

const reference: ImportReference = {
  units: [
    {
      id: 'u-piece',
      code: 'PIECE',
      nom: 'pièce',
      decimale: false,
      actif: true,
    },
    { id: 'u-kg', code: 'KG', nom: 'kg', decimale: true, actif: true },
    { id: 'u-lot', code: 'LOT', nom: 'lot', decimale: false, actif: false },
  ],
  categories: [
    { id: 'c-hyg', nom: 'Hygiène et beauté', actif: true },
    { id: 'c-old', nom: 'Ancienne', actif: false },
  ],
  usedBarcodes: new Map([['6000000000001', 'Eau 1,5 l']]),
};

function row(line: number, values: RawRow['values']): RawRow {
  return { line, values };
}

const base = { nom: 'Savon Lux', unite: 'pièce', prixMin: '2500' };

function run(...rows: RawRow[]): ValidationResult {
  return validateRows(rows, reference);
}

describe('validateRows — lignes valides', () => {
  it('accepte le minimum : nom, unité, et le prix minimum s’il est donné', () => {
    const { valid, errors } = run(row(2, base));

    expect(errors).toEqual([]);
    expect(valid).toEqual([
      {
        ligne: 2,
        product: {
          nom: 'Savon Lux',
          unitId: 'u-piece',
          categoryId: null,
          supplierId: null,
          prixVente: null,
          prixMin: 2500n,
          prixGros: null,
          prixMinGros: null,
          prixAchat: 0n,
          seuilAlerte: 0,
          datePeremption: null,
          codeBarres: null,
          imageUrl: null,
        },
      },
    ]);
  });

  it('lit toutes les colonnes', () => {
    const { valid } = run(
      row(2, {
        ...base,
        prixAchat: '1 800',
        categorie: 'hygiene et BEAUTE',
        seuilAlerte: '5',
        datePeremption: '31/03/2027',
        codeBarres: '6001234567890',
      }),
    );

    expect(valid[0]?.product).toMatchObject({
      prixAchat: 1800n,
      categoryId: 'c-hyg',
      seuilAlerte: 5,
      codeBarres: '6001234567890',
    });
    expect(valid[0]?.product.datePeremption?.toISOString()).toBe(
      '2027-03-31T00:00:00.000Z',
    );
  });

  it("retrouve l'unité par son nom ou son code, sans accent ni casse", () => {
    const { valid } = run(
      row(2, { ...base, unite: 'PIECE' }),
      row(3, { ...base, unite: 'Pièce' }),
      row(4, { ...base, unite: ' kg ', seuilAlerte: '2,5' }),
    );

    expect(valid.map((v) => v.product.unitId)).toEqual([
      'u-piece',
      'u-piece',
      'u-kg',
    ]);
  });
});

describe('validateRows — lignes en erreur', () => {
  const messageOf = (values: RawRow['values']): string | undefined =>
    run(row(7, values)).errors[0]?.message;

  it('signale nom trop court, unité absente, prix invalide', () => {
    const error = run(row(5, { nom: 'x', unite: '', prixMin: 'abc' }))
      .errors[0];

    expect(error?.ligne).toBe(5);
    expect(error?.produit).toBe('x');
    expect(error?.message).toContain('Le nom doit avoir');
    expect(error?.message).toContain("L'unité est obligatoire.");
    expect(error?.message).toContain('Prix minimum');
  });

  it('nomme l’unité ou la catégorie inconnue ou désactivée', () => {
    expect(messageOf({ ...base, unite: 'planche' })).toBe(
      'Unité « planche » inconnue.',
    );
    expect(messageOf({ ...base, unite: 'lot' })).toBe(
      'Unité « lot » désactivée.',
    );
    expect(messageOf({ ...base, categorie: 'Jouets' })).toBe(
      'Catégorie « Jouets » inconnue.',
    );
    expect(messageOf({ ...base, categorie: 'ancienne' })).toBe(
      'Catégorie « Ancienne » désactivée.',
    );
  });

  it('refuse un prix décimal ou négatif', () => {
    expect(messageOf({ ...base, prixMin: '12,5' })).toContain('Prix minimum');
    expect(messageOf({ ...base, prixAchat: '-3' })).toContain("Prix d'achat");
  });

  it('RG-17 : un seuil décimal n’est permis que pour une unité décimale', () => {
    expect(messageOf({ ...base, seuilAlerte: '2,5' })).toContain(
      'se compte en entiers',
    );
    expect(
      run(row(2, { ...base, unite: 'kg', seuilAlerte: '2,5' })).errors,
    ).toEqual([]);
  });

  it('refuse une date qui n’existe pas', () => {
    expect(messageOf({ ...base, datePeremption: '31/02/2027' })).toContain(
      'Date de péremption invalide',
    );
  });

  it('RG-15 : refuse un code déjà utilisé, avec le nom du produit', () => {
    expect(messageOf({ ...base, codeBarres: '6000000000001' })).toBe(
      'Ce code-barres est déjà utilisé par « Eau 1,5 l ».',
    );
  });

  it('RG-15 : refuse un code présent deux fois dans le fichier, en citant la première ligne', () => {
    const { valid, errors } = run(
      row(2, { ...base, codeBarres: '6001111111111' }),
      row(3, { ...base, nom: 'Autre', codeBarres: '6001111111111' }),
    );

    expect(valid).toHaveLength(1);
    expect(errors).toEqual([
      {
        ligne: 3,
        produit: 'Autre',
        message: 'Code-barres déjà présent à la ligne 2.',
      },
    ]);
  });

  it('un code refusé n’empêche pas un autre produit de le prendre plus bas', () => {
    const { valid, errors } = run(
      row(2, {
        ...base,
        nom: 'Produit A',
        unite: 'planche',
        codeBarres: '6002222222222',
      }),
      row(3, { ...base, nom: 'Produit B', codeBarres: '6002222222222' }),
    );

    expect(errors.map((e) => e.ligne)).toEqual([2]);
    expect(valid.map((v) => v.ligne)).toEqual([3]);
  });

  it('une ligne en erreur ne bloque pas les autres, et cumule ses problèmes', () => {
    const { valid, errors } = run(
      row(2, base),
      row(3, { nom: 'Mauvaise', unite: 'planche', prixMin: 'x' }),
      row(4, { ...base, nom: 'Riz', unite: 'kg', prixMin: '12000' }),
    );

    expect(valid.map((v) => v.ligne)).toEqual([2, 4]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toContain('Unité « planche » inconnue.');
    expect(errors[0]?.message).toContain('Prix minimum');
  });

  it('une ligne sans nom est signalée sans nom de produit', () => {
    expect(run(row(2, { ...base, nom: '' })).errors[0]?.produit).toBeNull();
  });
});

describe('validateRows — prix de gros', () => {
  it('lit le prix gros et le minimum gros, facultatifs', () => {
    const { valid, errors } = run(
      row(2, { ...base, prixGros: '2400', prixMinGros: '2200' }),
    );
    expect(errors).toEqual([]);
    expect(valid[0]?.product).toMatchObject({
      prixGros: 2400n,
      prixMinGros: 2200n,
    });
  });

  it('une case vide veut dire « le prix détail s’applique »', () => {
    const { valid } = run(row(2, { ...base, prixGros: '', prixMinGros: ' ' }));
    expect(valid[0]?.product).toMatchObject({
      prixGros: null,
      prixMinGros: null,
    });
  });

  it('refuse un prix gros décimal, et un minimum gros au-dessus du prix gros', () => {
    const decimal = run(row(2, { ...base, prixGros: '12,5' }));
    expect(decimal.errors[0]?.message).toContain('Prix gros');
    const inverse = run(
      row(3, { ...base, prixGros: '2000', prixMinGros: '2500' }),
    );
    expect(inverse.errors[0]?.message).toContain(
      'Prix minimum gros : pas plus haut que le prix gros.',
    );
  });
});
