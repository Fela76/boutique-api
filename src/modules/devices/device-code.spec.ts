import { nextDeviceCode } from './device-code';

describe('nextDeviceCode', () => {
  it('commence à A1', () => {
    expect(nextDeviceCode([])).toBe('A1');
  });

  it('prend le plus grand numéro, même avec des trous', () => {
    expect(nextDeviceCode(['A1', 'A3'])).toBe('A4');
  });

  it('ignore les codes au format inattendu', () => {
    expect(nextDeviceCode(['B7', 'A2', 'test'])).toBe('A3');
  });
});
