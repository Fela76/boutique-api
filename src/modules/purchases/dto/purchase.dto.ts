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
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const PAYMENT_STATUSES = ['PAYE', 'PARTIEL', 'NON_PAYE'] as const;
export const RECEPTION_STATUSES = ['EN_ATTENTE', 'PARTIEL', 'RECU'] as const;
export const PAYMENT_METHODS = ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'] as const;

/** Plafond de bon sens pour un montant en GNF (mille milliards). */
const MAX_AMOUNT = 1_000_000_000_000;
/** Plafond de bon sens pour une quantité saisie. */
const MAX_QUANTITY = 1_000_000;

export class ListPurchasesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Numéro (ACH-0012), fournisseur, nom libre ou produit acheté.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(PAYMENT_STATUSES)
  statutPaiement?: (typeof PAYMENT_STATUSES)[number];

  @ApiPropertyOptional({ enum: RECEPTION_STATUSES })
  @IsOptional()
  @IsIn(RECEPTION_STATUSES)
  statutReception?: (typeof RECEPTION_STATUSES)[number];

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Date d’achat, début inclus.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Date d’achat, fin incluse.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'desc';
}

export class PurchaseLineInputDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant de la ligne créé sur l’appareil : la marchandise peut être reçue avant que l’achat soit envoyé.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Conditionnement acheté (carton…) ; absent : l’unité de base.',
  })
  @IsOptional()
  @IsUUID()
  packagingId?: string | null;

  @ApiProperty({
    example: 10,
    description:
      'Nombre de conditionnements (entier), ou de l’unité de base (décimal permis si l’unité se divise).',
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(MAX_QUANTITY)
  nbConditionnements!: number;

  @ApiProperty({
    example: 252000,
    description: 'Prix d’un conditionnement (ou d’une unité de base), en GNF.',
  })
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  coutConditionnement!: number;

  @ApiPropertyOptional({
    example: '2027-03-31',
    description:
      'Date de péremption, prise en compte seulement si la marchandise est déjà arrivée (`reception`).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  datePeremption?: string;
}

export class PurchaseArrivalDto {
  @ApiPropertyOptional({
    example: 14400,
    default: 0,
    description: 'Transport et manutention, GNF (RG-22).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  frais?: number;
}

export class InitialPaymentDto {
  @ApiProperty({
    example: 500000,
    description: 'Montant payé à l’achat, GNF, au plus le total.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  montant!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  moyen!: (typeof PAYMENT_METHODS)[number];
}

export class CreatePurchaseDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil : le même achat envoyé deux fois n’est créé qu’une fois.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiPropertyOptional({
    example: '2026-12-02',
    description: 'Date de l’achat ; défaut : aujourd’hui.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Fiche fournisseur (facultatif, RG-23). Sans elle, le reste dû ne peut pas être suivi.',
  })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({
    description:
      'Nom libre du fournisseur (« Marché de Madina »), sans fiche. Ignoré si `supplierId` est donné.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  fournisseurLibre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: PurchaseLineInputDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineInputDto)
  lignes!: PurchaseLineInputDto[];

  @ApiPropertyOptional({
    type: InitialPaymentDto,
    description: 'Paiement fait à l’achat (ACH-02).',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InitialPaymentDto)
  paiement?: InitialPaymentDto;

  @ApiPropertyOptional({
    type: PurchaseArrivalDto,
    description:
      'Présent : toute la marchandise est déjà arrivée ; l’achat est reçu en entier dans la même opération.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PurchaseArrivalDto)
  reception?: PurchaseArrivalDto;
}

/** Remplace le contenu d'un achat pas encore reçu (ACH-06). */
export class UpdatePurchaseDto {
  @ApiPropertyOptional({
    example: '2026-12-02',
    description: 'Défaut : la date actuelle de l’achat.',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Absent et sans nom libre : l’achat n’a plus de fournisseur.',
  })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({
    description: 'Nom libre du fournisseur, ignoré si `supplierId` est donné.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  fournisseurLibre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: PurchaseLineInputDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PurchaseLineInputDto)
  lignes!: PurchaseLineInputDto[];
}

export class PurchaseSupplierDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;
}

export class PurchaseSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ACH-0012' })
  numero!: string;

  @ApiProperty({ example: '2026-12-02' })
  date!: string;

  @ApiProperty({ type: PurchaseSupplierDto, nullable: true })
  fournisseur!: PurchaseSupplierDto | null;

  @ApiProperty({ nullable: true, type: String })
  fournisseurLibre!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      '« AJOUT_RAPIDE » : achat créé tout seul par « Ajouter du stock ». Vide : achat saisi dans Achats.',
  })
  origine!: string | null;

  @ApiProperty({
    description:
      'Valeur de la marchandise commandée, GNF (sans frais de réception).',
  })
  totalMarchandise!: number;

  @ApiProperty({ description: 'Déjà payé, GNF.' })
  paye!: number;

  @ApiProperty({ description: 'Reste à payer, GNF ; jamais négatif.' })
  resteDu!: number;

  @ApiProperty({ enum: PAYMENT_STATUSES })
  statutPaiement!: (typeof PAYMENT_STATUSES)[number];

  @ApiProperty({ enum: RECEPTION_STATUSES })
  statutReception!: (typeof RECEPTION_STATUSES)[number];

  @ApiProperty({ description: 'Nombre de lignes.' })
  produits!: number;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  createdAt!: string;
}

export class PurchaseLineDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ example: 'pièce' })
  unite!: string;

  @ApiProperty({ nullable: true, type: String, example: 'Carton' })
  conditionnement!: string | null;

  @ApiProperty({ example: 10 })
  nbConditionnements!: number;

  @ApiProperty({ example: 24, description: '1 pour l’unité de base.' })
  quantiteBaseParCond!: number;

  @ApiProperty({ example: 240, description: 'Commandé, en unité de base.' })
  quantite!: number;

  @ApiProperty({ example: 0, description: 'Déjà reçu, en unité de base.' })
  quantiteRecue!: number;

  @ApiProperty({ example: 2520000, description: 'Total de la ligne, GNF.' })
  coutTotal!: number;

  @ApiProperty({
    example: 10500,
    description: 'Coût d’une unité de base, GNF, hors frais.',
  })
  coutUnitaire!: number;
}

export class PurchasePaymentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  montant!: number;

  @ApiProperty({ enum: PAYMENT_METHODS })
  moyen!: (typeof PAYMENT_METHODS)[number];

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  occurredAt!: string;
}

export class ReceptionLineDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ example: 144, description: 'Reçu, en unité de base.' })
  quantite!: number;

  @ApiProperty({ nullable: true, type: String, example: '2027-03-31' })
  datePeremption!: string | null;

  @ApiProperty({
    example: 10600,
    description: 'Coût de revient d’une unité de base, frais compris, GNF.',
  })
  coutRevientUnitaire!: number;
}

export class ReceptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '2026-12-02' })
  date!: string;

  @ApiProperty({ description: 'Frais de cette réception, GNF.' })
  frais!: number;

  @ApiProperty({ type: ReceptionLineDto, isArray: true })
  lignes!: ReceptionLineDto[];
}

export class PurchaseDetailDto extends PurchaseSummaryDto {
  @ApiProperty({ nullable: true, type: String })
  notes!: string | null;

  @ApiProperty({ example: 'Fodé' })
  creePar!: string;

  @ApiProperty({ type: PurchaseLineDto, isArray: true })
  lignes!: PurchaseLineDto[];

  @ApiProperty({ type: PurchasePaymentDto, isArray: true })
  paiements!: PurchasePaymentDto[];

  @ApiProperty({ type: ReceptionDto, isArray: true })
  receptions!: ReceptionDto[];
}
