import { Injectable } from '@nestjs/common';
import { Prisma, type PaymentMethod } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { recordAudit } from '../../audit-logs/audit-log';
import { StockLedger } from '../../stock/stock-ledger';
import type {
  ISalesRepository,
  NewSale,
  SaleRow,
  SellableProduct,
} from './sales-repository.interface';

const toNumber = (value: Prisma.Decimal): number => Number(value.toString());

/** Numéro de reçu d'un appareil sans code (vente faite sur le web) : « W-000001 ». */
const NO_DEVICE_CODE = 'W';

@Injectable()
export class PrismaSalesRepository implements ISalesRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: StockLedger,
  ) {}

  async findByNumero(
    numero: string,
    boutiqueId: string,
  ): Promise<SaleRow | null> {
    const sale = await this.prisma.sale.findFirst({
      where: { numero, boutiqueId },
      select: { id: true },
    });
    return sale === null ? null : this.findById(sale.id, boutiqueId);
  }

  async customerCredit(boutiqueId: string, customerId: string) {
    const [sales, payments] = await Promise.all([
      this.prisma.sale.findMany({
        where: {
          boutiqueId,
          customerId,
          statut: 'VALIDEE',
          resteDu: { gt: 0n },
        },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        select: { id: true, resteDu: true },
      }),
      this.prisma.customerPayment.findMany({
        where: { boutiqueId, customerId },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        select: { id: true, montant: true, moyen: true, occurredAt: true },
      }),
    ]);
    return { sales, payments };
  }

  async findById(id: string, boutiqueId: string): Promise<SaleRow | null> {
    const sale = await this.prisma.sale.findFirst({
      where: { id, boutiqueId },
      include: {
        customer: { select: { id: true, nom: true } },
        items: { orderBy: { id: 'asc' } },
        payments: { orderBy: { id: 'asc' } },
      },
    });
    if (sale === null) {
      return null;
    }
    const seller = await this.prisma.user.findFirst({
      where: { id: sale.userId, boutiqueId },
      select: { nom: true },
    });
    const canceller =
      sale.annuleeParId === null
        ? null
        : await this.prisma.user.findFirst({
            where: { id: sale.annuleeParId, boutiqueId },
            select: { nom: true },
          });
    return {
      id: sale.id,
      numero: sale.numero,
      statut: sale.statut,
      occurredAt: sale.occurredAt,
      userId: sale.userId,
      vendeur: seller?.nom ?? '—',
      client: sale.customer,
      sousTotal: sale.sousTotal,
      remise: sale.remise,
      total: sale.total,
      montantRegle: sale.montantRegle,
      monnaieRendue: sale.monnaieRendue,
      resteDu: sale.resteDu,
      annulation:
        sale.annuleeLe === null
          ? null
          : {
              le: sale.annuleeLe,
              motif: sale.motifAnnulation ?? '',
              par: canceller?.nom ?? '—',
            },
      lignes: sale.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        nom: item.nomProduit,
        libelle: item.libelleConditionnement,
        quantiteSaisie: toNumber(item.quantiteSaisie),
        quantite: toNumber(item.quantite),
        prixUnitaire: item.prixUnitaireSaisi,
        prixIndicatif: item.prixIndicatif,
        tarif: item.tarif,
        totalLigne: item.totalLigne,
      })),
      paiements: sale.payments.map((payment) => ({
        moyen: payment.moyen,
        montant: payment.montant,
        reference: payment.reference,
      })),
    };
  }

  async findProducts(
    boutiqueId: string,
    productIds: string[],
  ): Promise<SellableProduct[]> {
    const products = await this.prisma.product.findMany({
      where: { boutiqueId, id: { in: productIds } },
      select: {
        id: true,
        nom: true,
        actif: true,
        prixVente: true,
        prixMin: true,
        prixMinGros: true,
        unit: { select: { nom: true, decimale: true } },
        packagings: {
          select: {
            id: true,
            nom: true,
            quantiteBase: true,
            prixVente: true,
            prixMin: true,
            prixMinGros: true,
            actif: true,
          },
        },
      },
    });
    return products.map((product) => ({
      ...product,
      packagings: product.packagings.map((packaging) => ({
        ...packaging,
        quantiteBase: toNumber(packaging.quantiteBase),
      })),
    }));
  }

  findCustomer(id: string, boutiqueId: string) {
    return this.prisma.customer.findFirst({
      where: { id, boutiqueId },
      select: { id: true, actif: true },
    });
  }

  async discountCeiling(boutiqueId: string): Promise<number> {
    const boutique = await this.prisma.boutique.findUnique({
      where: { id: boutiqueId },
      select: { plafondRemisePct: true },
    });
    return boutique?.plafondRemisePct ?? 0;
  }

  async acceptedPayments(boutiqueId: string): Promise<PaymentMethod[]> {
    const boutique = await this.prisma.boutique.findUnique({
      where: { id: boutiqueId },
      select: { moyensPaiement: true },
    });
    return boutique?.moyensPaiement ?? [];
  }

  async create(boutiqueId: string, input: NewSale): Promise<{ id: string }> {
    try {
      return await this.insert(boutiqueId, input);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        (await this.findById(input.id, boutiqueId)) !== null
      ) {
        return { id: input.id };
      }
      throw error;
    }
  }

  private insert(boutiqueId: string, input: NewSale): Promise<{ id: string }> {
    return this.prisma.$transaction(
      async (tx) => {
        const numero = await this.resolveNumero(tx, boutiqueId, input);
        await tx.sale.create({
          data: {
            id: input.id,
            boutiqueId,
            numero,
            deviceId: input.deviceId,
            userId: input.userId,
            customerId: input.customerId,
            sousTotal: input.sousTotal,
            remise: input.remise,
            total: input.total,
            montantRegle: input.montantRegle,
            monnaieRendue: input.monnaieRendue,
            resteDu: input.resteDu,
            occurredAt: input.occurredAt,
          },
        });
        await this.writeLines(tx, boutiqueId, input);
        if (input.anomalies.length > 0) {
          await tx.anomaly.createMany({
            data: input.anomalies.map((anomaly) => ({
              ...anomaly,
              boutiqueId,
              entityType: 'sale',
              entityId: input.id,
            })),
          });
        }
        await recordAudit(tx, {
          boutiqueId,
          userId: input.userId,
          deviceId: input.deviceId,
          action: 'sale.create',
          entityType: 'sale',
          entityId: input.id,
          apres: {
            numero,
            total: Number(input.total),
            remise: Number(input.remise),
            montantRegle: Number(input.montantRegle),
            resteDu: Number(input.resteDu),
            lignes: input.lignes.length,
          },
        });
        if (input.paiements.length > 0) {
          await tx.salePayment.createMany({
            data: input.paiements.map((payment) => ({
              id: randomUUID(),
              saleId: input.id,
              moyen: payment.moyen,
              montant: payment.montant,
              reference: payment.reference,
            })),
          });
        }
        return { id: input.id };
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }

  /**
   * Une ligne = un mouvement VENTE et sa ligne de vente, dans un ordre fixe : deux ventes ne
   * s'attendent jamais l'une l'autre. Si le stock devient négatif, la vente reste valable mais
   * l'admin est invité à la vérifier (SYN-07).
   */
  private async writeLines(
    tx: Prisma.TransactionClient,
    boutiqueId: string,
    input: NewSale,
  ): Promise<void> {
    const ordered = [...input.lignes].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );
    const negatives: string[] = [];
    // Produit ajouté sans prix d'achat : sa ligne ne compte pas dans le bénéfice (ADR 0011).
    const unknownCost = new Set(
      (
        await tx.product.findMany({
          where: {
            boutiqueId,
            id: { in: ordered.map((line) => line.productId) },
            coutConnu: false,
          },
          select: { id: true },
        })
      ).map((product) => product.id),
    );
    for (const line of ordered) {
      const movement = await this.ledger.record(tx, {
        boutiqueId,
        productId: line.productId,
        type: 'VENTE',
        quantite: -line.quantite,
        refType: 'sale',
        refId: input.id,
        userId: input.userId,
        occurredAt: input.occurredAt,
        ...(input.deviceId !== null ? { deviceId: input.deviceId } : {}),
      });
      if (movement.stockApres < 0) {
        negatives.push(`${line.nomProduit} (${String(movement.stockApres)})`);
      }
      await tx.saleItem.create({
        data: {
          id: randomUUID(),
          saleId: input.id,
          productId: line.productId,
          packagingId: line.packagingId,
          nomProduit: line.nomProduit,
          libelleConditionnement: line.libelle,
          quantiteSaisie: line.quantiteSaisie,
          quantite: line.quantite,
          prixUnitaireSaisi: line.prixUnitaireSaisi,
          prixIndicatif: line.prixIndicatif,
          tarif: line.tarif,
          // Le coût de revient du moment est celui du mouvement : une seule vérité (RG-05).
          coutUnitaire: movement.coutUnitaire,
          coutConnu: !unknownCost.has(line.productId),
          totalLigne: line.totalLigne,
        },
      });
    }
    if (negatives.length > 0) {
      await tx.anomaly.create({
        data: {
          boutiqueId,
          type: 'STOCK_NEGATIF',
          entityType: 'sale',
          entityId: input.id,
          message: `Stock négatif après la vente : ${negatives.join(', ')}.`,
        },
      });
    }
  }

  /**
   * Le numéro de reçu (RG-18). Un appareil hors ligne a déjà donné le sien (« A1-000042 », compteur
   * de l'appareil) : on le garde si son préfixe est bien celui de l'appareil de la session et s'il est
   * libre. Une vente déjà encaissée n'est jamais refusée : sinon (préfixe étranger, numéro pris par
   * une autre vente) le serveur donne le suivant libre, et l'appareil met son reçu à jour.
   */
  private async resolveNumero(
    tx: Prisma.TransactionClient,
    boutiqueId: string,
    input: NewSale,
  ): Promise<string> {
    const device =
      input.deviceId === null
        ? null
        : await tx.device.findFirst({
            where: { id: input.deviceId, boutiqueId },
            select: { code: true },
          });
    const code = device?.code ?? NO_DEVICE_CODE;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sale:${boutiqueId}:${code}`}))`;
    if (
      device !== null &&
      input.numero !== null &&
      input.numero.startsWith(`${code}-`) &&
      (await tx.sale.findFirst({
        where: { boutiqueId, numero: input.numero },
        select: { id: true },
      })) === null
    ) {
      return input.numero;
    }
    const rows = await tx.$queryRaw<{ next: number }[]>`
      SELECT COALESCE(MAX(substring("numero" from '-(\\d+)$')::int), 0) + 1 AS "next"
      FROM "sales"
      WHERE "boutique_id" = ${boutiqueId}::uuid AND "numero" LIKE ${`${code}-%`}`;
    return `${code}-${String(rows[0]?.next ?? 1).padStart(6, '0')}`;
  }
}
