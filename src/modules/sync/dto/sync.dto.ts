import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { BoundedObject } from '../../../common/validation';

/** Les opérations que l'appareil peut envoyer (`OperationType` côté web). */
export const SYNC_OPERATION_TYPES = [
  'sale.create',
  'sale.cancel',
  'customer.create',
  'customer.payment',
  'product.create',
  'product.quick-create',
  'product.update',
  'product.packagings',
  'customer.update',
  'supplier.create',
  'supplier.update',
  'category.create',
  'category.update',
  'unit.create',
  'expense.update',
  'expense.cancel',
  'stock.reverse',
  'inventory.record',
  'inventory.count',
  'inventory.uncount',
  'inventory.validate',
  'inventory.abandon',
  'anomaly.resolve',
  'boutique.update',
  'stock.correction',
  'stock.exit',
  'stock.quick-add',
  'expense.create',
  'purchase.create',
  'purchase.receive',
  'purchase.payment',
  'supplier.payment',
] as const;
export type SyncOperationType = (typeof SYNC_OPERATION_TYPES)[number];

export const SYNC_RESULT_STATUSES = [
  'APPLIQUEE',
  'A_VERIFIER',
  'REJETEE',
  'EN_ATTENTE',
] as const;
export type SyncResultStatus = (typeof SYNC_RESULT_STATUSES)[number];

/** Au plus ce nombre d'opérations par envoi : l'appareil renvoie le reste au tour suivant. */
export const MAX_PUSH_OPERATIONS = 100;

export class PushOperationDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Identifiant de l’opération créé sur l’appareil : un envoi déjà reçu n’est jamais appliqué deux fois (SYN-02).',
  })
  @IsUUID()
  opId!: string;

  @ApiProperty({ enum: SYNC_OPERATION_TYPES })
  @IsIn(SYNC_OPERATION_TYPES)
  type!: SyncOperationType;

  @ApiProperty({
    format: 'uuid',
    description: 'L’objet concerné : la vente, le client, le produit…',
  })
  @IsUUID()
  entityId!: string;

  @ApiProperty({
    example: '2026-12-02T09:15:00.000Z',
    description: 'L’heure réelle de l’opération sur l’appareil.',
  })
  @IsDateString()
  occurredAt!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Le corps de l’opération, comme celui de la route HTTP équivalente.',
  })
  @BoundedObject(200_000)
  payload!: Record<string, unknown>;

  @ApiProperty({
    format: 'uuid',
    required: false,
    description:
      'Celui qui a fait l’opération. Un vendeur n’envoie que les siennes ; l’admin peut envoyer celles des autres.',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class PushDto {
  @ApiProperty({
    type: PushOperationDto,
    isArray: true,
    maxItems: MAX_PUSH_OPERATIONS,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PUSH_OPERATIONS)
  @ValidateNested({ each: true })
  @Type(() => PushOperationDto)
  operations!: PushOperationDto[];
}

export class PushResultDto {
  @ApiProperty({ format: 'uuid' })
  opId!: string;

  @ApiProperty({
    enum: SYNC_RESULT_STATUSES,
    description:
      'APPLIQUEE : faite. A_VERIFIER : faite, mais l’admin doit jeter un œil (SYN-07). REJETEE : refusée pour de bon (voir `erreur`). EN_ATTENTE : à renvoyer plus tard.',
  })
  statut!: SyncResultStatus;

  @ApiProperty({ nullable: true, type: String })
  erreur!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Code d’erreur métier, s’il y en a un.',
  })
  code!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    example: 'A1-000042',
    description:
      "Pour une vente enregistrée : son numéro de reçu définitif. Il peut différer de celui de l'appareil si ce numéro était déjà pris : l'appareil met alors son reçu à jour.",
  })
  numero?: string | null;
}

export class PushResponseDto {
  @ApiProperty({
    type: PushResultDto,
    isArray: true,
    description: 'Dans l’ordre de l’envoi.',
  })
  resultats!: PushResultDto[];
}
