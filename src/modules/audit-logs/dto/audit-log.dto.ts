import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ListAuditLogsQueryDto extends PaginationQueryDto {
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

  @ApiPropertyOptional({
    example: 'sale.cancel',
    description:
      'Un type d’action : `sale.create`, `sale.cancel`, `stock.correction`, `product.price`, `user.create`…',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  action?: string;

  @ApiPropertyOptional({ example: 'sale' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entityType?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Les traces qui concernent cet objet (une vente, un produit…).',
  })
  @IsOptional()
  @IsUUID()
  entityId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Les traces laissées par cet utilisateur.',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class AuditLogDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '2026-12-02T09:15:00.000Z' })
  createdAt!: string;

  @ApiProperty({ example: 'sale.cancel' })
  action!: string;

  @ApiProperty({ example: 'sale' })
  entityType!: string;

  @ApiProperty({ format: 'uuid' })
  entityId!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'Admin',
    description: 'Qui l’a fait.',
  })
  auteur!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'A1',
    description: 'Le code de l’appareil, quand on le sait.',
  })
  appareil!: string | null;

  @ApiProperty({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description: 'L’état avant l’opération.',
  })
  avant!: Record<string, unknown> | null;

  @ApiProperty({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description: 'L’état après l’opération.',
  })
  apres!: Record<string, unknown> | null;
}
