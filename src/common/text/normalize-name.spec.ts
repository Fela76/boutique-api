import { normalizeName } from './normalize-name';

describe('normalizeName', () => {
  it('ignore la casse, les accents et les espaces en trop', () => {
    expect(normalizeName('  Boîte  ')).toBe('boite');
    expect(normalizeName('MÈTRE')).toBe(normalizeName('metre'));
    expect(normalizeName('fût   de  20 l')).toBe('fut de 20 l');
  });

  it('distingue deux noms différents', () => {
    expect(normalizeName('Boissons')).not.toBe(normalizeName('Boisson'));
  });
});
