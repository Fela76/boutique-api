import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PaymentMethod } from '@prisma/client';
import { hasPermission } from '../../common/access/permission-catalog';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import type { AuthenticatedUser } from '../../types/auth';
import { CreateSaleDto, SaleLineInputDto } from './dto/sale.dto';
import type {
  ISalesRepository,
  NewSale,
  SaleRow,
  SellableProduct,
} from './repositories/sales-repository.interface';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

const NOW = new Date('2026-12-02T10:00:00Z');
const vendeur = {
  boutiqueId: 'b1',
  userId: 'u2',
  deviceId: null,
  role: 'VENDEUR',
} as unknown as AuthenticatedUser;
const admin = {
  boutiqueId: 'b1',
  userId: 'u1',
  deviceId: null,
  role: 'ADMIN',
} as unknown as AuthenticatedUser;

const savon: SellableProduct = {
  id: 'p1',
  nom: 'Savon Lux',
  actif: true,
  prixVente: 2_500n,
  prixMin: null,
  prixMinGros: null,
  unit: { nom: 'pièce', decimale: false },
  packagings: [
    {
      id: 'k1',
      nom: 'Carton',
      quantiteBase: 24,
      prixVente: 58_000n,
      prixMin: null,
      prixMinGros: null,
      actif: true,
    },
    {
      id: 'k2',
      nom: 'Pack',
      quantiteBase: 6,
      prixVente: null,
      prixMin: null,
      prixMinGros: null,
      actif: true,
    },
    {
      id: 'k0',
      nom: 'Vieux',
      quantiteBase: 12,
      prixVente: null,
      prixMin: null,
      prixMinGros: null,
      actif: false,
    },
  ],
};
const riz: SellableProduct = {
  id: 'p2',
  nom: 'Riz en vrac',
  actif: true,
  prixVente: 12_000n,
  prixMin: null,
  prixMinGros: null,
  unit: { nom: 'kg', decimale: true },
  packagings: [],
};
const ancien: SellableProduct = { ...savon, id: 'p3', actif: false };

function sale(partial: Partial<SaleRow> = {}): SaleRow {
  return {
    id: 'v1',
    numero: 'W-000001',
    statut: 'VALIDEE',
    occurredAt: NOW,
    userId: 'u2',
    vendeur: 'Aminata',
    client: null,
    sousTotal: 7_500n,
    remise: 0n,
    total: 7_500n,
    montantRegle: 7_500n,
    monnaieRendue: 0n,
    resteDu: 0n,
    annulation: null,
    lignes: [],
    paiements: [],
    ...partial,
  };
}

class FakeRepository implements ISalesRepository {
  created: NewSale | undefined;
  products: SellableProduct[] = [savon, riz, ancien];
  stored: SaleRow | null;
  constructor(
    stored: SaleRow | null = null,
    private readonly customer: { id: string; actif: boolean } | null = {
      id: 'c1',
      actif: true,
    },
    private readonly ceiling = 0,
  ) {
    this.stored = stored;
  }

  credit: Awaited<ReturnType<ISalesRepository['customerCredit']>> = {
    sales: [],
    payments: [],
  };

  customerCredit() {
    return Promise.resolve(this.credit);
  }

  findById(id: string) {
    return Promise.resolve(
      this.created !== undefined && id === this.created.id
        ? sale({ id })
        : this.stored,
    );
  }

  findByNumero() {
    return Promise.resolve(this.stored);
  }

  findProducts(_b: string, ids: string[]) {
    return Promise.resolve(this.products.filter((p) => ids.includes(p.id)));
  }

  findCustomer() {
    return Promise.resolve(this.customer);
  }

  discountCeiling() {
    return Promise.resolve(this.ceiling);
  }

  accepted: PaymentMethod[] = ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'];
  acceptedPayments() {
    return Promise.resolve(this.accepted);
  }

  create(_b: string, input: NewSale) {
    this.created = input;
    return Promise.resolve({ id: input.id });
  }
}

const line = (partial: Partial<SaleLineInputDto> = {}) =>
  Object.assign(new SaleLineInputDto(), {
    productId: 'p1',
    quantiteSaisie: 3,
    ...partial,
  });
