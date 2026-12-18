import { allocateRepayments } from './repayment-allocation';

const day = (n: number): Date => new Date(Date.UTC(2026, 11, n));
const pay = (id: string, montant: bigint, d: number) => ({
  id,
  montant,
  moyen: 'ESPECES',
  occurredAt: day(d),
});

describe('allocateRepayments', () => {
  it("sans remboursement, rien n'est remboursé", () => {
    const out = allocateRepayments([{ id: 's1', resteDu: 8000n }], []);
    expect(out.get('s1')?.rembourse).toBe(0n);
  });

  it('un remboursement partiel reste sur la seule vente', () => {
    const out = allocateRepayments(
      [{ id: 's1', resteDu: 8000n }],
      [pay('p1', 3000n, 5)],
    );
    expect(out.get('s1')?.rembourse).toBe(3000n);
    expect(out.get('s1')?.parts).toEqual([
      { paymentId: 'p1', montant: 3000n, moyen: 'ESPECES', occurredAt: day(5) },
    ]);
  });

  it("solde la plus ancienne vente d'abord, puis passe à la suivante", () => {
    const out = allocateRepayments(
      [
        { id: 'vieille', resteDu: 5000n },
        { id: 'recente', resteDu: 4000n },
      ],
      [pay('p1', 3000n, 5), pay('p2', 4000n, 6)],
    );
    expect(out.get('vieille')?.rembourse).toBe(5000n);
    expect(out.get('vieille')?.parts.map((p) => p.montant)).toEqual([
      3000n,
      2000n,
    ]);
    expect(out.get('recente')?.rembourse).toBe(2000n);
  });

  it('un remboursement en trop ne dépasse jamais le reste dû', () => {
    const out = allocateRepayments(
      [{ id: 's1', resteDu: 1000n }],
      [pay('p1', 5000n, 5)],
    );
    expect(out.get('s1')?.rembourse).toBe(1000n);
  });
});
