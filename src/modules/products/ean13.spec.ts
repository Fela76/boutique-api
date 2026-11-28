import {
  ean13CheckDigit,
  internalEan13,
  isInternalEan13,
  isValidEan13,
} from './ean13';

describe('EAN-13', () => {
  it('calcule la clé de contrôle d’un vrai code fabricant', () => {
    // 4006381333931 : exemple classique de code EAN-13 valide.
    expect(ean13CheckDigit('400638133393')).toBe(1);
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('4006381333932')).toBe(false);
  });

  it('génère un code interne valide commençant par 2', () => {
    const code = internalEan13(42);
    expect(code).toHaveLength(13);
    expect(code.startsWith('200000000042')).toBe(true);
    expect(isValidEan13(code)).toBe(true);
    expect(isInternalEan13(code)).toBe(true);
  });

  it('ne donne pas le même code à deux appareils', () => {
    expect(internalEan13(1, 1)).not.toBe(internalEan13(1, 2));
  });

  it('refuse un compteur ou un appareil hors limites', () => {
    expect(() => internalEan13(0)).toThrow();
    expect(() => internalEan13(1, 100)).toThrow();
  });

  it('ne prend pas un code fabricant pour un code interne', () => {
    expect(isInternalEan13('4006381333931')).toBe(false);
  });
});