const dto = (partial: Partial<CreateSaleDto> = {}) =>
  Object.assign(new CreateSaleDto(), {
    lignes: [line()],
    paiements: [{ moyen: 'ESPECES', montant: 7_500 }],
    ...partial,
  });

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppException) {
      return {
        code: error.code,
        status: error.getStatus(),
        details: error.details,
      };
    }
    throw error;
  }
  return null;
}

const huile: SellableProduct = {
  id: 'p4',
  nom: 'Huile 1 L',
  actif: true,
  prixVente: 20_000n,
  prixMin: 18_000n,
  prixMinGros: 15_500n,
  unit: { nom: 'bouteille', decimale: false },
  packagings: [
    {
      id: 'k4',
      nom: 'Carton',
      quantiteBase: 12,
      prixVente: 230_000n,
      prixMin: 210_000n,
      prixMinGros: 180_000n,
      actif: true,
    },
  ],
};

describe('SalesService.create — tarifs détail et gros', () => {
  const buy = (
    repository: FakeRepository,
    user: AuthenticatedUser,
    l: Partial<SaleLineInputDto>,
    total: number,
  ) =>
    new SalesService(repository).create(
      user,
      dto({
        lignes: [line({ productId: 'p4', quantiteSaisie: 1, ...l })],
        paiements: [{ moyen: 'ESPECES', montant: total }],
      }),
      NOW,
    );

  it('sans tarif : DETAIL, prix et minimum détail, comme avant', async () => {
    const repository = new FakeRepository();
    repository.products = [huile];
    await buy(repository, vendeur, {}, 20_000);
    expect(repository.created?.lignes[0]).toMatchObject({
      tarif: 'DETAIL',
      prixIndicatif: 20_000n,
      prixUnitaireSaisi: 20_000n,
    });
  });

  it('au tarif gros : la ligne garde son tarif, le prix proposé reste celui de la fiche', async () => {
    const repository = new FakeRepository();
    repository.products = [huile];
    await buy(
      repository,
      vendeur,
      { tarif: 'GROS', prixUnitaire: 17_000 },
      17_000,
    );
    expect(repository.created?.lignes[0]).toMatchObject({
      tarif: 'GROS',
      prixIndicatif: 20_000n,
      prixUnitaireSaisi: 17_000n,
    });
  });

  it('un carton au tarif gros garde son tarif', async () => {
    const repository = new FakeRepository();
    repository.products = [huile];
    await buy(
      repository,
      vendeur,
      { tarif: 'GROS', packagingId: 'k4', prixUnitaire: 195_000 },
      195_000,
    );
    expect(repository.created?.lignes[0]).toMatchObject({
      tarif: 'GROS',
      prixIndicatif: 230_000n,
      prixUnitaireSaisi: 195_000n,
      quantite: 12,
    });
  });

  it('le vendeur est refusé sous le minimum DU TARIF : 16 000 passe en gros, pas en détail', async () => {
    const gros = new FakeRepository();
    gros.products = [huile];
    await buy(gros, vendeur, { tarif: 'GROS', prixUnitaire: 16_000 }, 16_000);
    expect(gros.created?.lignes[0]?.prixUnitaireSaisi).toBe(16_000n);

    const detail = new FakeRepository();
    detail.products = [huile];
    expect(
      await failure(
        buy(detail, vendeur, { tarif: 'DETAIL', prixUnitaire: 16_000 }, 16_000),
      ),
    ).toMatchObject({
      code: 'PRICE_BELOW_MIN',
      details: { prixMin: 18_000, tarif: 'DETAIL' },
    });
  });

  it('sous le minimum gros : refusé au vendeur, accepté pour l’admin', async () => {
    const refused = new FakeRepository();
    refused.products = [huile];
    expect(
      await failure(
        buy(refused, vendeur, { tarif: 'GROS', prixUnitaire: 15_000 }, 15_000),
      ),
    ).toMatchObject({
      code: 'PRICE_BELOW_MIN',
      details: { prixMin: 15_500, tarif: 'GROS' },
    });

    const allowed = new FakeRepository();
    allowed.products = [huile];
    await buy(allowed, admin, { tarif: 'GROS', prixUnitaire: 15_000 }, 15_000);
    expect(allowed.created?.lignes[0]?.prixUnitaireSaisi).toBe(15_000n);
  });

  it('un gros vide prend le prix détail', async () => {
    const repository = new FakeRepository();
    repository.products = [{ ...huile, prixMinGros: null }];
    await buy(repository, vendeur, { tarif: 'GROS' }, 20_000);
    expect(repository.created?.lignes[0]).toMatchObject({
      tarif: 'GROS',
      prixIndicatif: 20_000n,
    });
  });

  it('une ligne en gros et une ligne en détail dans la même vente', async () => {
    const repository = new FakeRepository();
    repository.products = [huile, savon];
    await new SalesService(repository).create(
      vendeur,
      dto({
        lignes: [
          line({
            productId: 'p4',
            quantiteSaisie: 2,
            tarif: 'GROS',
            prixUnitaire: 17_000,
          }),
          line({ productId: 'p1', quantiteSaisie: 3, tarif: 'DETAIL' }),
        ],
        paiements: [{ moyen: 'ESPECES', montant: 41_500 }],
      }),
      NOW,
    );
    expect(repository.created?.lignes.map((l) => l.tarif)).toEqual([
      'GROS',
      'DETAIL',
    ]);
    expect(repository.created?.total).toBe(41_500n);
  });

  it('une vente hors ligne gardée sous le minimum gros est « à vérifier » et le dit', async () => {
    const repository = new FakeRepository();
    repository.products = [huile];
    await new SalesService(repository).create(
      vendeur,
      dto({
        lignes: [
          line({
            productId: 'p4',
            quantiteSaisie: 1,
            tarif: 'GROS',
            prixUnitaire: 15_000,
          }),
        ],
        paiements: [{ moyen: 'ESPECES', montant: 15_000 }],
      }),
      NOW,
      { offline: true },
    );
    expect(repository.created?.lignes[0]?.prixUnitaireSaisi).toBe(15_000n);
    expect(
      repository.created?.anomalies.some(
        (a) => a.type === 'PRIX_DIFFERENT' && a.message.includes('de gros'),
      ),
    ).toBe(true);
  });
});

