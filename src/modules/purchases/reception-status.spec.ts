import {
  assertReceivable,
  ReceptionError,
  receptionStatus,
  remainingQuantity,
} from './reception-status';

describe('état de réception (ACH-03)', () => {
  it('rien reçu : en attente', () => {
    expect(receptionStatus([{ quantite: 240, quantiteRecue: 0 }])).toBe(
      'EN_ATTENTE',
    );
  });

  it('une partie reçue : partiel', () => {
    expect(
      receptionStatus([
        { quantite: 240, quantiteRecue: 240 },
        { quantite: 192, quantiteRecue: 120 },
      ]),
    ).toBe('PARTIEL');
  });

  it('tout reçu : reçu', () => {
    expect(
      receptionStatus([
        { quantite: 240, quantiteRecue: 240 },
        { quantite: 42.5, quantiteRecue: 42.5 },
      ]),
    ).toBe('RECU');
  });

  it('calcule ce qui reste à recevoir', () => {
    expect(remainingQuantity({ quantite: 192, quantiteRecue: 120 })).toBe(72);
  });

  it('refuse de recevoir plus que le reste (RG-14)', () => {
    const line = { quantite: 192, quantiteRecue: 120 };
    expect(() => assertReceivable(line, 72)).not.toThrow();
    expect(() => assertReceivable(line, 73)).toThrow(ReceptionError);
    expect(() => assertReceivable(line, 0)).toThrow(ReceptionError);
  });
});
