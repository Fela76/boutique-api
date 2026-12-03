import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const EXPENSE_METHODS = ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'] as const;
export type ExpenseMethod = (typeof EXPENSE_METHODS)[number];
export const EXPENSE_STATUSES = ['ACTIVE', 'ANNULEE'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** Plafond de bon sens pour un montant en GNF (mille milliards). */
const MAX_AMOUNT = 1_000_000_000_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* ───────── Catégories de dépenses ───────── */

export class CreateExpenseCategoryDto {
  @ApiProperty({
    example: 'Loyer',
    description:
      'Unique dans la boutique, sans tenir compte de la casse ni des accents.',
  })
  @IsString()
  @Length(1, 60)
  nom!: string;
}

export class UpdateExpenseCategoryDto {
  @ApiPropertyOptional({ example: 'Loyer' })
  @IsOptional()
  @IsString()
  @Length(1, 60)
  nom?: string;

  @ApiPropertyOptional({
    description:
      'Désactiver retire la catégorie des nouvelles dépenses ; ses dépenses la gardent. Une catégorie ne se supprime jamais.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class ExpenseCategoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Loyer' })
  nom!: string;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty({ description: 'Nombre de dépenses (annulées comprises).' })
  depenses!: number;
}

/* ───────── Dépenses ───────── */

export class CreateExpenseDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil (hors ligne) : rejouer la création ne duplique pas la dépense.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ example: 150000, description: 'GNF.' })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  montant!: number;

  @ApiProperty({ enum: EXPENSE_METHODS })
  @IsIn(EXPENSE_METHODS)
  moyen!: ExpenseMethod;

  @ApiProperty({
    example: '2026-12-02',
    description: 'Le jour de la dépense (AAAA-MM-JJ).',
  })
  @Matches(DAY)
  date!: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string | null;

  @ApiPropertyOptional({
    example: '2026-12-02T09:00:00.000Z',
    description: 'Heure réelle de la saisie (appareil hors ligne).',
  })
  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}

export class UpdateExpenseDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ example: 150000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT)
  montant?: number;

  @ApiPropertyOptional({ enum: EXPENSE_METHODS })
  @IsOptional()
  @IsIn(EXPENSE_METHODS)
  moyen?: ExpenseMethod;

  @ApiPropertyOptional({ example: '2026-12-02' })
  @IsOptional()
  @Matches(DAY)
  date?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: '`null` ou vide efface la description.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  description?: string | null;
}

export class CancelExpenseDto {
  @ApiProperty({
    example: 'Saisie en double',
    description: 'Le motif est obligatoire.',
  })
  @IsString()
  @Length(3, 250)
  motif!: string;
}

export class ListExpensesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Premier jour (inclus).',
  })
  @IsOptional()
  @Matches(DAY)
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Dernier jour (inclus).',
  })
  @IsOptional()
  @Matches(DAY)
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    enum: EXPENSE_STATUSES,
    description: 'Absent : actives et annulées.',
  })
  @IsOptional()
  @IsIn(EXPENSE_STATUSES)
  statut?: ExpenseStatus;

  @ApiPropertyOptional({
    description: 'Dans la description ou le nom de la catégorie.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['date', 'montant'], default: 'date' })
  @IsOptional()
  @IsIn(['date', 'montant'])
  override sortBy = 'date';
}

export class ExpenseCancellationDto {
  @ApiProperty({ example: '2026-12-02T10:00:00.000Z' })
  le!: string;

  @ApiProperty()
  motif!: string;

  @ApiProperty({ example: 'Admin' })
  par!: string;
}

export class ExpenseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  categoryId!: string;

  @ApiProperty({ example: 'Loyer' })
  categorie!: string;

  @ApiProperty({ example: 150000 })
  montant!: number;

  @ApiProperty({ enum: EXPENSE_METHODS })
  moyen!: ExpenseMethod;

  @ApiProperty({ example: '2026-12-02' })
  date!: string;

  @ApiProperty({ nullable: true, type: String })
  description!: string | null;

  @ApiProperty({ example: 'Admin', description: 'Qui l’a saisie.' })
  creePar!: string;

  @ApiProperty({ type: ExpenseCancellationDto, nullable: true })
  annulation!: ExpenseCancellationDto | null;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  createdAt!: string;
}

export class ExpenseByCategoryDto {
  @ApiProperty({ format: 'uuid' })
  categoryId!: string;

  @ApiProperty()
  categorie!: string;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  nombre!: number;
}

export class ExpensesSummaryDto {
  @ApiProperty({
    description:
      'Total des dépenses actives (les annulées ne comptent pas), GNF.',
  })
  total!: number;

  @ApiProperty({ description: 'Nombre de dépenses actives.' })
  nombre!: number;

  @ApiProperty({
    type: ExpenseByCategoryDto,
    isArray: true,
    description: 'Totaux par catégorie (RAP-04), le plus gros d’abord.',
  })
  parCategorie!: ExpenseByCategoryDto[];
}
