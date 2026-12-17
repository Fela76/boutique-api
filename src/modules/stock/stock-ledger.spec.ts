import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  StockLedger,
  assertCounted,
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
    const audits: Record<string, unknown>[] = [];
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
      inventoryItem: { findFirst: jest.fn().mockResolvedValue(null) },
      auditLog: {
        create: jest.fn((args: { data: Record<string, unknown> }) => {
          audits.push(args.data);
          return Promise.resolve(args.data);
        }),
      },
    };
    return { tx: tx as unknown as StockTx, created, updated, audits };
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

  it('une correction laisse sa trace dans le journal d’audit, dans la même transaction (D-04)', async () => {
    const { tx, audits } = fakeTx({ product: true, stock: '10.000' });

    await new StockLedger().record(tx, base);

    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      boutiqueId: 'b1',
      userId: 'u1',
      action: 'stock.correction',
      entityType: 'stock_movement',
      avant: { productId: 'p1', stock: 10 },
      apres: { stock: 15, quantite: 5 },
    });
  });

  it('une vente ou une réception n’ajoute pas de trace « stock » : elles ont la leur', async () => {
    const { tx, audits } = fakeTx({ product: true, stock: '10.000' });

    await new StockLedger().record(tx, {
      ...base,
      type: 'VENTE',
      quantite: -2,
    });
    await new StockLedger().record(tx, {
      ...base,
      type: 'RECEPTION',
      quantite: 20,
    });

    expect(audits).toEqual([]);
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

describe('quantité comptée', () => {
  it('accepte zéro et les décimales jusqu’à trois', () => {
    expect(() => assertCounted(0)).not.toThrow();
    expect(() => assertCounted(30)).not.toThrow();
    expect(() => assertCounted(2.125)).not.toThrow();
  });

  it('refuse une quantité négative ou trop précise', () => {
    for (const quantite of [-1, -0.001, 1.2345, Number.NaN]) {
      expect(() => assertCounted(quantite)).toThrow(
        UnprocessableEntityException,
      );
    }
  });
});

describe('StockLedger.recordCount', () => {
  const base = {
    boutiqueId: 'b1',
    productId: 'p1',
    userId: 'u1',
    occurredAt: new Date('2026-12-02T10:00:00Z'),
    motif: 'COMPTAGE' as const,
  };

  function fakeTx(stock: string) {
    const created: Record<string, unknown>[] = [];
    const updated: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const tx = {
      product: {
        findFirst: jest.fn().mockResolvedValue({ coutRevient: 1000n }),
      },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ quantite: stock }]),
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
      inventoryItem: { findFirst: jest.fn().mockResolvedValue(null) },
      auditLog: {
        create: jest.fn((args: { data: Record<string, unknown> }) => {
          audits.push(args.data);
          return Promise.resolve(args.data);
        }),
      },
    };
    return { tx: tx as unknown as StockTx, created, updated, audits };
  }

  it('calcule l’écart avec le stock du moment : 34 en stock, 30 comptés, −4', async () => {
    const { tx, created, updated } = fakeTx('34.000');

    const result = await new StockLedger().recordCount(tx, {
      ...base,
      quantiteComptee: 30,
    });

    expect(result.stockAvant).toBe(34);
    expect(result.movement).toMatchObject({
      type: 'CORRECTION',
      quantite: -4,
      stockAvant: 34,
      stockApres: 30,
    });
    expect(created[0]).toMatchObject({
      type: 'CORRECTION',
      quantite: -4,
      motif: 'COMPTAGE',
    });
    expect(updated).toEqual([{ quantite: 30 }]);
  });

  it('un stock négatif compté à zéro donne un écart positif', async () => {
    const { tx } = fakeTx('-2.000');

    const result = await new StockLedger().recordCount(tx, {
      ...base,
      quantiteComptee: 0,
    });

    expect(result.movement?.quantite).toBe(2);
    expect(result.movement?.stockApres).toBe(0);
  });

  it('comptage égal au stock : aucun mouvement, rien d’écrit', async () => {
    const { tx, created, updated } = fakeTx('34.000');

    const result = await new StockLedger().recordCount(tx, {
      ...base,
      quantiteComptee: 34,
    });

    expect(result.movement).toBeNull();
    expect(result.coutUnitaire).toBe(1000n);
    expect(created).toEqual([]);
    expect(updated).toEqual([]);
  });

  it('refuse une quantité négative avant toute écriture', async () => {
    const { tx, created } = fakeTx('34.000');

    await expect(
      new StockLedger().recordCount(tx, { ...base, quantiteComptee: -1 }),
    ).rejects.toThrow(UnprocessableEntityException);
    expect(created).toEqual([]);
  });
});
