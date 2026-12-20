import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const SALE_PAYMENT_METHODS = [
  'ESPECES',
  'ORANGE_MONEY',
  'MTN_MOMO',
] as const;
export const SALE_STATUSES = ['VALIDEE', 'ANNULEE'] as const;
export const SALE_TARIFS = ['DETAIL', 'GROS'] as const;

/** Plafond de bon sens pour un montant en GNF (mille milliards). */
const MAX_AMOUNT = 1_000_000_000_000;
/** Plafond de bon sens pour une quantité saisie. */
const MAX_QUANTITY = 1_000_000;

export class SaleLineInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Conditionnement vendu (carton…) ; absent : l’unité de base.',
  })
  @IsOptional()
  @IsUUID()
  packagingId?: string | null;

  @ApiProperty({
    example: 2,
    description: 'Quantité dans l’unité choisie (2 cartons, ou 1,5 kg).',
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(MAX_QUANTITY)
  quantiteSaisie!: number;

  @ApiPropertyOptional({
    example: 330000,
    description:
      'Prix négocié d’une unité saisie (pièce ou carton), GNF. Absent : le prix indicatif. Un vendeur ne descend pas sous le prix minimum (RG-26).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  prixUnitaire?: number;

  @ApiPropertyOptional({
    enum: SALE_TARIFS,
    default: 'DETAIL',
    description:
      'Tarif de la ligne : sert au prix proposé et au prix minimum contrôlé. Absent : DETAIL (anciens appareils).',
  })
  @IsOptional()
  @IsIn(SALE_TARIFS)
  tarif?: (typeof SALE_TARIFS)[number];
}

export class SalePaymentInputDto {
  @ApiProperty({ enum: SALE_PAYMENT_METHODS })
  @IsIn(SALE_PAYMENT_METHODS)
  moyen!: (typeof SALE_PAYMENT_METHODS)[number];

  @ApiProperty({
    example: 25000,
    description: 'Montant réglé par ce moyen, GNF.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  montant!: number;

  @ApiPropertyOptional({
    description: 'Référence de la transaction mobile (facultatif).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  reference?: string;
}

export class CreateSaleDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant choisi par l’appareil : rejouer la même vente la renvoie sans la dupliquer (synchronisation).',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiPropertyOptional({
    example: 'A1-000042',
    description:
      'Numéro de reçu déjà attribué par un appareil hors ligne ; absent : le serveur le donne (RG-18).',
  })
  @IsOptional()
  @Matches(/^[A-Z0-9]{1,4}-\d{6,}$/)
  numero?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Obligatoire quand la vente est à crédit (RG-08).',
  })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({
    example: 500,
    default: 0,
    description:
      'Remise sur la vente, GNF. Le vendeur est limité par le plafond de la boutique ; l’admin peut le dépasser (RG-04).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  remise?: number;

  @ApiProperty({ type: SaleLineInputDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SaleLineInputDto)
  lignes!: SaleLineInputDto[];

  @ApiPropertyOptional({
    type: SalePaymentInputDto,
    isArray: true,
    description:
      'Vide : tout à crédit. Le total réglé ne dépasse jamais le total.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => SalePaymentInputDto)
  paiements?: SalePaymentInputDto[];

  @ApiPropertyOptional({
    description:
      'Billets donnés par le client, pour calculer la monnaie rendue (RG-07).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  especesDonnees?: number;

  @ApiPropertyOptional({
    description:
      'Heure réelle de la vente, pour une vente faite hors ligne ; défaut : maintenant.',
  })
  @IsOptional()
  @IsISO8601()
  occurredAt?: string;
}

export class SaleCustomerDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;
}

export class SaleLineDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty({ description: 'Nom du produit au moment de la vente.' })
  nom!: string;

  @ApiProperty({ example: 'Carton de 24' })
  libelle!: string;

  @ApiProperty({ example: 2 })
  quantiteSaisie!: number;

  @ApiProperty({
    example: 48,
    description: 'En unité de base : c’est ce qui est sorti du stock.',
  })
  quantite!: number;

  @ApiProperty({
    example: 58000,
    description: 'Prix d’une unité choisie, figé à la vente (RG-05).',
  })
  prixUnitaire!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Prix proposé par la fiche au moment de la vente ; `null` : aucun.',
  })
  prixIndicatif!: number | null;

  @ApiProperty({
    enum: SALE_TARIFS,
    nullable: true,
    type: String,
    description: 'Tarif de la ligne ; `null` : vente antérieure aux tarifs.',
  })
  tarif!: (typeof SALE_TARIFS)[number] | null;

  @ApiProperty({ example: 116000 })
  totalLigne!: number;
}

export class SalePaymentDto {
  @ApiProperty({ enum: SALE_PAYMENT_METHODS })
  moyen!: (typeof SALE_PAYMENT_METHODS)[number];

  @ApiProperty()
  montant!: number;

  @ApiProperty({ nullable: true, type: String })
  reference!: string | null;
}

export class SaleRepaymentDto {
  @ApiProperty({ example: '2026-12-18T10:30:00.000Z' })
  le!: string;

  @ApiProperty({
    description: 'Part de ce remboursement qui solde cette vente.',
  })
  montant!: number;

  @ApiProperty({ enum: SALE_PAYMENT_METHODS })
  moyen!: (typeof SALE_PAYMENT_METHODS)[number];
}

export class SaleCancellationDto {
  @ApiProperty({ example: '2026-12-02T10:00:00.000Z' })
  le!: string;

  @ApiProperty({ example: 'Erreur de saisie' })
  motif!: string;

  @ApiProperty({ example: 'Admin', description: 'Qui a annulé.' })
  par!: string;
}

export class SaleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'A1-000042' })
  numero!: string;

  @ApiProperty({ enum: SALE_STATUSES })
  statut!: (typeof SALE_STATUSES)[number];

  @ApiProperty({ example: '2026-12-02T09:15:00.000Z' })
  occurredAt!: string;

  @ApiProperty({ example: 'Fodé' })
  vendeur!: string;

  @ApiProperty({ type: SaleCustomerDto, nullable: true })
  client!: SaleCustomerDto | null;

  @ApiProperty({ type: SaleLineDto, isArray: true })
  lignes!: SaleLineDto[];

  @ApiProperty({ type: SalePaymentDto, isArray: true })
  paiements!: SalePaymentDto[];

  @ApiProperty()
  sousTotal!: number;

  @ApiProperty()
  remise!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty({
    description: 'Seul ce montant compte dans les encaissements (RG-07).',
  })
  montantRegle!: number;

  @ApiProperty()
  monnaieRendue!: number;

  @ApiProperty({
    description: 'Ajouté à la dette du client quand il est positif (RG-08).',
  })
  resteDu!: number;

  @ApiProperty({
    description:
      'Déjà remboursé sur cette vente : les remboursements du client soldent ses ventes à crédit de la plus ancienne à la plus récente.',
  })
  rembourse!: number;

  @ApiProperty({
    description:
      'Ce qui reste à payer aujourd’hui sur cette vente (resteDu moins rembourse ; 0 si la vente est annulée).',
  })
  resteActuel!: number;

  @ApiProperty({ type: SaleRepaymentDto, isArray: true })
  remboursements!: SaleRepaymentDto[];

  @ApiProperty({
    type: SaleCancellationDto,
    nullable: true,
    description: 'Quand, pourquoi et par qui, si la vente est annulée.',
  })
  annulation!: SaleCancellationDto | null;
}
