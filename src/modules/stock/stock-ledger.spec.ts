import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  StockLedger,
  assertQuantity,
  fromMilli,
  toMilli,
  type StockTx,
} from './stock-ledger';

describe('quantités du grand livre', () => {
  it('additionne sans erreur d’arrondi', () => {
    expect(fromMilli(toMilli(0.1) + toMilli(0.2))).toBe(0.3);
    expect(fromMilli(toMilli(1.005) + toMilli(2.004))).toBe(3.009);
  });

  it('accepte une entrée, une sortie et trois décimales', () => {
    expect(() => assertQuantity(24)).not.toThrow();
    expect(() => assertQuantity(-1.5)).not.toThrow();
    expect(() => assertQuantity(0.001)).not.toThrow();
  });

  it('refuse zéro, plus de trois décimales et les valeurs absurdes', () => {
    for (const quantite of [0, 0.0001, 1.2345, Number.NaN, Infinity]) {
      expect(() => assertQuantity(quantite)).toThrow(
        UnprocessableEntityException,
      );
    }
  });
});

describe('StockLedger.record', () => {
  const base = {
    boutiqueId: 'b1',
    productId: 'p1',
    type: 'CORRECTION' as const,
    quantite: 5,
    userId: 'u1',
    occurredAt: new Date('2026-12-01T10:00:00Z'),
  };

  /** Une transaction factice qui garde ce qu'on y écrit. */
  function fakeTx(options: { product: boolean; stock: string }) {
    const created: Record<string, unknown>[] = [];
    const updated: Record<string, unknown>[] = [];
    const tx = {
      product: {
        findFirst: jest
          .fn()
          .mockResolvedValue(options.product ? { coutRevient: 650n } : null),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ quantite: options.stock }]),
      stockMovement: {
        create: jest.fn((args: { data: Record<string, unknown> }) => {
          created.push(args.data);
          return Promise.resolve(args.data);
        }),
      },
      productStock: {
        update: jest.fn((args: { data: Record<string, unknown> }) => {
          updated.push(args.data);
          return Promise.resolve(args.data);
        }),
      },
    };
    return { tx: tx as unknown as StockTx, created, updated };
  }

  it('écrit stock avant et après, au coût de revient du produit, et met le cache à jour', async () => {
    const { tx, created, updated } = fakeTx({ product: true, stock: '10.000' });

    const result = await new StockLedger().record(tx, base);

    expect(result).toMatchObject({
      stockAvant: 10,
      stockApres: 15,
      coutUnitaire: 650n,
    });
    expect(created[0]).toMatchObject({
      boutiqueId: 'b1',
      productId: 'p1',
      type: 'CORRECTION',
      quantite: 5,
      stockAvant: 10,
      stockApres: 15,
      coutUnitaire: 650n,
    });
    expect(updated).toEqual([{ quantite: 15 }]);
  });

  it('garde le coût donné par l’appelant, comme celui d’une réception', async () => {
    const { tx, created } = fakeTx({ product: true, stock: '0' });

    await new StockLedger().record(tx, { ...base, coutUnitaire: 900n });

    expect(created[0]).toMatchObject({ coutUnitaire: 900n });
  });

  it('une sortie peut rendre le stock négatif (vente hors ligne)', async () => {
    const { tx } = fakeTx({ product: true, stock: '2.000' });

    const result = await new StockLedger().record(tx, {
      ...base,
      type: 'VENTE',
      quantite: -5,
    });

    expect(result.stockApres).toBe(-3);
  });

  it('garde l’identifiant envoyé par l’appareil', async () => {
    const { tx, created } = fakeTx({ product: true, stock: '0' });

    await new StockLedger().record(tx, { ...base, id: 'id-appareil' });

    expect(created[0]).toMatchObject({ id: 'id-appareil' });
  });

  it('un produit d’une autre boutique est introuvable et rien n’est écrit', async () => {
    const { tx, created, updated } = fakeTx({ product: false, stock: '0' });

    await expect(new StockLedger().record(tx, base)).rejects.toThrow(
      NotFoundException,
    );
    expect(created).toEqual([]);
    expect(updated).toEqual([]);
  });

  it('refuse une quantité nulle avant toute écriture', async () => {
    const { tx, created } = fakeTx({ product: true, stock: '0' });

    await expect(
      new StockLedger().record(tx, { ...base, quantite: 0 }),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(created).toEqual([]);
  });
});
