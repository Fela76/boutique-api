import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const CUSTOMER_SORT_KEYS = ['nom', 'dette'] as const;
export type CustomerSortKey = (typeof CUSTOMER_SORT_KEYS)[number];
export const CUSTOMER_PAYMENT_METHODS = [
  'ESPECES',
  'ORANGE_MONEY',
  'MTN_MOMO',
] as const;
export type CustomerPaymentMethod = (typeof CUSTOMER_PAYMENT_METHODS)[number];

/** Plafond de bon sens pour un montant en GNF (mille milliards). */
const MAX_AMOUNT = 1_000_000_000_000;

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/** Un texte facultatif : vide = pas de valeur. */
const emptyToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export class ListCustomersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Nom, quartier ou téléphone.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ description: 'Absent : actifs et désactivés.' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  actif?: boolean;

  @ApiPropertyOptional({
    description: 'Seulement ceux qui doivent de l’argent.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  avecDette?: boolean;

  @ApiPropertyOptional({ enum: CUSTOMER_SORT_KEYS, default: 'nom' })
  @IsOptional()
  @IsIn(CUSTOMER_SORT_KEYS)
  override sortBy: CustomerSortKey = 'nom';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'asc';
}

export class CreateCustomerDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil (hors ligne) : rejouer la création ne duplique pas le client.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'Mariam Camara' })
  @IsString()
  @Length(2, 120)
  nom!: string;

  @ApiPropertyOptional({
    example: '622 11 22 33',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(30)
  telephone?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  quartier?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(250)
  adresse?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(500)
  observations?: string | null;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 120)
  nom?: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(30)
  telephone?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  quartier?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(250)
  adresse?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(500)
  observations?: string | null;

  @ApiPropertyOptional({
    description:
      'Désactiver une fiche ne l’efface jamais : ses ventes restent.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class CreateCustomerPaymentDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil : rejouer le remboursement ne l’enregistre pas deux fois.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({
    example: 50000,
    description: 'GNF, au plus la dette (RG-19).',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  montant!: number;

  @ApiProperty({ enum: CUSTOMER_PAYMENT_METHODS })
  @IsIn(CUSTOMER_PAYMENT_METHODS)
  moyen!: CustomerPaymentMethod;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiPropertyOptional({
    example: '2026-12-02T09:00:00.000Z',
    description: 'Heure réelle du remboursement (appareil hors ligne).',
  })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}

export class DuplicateOfDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;
}

export class CustomerDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty({ nullable: true, type: String })
  quartier!: string | null;

  @ApiProperty({ nullable: true, type: String })
  adresse!: string | null;

  @ApiProperty({ nullable: true, type: String })
  observations!: string | null;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty({
    example: 15000,
    description:
      'Ce qu’il doit : restes dus de ses ventes validées − remboursements, GNF. Jamais négatif.',
  })
  dette!: number;

  @ApiProperty({ description: 'Nombre de ventes validées.' })
  ventes!: number;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  createdAt!: string;

  @ApiProperty({
    type: DuplicateOfDto,
    nullable: true,
    description:
      'Seulement à la création : un autre client a déjà ce téléphone (CLI-01). Le client est créé quand même.',
  })
  doublon!: DuplicateOfDto | null;
}

export class CustomerSaleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'W-000012' })
  numero!: string;

  @ApiProperty({ enum: ['VALIDEE', 'ANNULEE'] })
  statut!: 'VALIDEE' | 'ANNULEE';

  @ApiProperty()
  total!: number;

  @ApiProperty()
  resteDu!: number;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  occurredAt!: string;
}

export class CustomerPaymentDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  montant!: number;

  @ApiProperty({ enum: CUSTOMER_PAYMENT_METHODS })
  moyen!: CustomerPaymentMethod;

  @ApiProperty({ nullable: true, type: String })
  reference!: string | null;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  occurredAt!: string;
}

export class CustomerDetailDto extends CustomerDto {
  @ApiProperty({ type: CustomerSaleDto, isArray: true })
  ventesRecentes!: CustomerSaleDto[];

  @ApiProperty({ type: CustomerPaymentDto, isArray: true })
  paiements!: CustomerPaymentDto[];
}

export class CustomerPaymentResultDto {
  @ApiProperty({
    type: CustomerDto,
    description: 'Le client avec sa dette mise à jour.',
  })
  client!: CustomerDto;

  @ApiProperty({ type: CustomerPaymentDto })
  paiement!: CustomerPaymentDto;
}

export class CustomersSummaryDto {
  @ApiProperty({ description: 'Total dû par tous les clients, GNF.' })
  totalDette!: number;

  @ApiProperty({ description: 'Nombre de clients qui doivent de l’argent.' })
  avecDette!: number;
}
