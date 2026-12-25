import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { CreateProductDto } from '../../products/dto/product.dto';

const MAX_QUANTITY = 1_000_000_000;
const MAX_AMOUNT = 1_000_000_000_000;

/**
 * Ajouter un produit : les champs de la fiche complète (mêmes règles), plus « combien j'en ai ».
 * Un vendeur n'envoie jamais le prix d'achat, les prix de vente ni le fournisseur : l'API les refuse.
 */
export class QuickCreateProductDto extends PickType(CreateProductDto, [
  'id',
  'nom',
  'unitId',
  'prixAchat',
  'prixVente',
  'prixMin',
  'prixMinGros',
  'categoryId',
  'supplierId',
  'seuilAlerte',
  'datePeremption',
  'codeBarres',
  'imageUrl',
] as const) {
  @ApiProperty({
    description:
      'Combien il y en a en boutique, dans l’unité de base. 0 permis : aucun mouvement n’est alors écrit.',
    example: 30,
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(MAX_QUANTITY)
  quantite!: number;

  @ApiPropertyOptional({
    description:
      'Créer même si un produit actif porte déjà ce nom (sinon l’API répond PRODUCT_NAME_EXISTS).',
  })
  @IsOptional()
  @IsBoolean()
  ignorerDoublon?: boolean;
}

export class QuickAddStockDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Créé sur l’appareil : un envoi répété ne compte qu’une fois (idempotence).',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiProperty({
    description:
      'Combien entrent, dans l’unité ou dans le conditionnement choisi (5 cartons, ou 60 litres).',
    example: 5,
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(MAX_QUANTITY)
  quantite!: number;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Un conditionnement existant du produit ; vide : l’unité de base.',
  })
  @IsOptional()
  @IsUUID()
  packagingId?: string | null;

  @ApiPropertyOptional({
    description:
      'Prix payé pour 1 unité (ou 1 conditionnement), GNF. Patron seulement : refusé pour un vendeur, même envoyé à la main. Sans prix, le stock entre en « Arrivage » et le produit va dans « À compléter ».',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT)
  prixUnitaire?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Fournisseur, facultatif. Patron seulement.',
  })
  @IsOptional()
  @IsUUID()
  supplierId?: string;
}

export class QuickAddResultDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({
    description: 'Unité de base du produit (« pièce », « litre »…).',
  })
  unite!: string;

  @ApiProperty({ description: 'Stock après l’ajout, en unité de base.' })
  stock!: number;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'Le mouvement d’entrée écrit ; vide si rien n’est entré (quantité 0, ou achat).',
  })
  mouvementId!: string | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'L’achat « arrivé et payé » créé tout seul (patron avec prix).',
  })
  achatId!: string | null;

  @ApiProperty({ description: 'Faux : le prix d’achat n’est pas connu.' })
  coutConnu!: boolean;

  @ApiProperty({
    description: 'Vrai : le produit est dans la liste « À compléter ».',
  })
  aCompleter!: boolean;
}

export const TO_COMPLETE_REASONS = [
  'SANS_PRIX_ACHAT',
  'SANS_SEUIL',
  'AJOUT_PAR_VENDEUR',
  'ARRIVAGE_A_VERIFIER',
] as const;
export type ToCompleteReason = (typeof TO_COMPLETE_REASONS)[number];

export class ToCompleteQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TO_COMPLETE_REASONS })
  @IsOptional()
  @IsIn(TO_COMPLETE_REASONS)
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? undefined : value,
  )
  raison?: ToCompleteReason;
}

/** Réglage « Seuil proposé par défaut » : appliqué aux produits ajoutés sans seuil. */
export class QuickAddSettingsDto {
  @ApiProperty({
    description:
      'Seuil d’alerte proposé aux produits ajoutés sans seuil (0 : aucun). Dans l’unité de base du produit.',
    example: 5,
  })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(MAX_QUANTITY)
  seuilParDefaut!: number;
}

export class ToCompleteItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty()
  unite!: string;

  @ApiProperty()
  stock!: number;

  @ApiProperty({ description: 'Seuil d’alerte actuel ; 0 : aucun.' })
  seuilAlerte!: number;

  @ApiProperty({ enum: TO_COMPLETE_REASONS, isArray: true })
  raisons!: ToCompleteReason[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Qui a ajouté le produit ou le stock, quand c’est un vendeur.',
  })
  ajoutePar!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Date du dernier ajout de stock.',
  })
  ajouteLe!: string | null;
}
