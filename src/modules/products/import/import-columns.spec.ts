import { mapHeaders, normalizeHeader } from './import-columns';

describe('normalizeHeader', () => {
  it('ignore casse, accents, apostrophes et tirets', () => {
    expect(normalizeHeader("Prix d'achat")).toBe('prix d achat');
    expect(normalizeHeader('  Code-barres ')).toBe('code barres');
    expect(normalizeHeader('Unité')).toBe('unite');
    expect(normalizeHeader('DATE DE PÉREMPTION')).toBe('date de peremption');
  });
});

describe('mapHeaders', () => {
  it('reconnaît les titres du modèle, quel que soit leur ordre', () => {
    const { index, missing } = mapHeaders([
      "Prix d'achat",
      'Nom',
      'Code-barres',
      'Unité',
      'Prix minimum',
      'Catégorie',
      "Seuil d'alerte",
      'Date de péremption',
    ]);

    expect(missing).toEqual([]);
    expect(index).toEqual({
      prixAchat: 0,
      nom: 1,
      codeBarres: 2,
      unite: 3,
      prixMin: 4,
      categorie: 5,
      seuilAlerte: 6,
      datePeremption: 7,
    });
  });

  it('accepte des variantes courantes de titres', () => {
    const { index, missing } = mapHeaders([
      'Désignation',
      'Unite',
      'Prix min',
      'EAN',
    ]);

    expect(missing).toEqual([]);
    expect(index).toMatchObject({
      nom: 0,
      unite: 1,
      prixMin: 2,
      codeBarres: 3,
    });
  });

  it('signale les colonnes obligatoires absentes', () => {
    expect(mapHeaders(['Nom', 'Catégorie']).missing).toEqual(['unite']);
  });

  it('ignore les colonnes inconnues et garde la première colonne en double', () => {
    const { index } = mapHeaders([
      'Nom',
      'Commentaire',
      'Unité',
      'Prix minimum',
      'Prix min',
    ]);

    expect(index.prixMin).toBe(3);
    expect(Object.keys(index)).toEqual(['nom', 'unite', 'prixMin']);
  });
});
