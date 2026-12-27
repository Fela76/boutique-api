import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type {
  Changed,
  CustomerChange,
  DeletedChange,
  ISyncPullRepository,
  NamedChange,
  PackagingChange,
  ProductChange,
  StockChange,
  UnitChange,
  PullBoutiqueRow,
  PullDeviceRow,
} from './sync-pull-repository.interface';

/** Les montants et quantités sortent en texte : un `bigint` ne passe pas par JSON. */
const big = (value: string): bigint => BigInt(value);
const num = (value: string): number => Number(value);

@Injectable()
export class PrismaSyncPullRepository implements ISyncPullRepository {
  constructor(private readonly prisma: PrismaService) {}

  async products(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<ProductChange>[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        nom: string;
        category_id: string | null;
        unit_id: string;
        supplier_id: string | null;
        prix_vente: string | null;
        prix_min: string | null;
        prix_min_gros: string | null;
        prix_achat: string;
        cout_revient: string;
        seuil_alerte: string;
        code_barres: string | null;
        image_url: string | null;
        actif: boolean;
        created_at: Date;
        seq: string;
      }[]
    >(Prisma.sql`
      SELECT "id", "nom", "category_id", "unit_id", "supplier_id", "prix_vente"::text, "prix_min"::text, "prix_min_gros"::text,
             "prix_achat"::text, "cout_revient"::text, "seuil_alerte"::text,
             "code_barres", "image_url", "actif", "created_at", "change_seq"::text AS "seq"
      FROM "products"
      WHERE "boutique_id" = ${b}::uuid AND "change_seq" > ${since}
      ORDER BY "change_seq" ASC LIMIT ${limit}`);
    return rows.map((r) => ({
      seq: big(r.seq),
      row: {
        id: r.id,
        nom: r.nom,
        categoryId: r.category_id,
        unitId: r.unit_id,
        supplierId: r.supplier_id,
        prixVente: r.prix_vente === null ? null : big(r.prix_vente),
        prixMin: r.prix_min === null ? null : big(r.prix_min),
        prixMinGros: r.prix_min_gros === null ? null : big(r.prix_min_gros),
        prixAchat: big(r.prix_achat),
        coutRevient: big(r.cout_revient),
        seuilAlerte: num(r.seuil_alerte),
        codeBarres: r.code_barres,
        imageUrl: r.image_url,
        actif: r.actif,
        createdAt: r.created_at,
      },
    }));
  }

  async packagings(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<PackagingChange>[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        product_id: string;
        nom: string;
        quantite_base: string;
        prix_vente: string | null;
        prix_min: string | null;
        prix_min_gros: string | null;
        code_barres: string | null;
        actif: boolean;
        seq: string;
      }[]
    >(Prisma.sql`
      SELECT "id", "product_id", "nom", "quantite_base"::text, "prix_vente"::text, "prix_min"::text, "prix_min_gros"::text,
             "code_barres", "actif", "change_seq"::text AS "seq"
      FROM "product_packagings"
      WHERE "boutique_id" = ${b}::uuid AND "change_seq" > ${since}
      ORDER BY "change_seq" ASC LIMIT ${limit}`);
    return rows.map((r) => ({
      seq: big(r.seq),
      row: {
        id: r.id,
        productId: r.product_id,
        nom: r.nom,
        quantiteBase: num(r.quantite_base),
        prixVente: r.prix_vente === null ? null : big(r.prix_vente),
        prixMin: r.prix_min === null ? null : big(r.prix_min),
        prixMinGros: r.prix_min_gros === null ? null : big(r.prix_min_gros),
        codeBarres: r.code_barres,
        actif: r.actif,
      },
    }));
  }

