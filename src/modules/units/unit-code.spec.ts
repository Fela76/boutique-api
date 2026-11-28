import { normalizeName, toBaseCode, uniqueCode } from './unit-code';

describe('normalizeName', () => {
  it('ignore la casse, les accents et les espaces en trop', () => {
    expect(normalizeName('  Boîte  ')).toBe('boite');
    expect(normalizeName('MÈTRE')).toBe(normalizeName('metre'));
    expect(normalizeName('fût   de  20 l')).toBe('fut de 20 l');
  });
});

describe('toBaseCode', () => {
  it('met en majuscules sans accent', () => {
    expect(toBaseCode('boîte')).toBe('BOITE');
    expect(toBaseCode('pièce')).toBe('PIECE');
  });

  it('remplace les séparateurs par un tiret bas', () => {
    expect(toBaseCode('fût de 20 l')).toBe('FUT_DE_20_L');
    expect(toBaseCode('  sac (50 kg) ')).toBe('SAC_50_KG');
  });

  it("renvoie une chaîne vide s'il n'y a ni lettre ni chiffre", () => {
    expect(toBaseCode('---')).toBe('');
    expect(toBaseCode('   ')).toBe('');
  });
});

describe('uniqueCode', () => {
  it('garde le code libre tel quel', () => {
    expect(uniqueCode('PIECE', new Set(['KG']))).toBe('PIECE');
  });

  it('ajoute un numéro quand le code est pris', () => {
    expect(uniqueCode('PIECE', new Set(['PIECE']))).toBe('PIECE_2');
    expect(uniqueCode('PIECE', new Set(['PIECE', 'PIECE_2']))).toBe('PIECE_3');
  });
});