describe('SalesService.create', () => {
  it('fige le prix du produit, calcule le total et la ligne en unité de base', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(vendeur, dto({ id: 'v9' }), NOW);

    expect(repository.created).toMatchObject({
      id: 'v9',
      numero: null,
      customerId: null,
      sousTotal: 7_500n,
      remise: 0n,
      total: 7_500n,
      montantRegle: 7_500n,
      monnaieRendue: 0n,
      resteDu: 0n,
      userId: 'u2',
      occurredAt: NOW,
    });
    expect(repository.created?.lignes).toEqual([
      {
        productId: 'p1',
        packagingId: null,
        nomProduit: 'Savon Lux',
        libelle: 'pièce',
        quantiteSaisie: 3,
        quantite: 3,
        prixIndicatif: 2_500n,
        prixUnitaireSaisi: 2_500n,
        tarif: 'DETAIL',
        totalLigne: 7_500n,
      },
    ]);
  });

  it('un carton avec son prix de gros : 2 cartons de 24, 48 pièces sortent du stock', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(
      vendeur,
      dto({
        lignes: [line({ packagingId: 'k1', quantiteSaisie: 2 })],
        paiements: [{ moyen: 'ESPECES', montant: 116_000 }],
      }),
      NOW,
    );

    expect(repository.created?.lignes[0]).toMatchObject({
      libelle: 'Carton de 24',
      quantiteSaisie: 2,
      quantite: 48,
      prixIndicatif: 58_000n,
      prixUnitaireSaisi: 58_000n,
      totalLigne: 116_000n,
    });
  });

  it('un conditionnement sans prix : contenu × prix de l’unité', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(
      vendeur,
      dto({
        lignes: [line({ packagingId: 'k2', quantiteSaisie: 1 })],
        paiements: [{ moyen: 'ESPECES', montant: 15_000 }],
      }),
      NOW,
    );

    expect(repository.created?.lignes[0]).toMatchObject({
      prixIndicatif: 15_000n,
      prixUnitaireSaisi: 15_000n,
      quantite: 6,
    });
  });

  it('un produit au poids se vend à la décimale : 1,5 kg à 12 000 = 18 000', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(
      vendeur,
      dto({
        lignes: [line({ productId: 'p2', quantiteSaisie: 1.5 })],
        paiements: [{ moyen: 'ESPECES', montant: 18_000 }],
      }),
      NOW,
    );

    expect(repository.created?.lignes[0]).toMatchObject({
      quantite: 1.5,
      totalLigne: 18_000n,
    });
  });

  it('une pièce ou un carton refuse la décimale : DECIMAL_NOT_ALLOWED', async () => {
    const service = new SalesService(new FakeRepository());

    expect(
      await failure(
        service.create(
          vendeur,
          dto({ lignes: [line({ quantiteSaisie: 1.5 })] }),
          NOW,
        ),
      ),
    ).toEqual({
      code: ErrorCode.DECIMAL_NOT_ALLOWED,
      status: 422,
      details: { unit: 'pièce' },
    });
    expect(
      await failure(
        service.create(
          vendeur,
          dto({ lignes: [line({ packagingId: 'k1', quantiteSaisie: 1.5 })] }),
          NOW,
        ),
      ),
    ).toMatchObject({ code: ErrorCode.DECIMAL_NOT_ALLOWED });
  });

  it('produit désactivé ou inconnu, conditionnement inactif ou étranger : refusé', async () => {
    const service = new SalesService(new FakeRepository());

    for (const bad of [
      line({ productId: 'p3' }),
      line({ productId: 'zz' }),
      line({ packagingId: 'k0' }),
      line({ packagingId: 'inconnu' }),
      line({ productId: 'p2', packagingId: 'k1' }),
    ]) {
      await expect(
        service.create(vendeur, dto({ lignes: [bad] }), NOW),
      ).rejects.toThrow(BadRequestException);
    }
  });

  it('la monnaie : les billets donnés moins la part en espèces (RG-07)', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(
      vendeur,
      dto({ especesDonnees: 10_000 }),
      NOW,
    );

    expect(repository.created).toMatchObject({
      montantRegle: 7_500n,
      monnaieRendue: 2_500n,
    });
  });

  it('les paiements ne dépassent jamais le total', async () => {
    const service = new SalesService(new FakeRepository());

    await expect(
      service.create(
        vendeur,
        dto({ paiements: [{ moyen: 'ESPECES', montant: 7_501 }] }),
        NOW,
      ),
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('à crédit : un client est obligatoire, le reste dû s’y ajoute (RG-08)', async () => {
    const repository = new FakeRepository();
    const partial = dto({ paiements: [{ moyen: 'ESPECES', montant: 2_500 }] });

    await expect(
      new SalesService(repository).create(vendeur, partial, NOW),
    ).rejects.toThrow(UnprocessableEntityException);
    await new SalesService(repository).create(
      vendeur,
      dto({
        customerId: 'c1',
        paiements: [{ moyen: 'ESPECES', montant: 2_500 }],
      }),
      NOW,
    );

    expect(repository.created).toMatchObject({
      customerId: 'c1',
      montantRegle: 2_500n,
      resteDu: 5_000n,
    });
  });

  it('tout à crédit, sans paiement, avec un client', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(
      vendeur,
      dto({ customerId: 'c1', paiements: [] }),
      NOW,
    );

    expect(repository.created).toMatchObject({
      montantRegle: 0n,
      resteDu: 7_500n,
    });
    expect(repository.created?.paiements).toEqual([]);
  });

  it('un client inconnu ou désactivé est refusé', async () => {
    for (const customer of [null, { id: 'c1', actif: false }]) {
      await expect(
        new SalesService(new FakeRepository(null, customer)).create(
          vendeur,
          dto({ customerId: 'c1' }),
          NOW,
        ),
      ).rejects.toThrow(BadRequestException);
    }
  });

  describe('les moyens de paiement des réglages', () => {
    const orange = [{ moyen: 'ORANGE_MONEY' as const, montant: 7_500 }];

    it('un moyen désactivé est refusé, la vente n’est pas écrite', async () => {
      const repository = new FakeRepository();
      repository.accepted = ['ESPECES'];
      expect(
        await failure(
          new SalesService(repository).create(
            vendeur,
            dto({ paiements: orange }),
            NOW,
          ),
        ),
      ).toEqual({
        code: 'PAYMENT_METHOD_DISABLED',
        status: 422,
        details: { moyen: 'ORANGE_MONEY' },
      });
      expect(repository.created).toBeUndefined();
    });

    it('un moyen actif passe', async () => {
      const repository = new FakeRepository();
      repository.accepted = ['ORANGE_MONEY'];
      await new SalesService(repository).create(
        vendeur,
        dto({ paiements: orange }),
        NOW,
      );
      expect(repository.created?.paiements[0]?.moyen).toBe('ORANGE_MONEY');
    });

    it('à la synchronisation, la vente est gardée et marquée « à vérifier »', async () => {
      const repository = new FakeRepository();
      repository.accepted = ['ESPECES'];
      await new SalesService(repository).create(
        vendeur,
        dto({ paiements: orange }),
        NOW,
        { offline: true },
      );
      expect(repository.created?.anomalies).toEqual([
        expect.objectContaining({
          type: 'MODIFICATION_CONCURRENTE',
          message:
            'Orange Money a été désactivé dans les réglages avant que cette vente soit envoyée.',
        }),
      ]);
    });
  });

  describe('la remise (RG-04)', () => {
    it('le vendeur est limité par le plafond : 10 % de 7 500 = 750', async () => {
      const ok = new FakeRepository(null, undefined, 10);
      await new SalesService(ok).create(
        vendeur,
        dto({ remise: 750, paiements: [{ moyen: 'ESPECES', montant: 6_750 }] }),
        NOW,
      );
      expect(ok.created).toMatchObject({ remise: 750n, total: 6_750n });

      expect(
        await failure(
          new SalesService(new FakeRepository(null, undefined, 10)).create(
            vendeur,
            dto({
              remise: 751,
              paiements: [{ moyen: 'ESPECES', montant: 6_749 }],
            }),
            NOW,
          ),
        ),
      ).toEqual({
        code: ErrorCode.DISCOUNT_ABOVE_LIMIT,
        status: 403,
        details: { plafondPct: 10 },
      });
    });

    it('plafond à 0 % par défaut : toute remise du vendeur est refusée', async () => {
      expect(
        await failure(
          new SalesService(new FakeRepository()).create(
            vendeur,
            dto({
              remise: 1,
              paiements: [{ moyen: 'ESPECES', montant: 7_499 }],
            }),
            NOW,
          ),
        ),
      ).toMatchObject({ code: ErrorCode.DISCOUNT_ABOVE_LIMIT });
    });

    it('l’admin peut dépasser le plafond, mais pas le sous-total', async () => {
      const repository = new FakeRepository();
      await new SalesService(repository).create(
        admin,
        dto({
          remise: 3_000,
          paiements: [{ moyen: 'ESPECES', montant: 4_500 }],
        }),
        NOW,
      );
      expect(repository.created).toMatchObject({
        remise: 3_000n,
        total: 4_500n,
      });

      await expect(
        new SalesService(new FakeRepository()).create(
          admin,
          dto({ remise: 7_501, paiements: [] }),
          NOW,
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });
  });

  it('rejouer la même vente la renvoie sans la recréer (idempotence)', async () => {
    const repository = new FakeRepository(sale({ id: 'v9' }));

    const result = await new SalesService(repository).create(
      vendeur,
      dto({ id: 'v9' }),
      NOW,
    );

    expect(result.id).toBe('v9');
    expect(repository.created).toBeUndefined();
  });

  it('garde le numéro d’un appareil hors ligne et l’heure réelle de la vente', async () => {
    const repository = new FakeRepository();

    await new SalesService(repository).create(
      vendeur,
      dto({ numero: 'A1-000042', occurredAt: '2026-12-01T18:30:00Z' }),
      NOW,
    );

    expect(repository.created).toMatchObject({
      numero: 'A1-000042',
      occurredAt: new Date('2026-12-01T18:30:00Z'),
    });
  });
});

describe('SalesService.get', () => {
  it('un vendeur ne voit que ses ventes ; l’admin voit tout', async () => {
    const repository = new FakeRepository(sale({ userId: 'u3' }));
    const service = new SalesService(repository);

    await expect(service.get(vendeur, 'v1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.get(admin, 'v1')).resolves.toMatchObject({
      numero: 'W-000001',
    });
  });

  it('une vente inconnue : 404', async () => {
    await expect(
      new SalesService(new FakeRepository()).get(vendeur, 'zz'),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('SalesService.getByNumero (QR code du reçu)', () => {
  it('retrouve la vente par son numéro, avec les mêmes droits', async () => {
    const service = new SalesService(
      new FakeRepository(sale({ userId: 'u3' })),
    );

    await expect(service.getByNumero(vendeur, 'W-000001')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getByNumero(admin, 'W-000001')).resolves.toMatchObject(
      { numero: 'W-000001' },
    );
  });

  it('un numéro inconnu : 404', async () => {
    await expect(
      new SalesService(new FakeRepository()).getByNumero(vendeur, 'W-999999'),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('SalesService.get — remboursements', () => {
  const creditSale = sale({
    id: 'v2',
    client: { id: 'c1', nom: 'Mariam' },
    total: 10_000n,
    montantRegle: 2_000n,
    resteDu: 8_000n,
    userId: 'u2',
  });

  it('montre ce qui a été remboursé sur la vente et ce qui reste à payer', async () => {
    const repository = new FakeRepository(creditSale);
    repository.credit = {
      sales: [{ id: 'v2', resteDu: 8_000n }],
      payments: [
        {
          id: 'p1',
          montant: 3_000n,
          moyen: 'ORANGE_MONEY',
          occurredAt: new Date('2026-12-05T10:00:00Z'),
        },
      ],
    };

    const dto = await new SalesService(repository).get(admin, 'v2');

    expect(dto.resteDu).toBe(8_000);
    expect(dto.rembourse).toBe(3_000);
    expect(dto.resteActuel).toBe(5_000);
    expect(dto.remboursements).toEqual([
      {
        le: '2026-12-05T10:00:00.000Z',
        montant: 3_000,
        moyen: 'ORANGE_MONEY',
      },
    ]);
  });

  it('sans remboursement : rien de remboursé, tout reste à payer', async () => {
    const repository = new FakeRepository(creditSale);
    repository.credit = {
      sales: [{ id: 'v2', resteDu: 8_000n }],
      payments: [],
    };

    const dto = await new SalesService(repository).get(admin, 'v2');

    expect(dto.rembourse).toBe(0);
    expect(dto.resteActuel).toBe(8_000);
    expect(dto.remboursements).toEqual([]);
  });

  it('une vente annulée ne laisse rien à payer', async () => {
    const repository = new FakeRepository({
      ...creditSale,
      statut: 'ANNULEE',
      annulation: { le: NOW, motif: 'Erreur', par: 'Fatou' },
    });

    const dto = await new SalesService(repository).get(admin, 'v2');

    expect(dto.resteActuel).toBe(0);
  });
});

describe('SalesController — permissions', () => {
  it('vendre exige sales.create ; lire exige sales.read-own ; les deux rôles ont les deux', () => {
    const reflector = new Reflector();
    expect(
      reflector.get<string | undefined>(
        PERMISSION_KEY,
        SalesController.prototype.create,
      ),
    ).toBe('sales.create');
    expect(
      reflector.get<string | undefined>(
        PERMISSION_KEY,
        SalesController.prototype.get,
      ),
    ).toBe('sales.read-own');
    for (const role of ['ADMIN', 'VENDEUR'] as const) {
      expect(hasPermission(role, 'sales.create')).toBe(true);
      expect(hasPermission(role, 'sales.read-own')).toBe(true);
    }
    expect(hasPermission('VENDEUR', 'sales.read-all')).toBe(false);
  });
});