  async categories(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<NamedChange>[]> {
    const rows = await this.prisma.$queryRaw<
      { id: string; nom: string; actif: boolean; seq: string }[]
    >(Prisma.sql`
      SELECT "id", "nom", "actif", "change_seq"::text AS "seq"
      FROM "categories"
      WHERE "boutique_id" = ${b}::uuid AND "change_seq" > ${since}
      ORDER BY "change_seq" ASC LIMIT ${limit}`);
    return rows.map((r) => ({
      seq: big(r.seq),
      row: { id: r.id, nom: r.nom, actif: r.actif },
    }));
  }

  async units(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<UnitChange>[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        nom: string;
        decimale: boolean;
        actif: boolean;
        ordre: number;
        seq: string;
      }[]
    >(Prisma.sql`
      SELECT "id", "nom", "decimale", "actif", "ordre", "change_seq"::text AS "seq"
      FROM "units"
      WHERE "boutique_id" = ${b}::uuid AND "change_seq" > ${since}
      ORDER BY "change_seq" ASC LIMIT ${limit}`);
    return rows.map((r) => ({
      seq: big(r.seq),
      row: {
        id: r.id,
        nom: r.nom,
        decimale: r.decimale,
        actif: r.actif,
        ordre: r.ordre,
      },
    }));
  }

  async customers(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<CustomerChange>[]> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        nom: string;
        telephone: string | null;
        actif: boolean;
        seq: string;
      }[]
    >(Prisma.sql`
      SELECT "id", "nom", "telephone", "actif", "change_seq"::text AS "seq"
      FROM "customers"
      WHERE "boutique_id" = ${b}::uuid AND "change_seq" > ${since}
      ORDER BY "change_seq" ASC LIMIT ${limit}`);
    return rows.map((r) => ({
      seq: big(r.seq),
      row: { id: r.id, nom: r.nom, telephone: r.telephone, actif: r.actif },
    }));
  }

  async stock(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<StockChange>[]> {
    const rows = await this.prisma.$queryRaw<
      { product_id: string; quantite: string; seq: string }[]
    >(Prisma.sql`
      SELECT "product_id", "quantite"::text, "change_seq"::text AS "seq"
      FROM "product_stock"
      WHERE "boutique_id" = ${b}::uuid AND "change_seq" > ${since}
      ORDER BY "change_seq" ASC LIMIT ${limit}`);
    return rows.map((r) => ({
      seq: big(r.seq),
      row: { productId: r.product_id, quantite: num(r.quantite) },
    }));
  }

  async deleted(
    b: string,
    since: bigint,
    limit: number,
  ): Promise<Changed<DeletedChange>[]> {
    const rows = await this.prisma.deletedRecord.findMany({
      where: { boutiqueId: b, changeSeq: { gt: since } },
      orderBy: { changeSeq: 'asc' },
      take: limit,
      select: { entity: true, entityId: true, changeSeq: true },
    });
    return rows.flatMap((r) =>
      r.entity === 'product' ||
      r.entity === 'category' ||
      r.entity === 'customer'
        ? [{ seq: r.changeSeq, row: { entity: r.entity, id: r.entityId } }]
        : [],
    );
  }

  async device(b: string, deviceId: string): Promise<PullDeviceRow | null> {
    const device = await this.prisma.device.findFirst({
      where: { id: deviceId, boutiqueId: b },
      select: { id: true, code: true, nom: true },
    });
    if (device === null) return null;
    const rows = await this.prisma.$queryRaw<{ last: number }[]>(Prisma.sql`
      SELECT COALESCE(MAX(substring("numero" from '-(\\d+)$')::int), 0) AS "last"
      FROM "sales"
      WHERE "boutique_id" = ${b}::uuid AND "numero" LIKE ${`${device.code}-%`}`);
    return { ...device, dernierNumero: rows[0]?.last ?? 0 };
  }

  async boutique(b: string): Promise<PullBoutiqueRow | null> {
    const row = await this.prisma.boutique.findFirst({ where: { id: b } });
    if (row === null) return null;
    return {
      nom: row.nom,
      profil: row.profil,
      adresse: row.adresse,
      telephone: row.telephone,
      plafondRemisePct: row.plafondRemisePct,
      slogan: row.slogan,
      quartier: row.quartier,
      ville: row.ville,
      telephone2: row.telephone2,
      whatsapp: row.whatsapp,
      rccm: row.recuAfficheLegal ? row.rccm : null,
      nif: row.recuAfficheLegal ? row.nif : null,
      recuAfficheLogo: row.recuAfficheLogo,
      recuAfficheAdresse: row.recuAfficheAdresse,
      recuAfficheTelephones: row.recuAfficheTelephones,
      recuAfficheLegal: row.recuAfficheLegal,
      recuAfficheQr: row.recuAfficheQr,
      recuLargeurMm: row.recuLargeurMm === 58 ? 58 : 80,
      messageRecu: row.messageRecu,
      moyensPaiement: row.moyensPaiement,
      numeroMarchand: row.numeroMarchand,
    };
  }
}
