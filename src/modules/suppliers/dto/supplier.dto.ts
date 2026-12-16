import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export const SUPPLIER_SORT_KEYS = ['nom', 'dette'] as const;
export type SupplierSortKey = (typeof SUPPLIER_SORT_KEYS)[number];

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class ListSuppliersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Nom, contact, quartier ou téléphone (chiffres seulement).',
  })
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
    description: 'Seulement les fournisseurs à qui on doit de l’argent.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  avecDette?: boolean;

  @ApiPropertyOptional({ enum: SUPPLIER_SORT_KEYS, default: 'nom' })
  @IsOptional()
  @IsIn(SUPPLIER_SORT_KEYS)
  override sortBy: SupplierSortKey = 'nom';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'asc';
}

/** Un texte facultatif : vide = pas de valeur. */
const emptyToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export class CreateSupplierDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil. Renvoyer la même création ne crée rien de plus.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({
    example: 'Grossiste Diallo',
    description: 'Nom de l’entreprise.',
  })
  @IsString()
  @Length(2, 120)
  nom!: string;

  @ApiPropertyOptional({
    example: 'Mamadou Diallo',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  contact?: string | null;

  @ApiPropertyOptional({
    example: '622 00 00 00',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(30)
  telephone?: string | null;

  @ApiPropertyOptional({ example: 'Madina', nullable: true, type: String })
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
  @IsEmail()
  @MaxLength(120)
  email?: string | null;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ example: 'Grossiste Diallo' })
  @IsOptional()
  @IsString()
  @Length(2, 120)
  nom?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: '`null` ou vide efface la valeur.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  contact?: string | null;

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
  @IsEmail()
  @MaxLength(120)
  email?: string | null;

  @ApiPropertyOptional({
    description:
      'Désactiver une fiche ne l’efface jamais : ses achats restent.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class SupplierDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  contact!: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty({ nullable: true, type: String })
  quartier!: string | null;

  @ApiProperty({ nullable: true, type: String })
  adresse!: string | null;

  @ApiProperty({ nullable: true, type: String })
  email!: string | null;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty({
    example: 150000,
    description: 'Ce qu’on lui doit : achats − paiements, GNF. Jamais négatif.',
  })
  dette!: number;

  @ApiProperty({ description: 'Nombre d’achats faits chez lui.' })
  achats!: number;

  @ApiProperty({ example: '2026-12-02T09:00:00.000Z' })
  createdAt!: string;
}

export class SuppliersSummaryDto {
  @ApiProperty({ description: 'Total dû à tous les fournisseurs, GNF.' })
  totalDette!: number;

  @ApiProperty({
    description: 'Nombre de fournisseurs à qui on doit de l’argent.',
  })
  avecDette!: number;
}
