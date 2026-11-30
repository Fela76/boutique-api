import { parseAmount, parseDate, parseQuantity } from './import-values';

describe('parseAmount', () => {
  it('lit un montant entier, espaces tolérés', () => {
    expect(parseAmount('2500')).toBe(2500);
    expect(parseAmount('125 000')).toBe(125000);
    expect(parseAmount('0')).toBe(0);
  });

  it('accepte les espaces insécables que produit Excel en français', () => {
    const nbsp = String.fromCharCode(0xa0);
    const narrow = String.fromCharCode(0x202f);

    expect(parseAmount(`125${nbsp}000`)).toBe(125000);
    expect(parseAmount(`1${narrow}250${narrow}000`)).toBe(1250000);
    expect(parseQuantity(`1${nbsp}250,5`)).toBe(1250.5);
  });

  it('refuse le vide, un décimal, un négatif et du texte', () => {
    for (const text of ['', '  ', '12,5', '12.5', '-5', 'abc', '12a']) {
      expect(parseAmount(text)).toBeNull();
    }
  });
});

describe('parseQuantity', () => {
  it('lit un entier ou un décimal avec virgule ou point', () => {
    expect(parseQuantity('5')).toBe(5);
    expect(parseQuantity('2,5')).toBe(2.5);
    expect(parseQuantity('2.125')).toBe(2.125);
  });

  it('refuse 4 décimales, un négatif et du texte', () => {
    for (const text of ['', '1,2345', '-1', 'x']) {
      expect(parseQuantity(text)).toBeNull();
    }
  });
});

describe('parseDate', () => {
  it('lit le format ISO et le format français', () => {
    expect(parseDate('2027-03-31')?.toISOString()).toBe(
      '2027-03-31T00:00:00.000Z',
    );
    expect(parseDate('31/03/2027')?.toISOString()).toBe(
      '2027-03-31T00:00:00.000Z',
    );
    expect(parseDate('5/1/2027')?.toISOString()).toBe(
      '2027-01-05T00:00:00.000Z',
    );
  });

  it("refuse un jour qui n'existe pas, un mois impossible et du texte", () => {
    for (const text of [
      '31/02/2027',
      '2027-13-01',
      '2027-02-30',
      'demain',
      '',
    ]) {
      expect(parseDate(text)).toBeNull();
    }
  });

  it('accepte le 29 février d’une année bissextile seulement', () => {
    expect(parseDate('29/02/2028')).not.toBeNull();
    expect(parseDate('29/02/2027')).toBeNull();
  });
});
