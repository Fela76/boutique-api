import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  CommercialName,
  Gnf,
  Threshold,
  Barcode,
  ExpiryDate,
  SearchText,
  ImageData,
} from '../../../common/validation';

export const STOCK_STATES = ['NORMAL', 'FAIBLE', 'EPUISE', 'NEGATIF'] as const;
export const PRODUCT_SORT_KEYS = ['nom', 'prixVente', 'createdAt'] as const;

export class CreateProductDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identifiant créé sur l’appareil. Renvoyer la même création ne crée rien de plus.',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'Savon Lux 125 g' })
  @CommercialName()
  nom!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Unité de vente. Ne change plus après la création : le stock est tenu dans cette unité.',
  })
  @IsUUID()
  unitId!: string;

  @ApiProperty({
    example: 2500,
    nullable: true,
    type: Number,
    description:
      'Prix de vente indicatif de l’unité de base, en GNF. Absent : le prix se fixe à la vente.',
  })
  @Gnf({ min: 0, optional: true })
  prixVente?: number | null;

  @ApiPropertyOptional({
    example: 2200,
    nullable: true,
    type: Number,
    description:
      'Prix sous lequel un vendeur ne peut pas vendre, en GNF. Absent : pas de minimum.',
  })
  @Gnf({ min: 0, optional: true })
  prixMin?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF. `null` : pas de minimum gros.',
  })
  @Gnf({ min: 0, optional: true })
  prixMinGros?: number | null;

  @ApiPropertyOptional({
    example: 1800,
    default: 0,
    description: 'Prix d’achat de référence, en GNF.',
  })
  @Gnf({ min: 0, optional: true })
  prixAchat?: number;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Fournisseur principal (facultatif).',
  })
  @IsOptional()
  @IsUUID()
  supplierId?: string | null;

  @ApiPropertyOptional({
    example: 5,
    default: 0,
    description:
      'Seuil d’alerte, en unité de base. Décimal seulement pour une unité décimale (RG-17).',
  })
  @Threshold({ optional: true })
  seuilAlerte?: number;

  @ApiPropertyOptional({ example: '2027-03-31', nullable: true })
  @ExpiryDate({ optional: true, allowTime: true })
  datePeremption?: string | null;

  @ApiPropertyOptional({
    example: '6001234567899',
    nullable: true,
    description: 'Code du fabricant ou code interne.',
  })
  @Barcode({ optional: true })
  codeBarres?: string | null;

  @ApiPropertyOptional({
    example: '/demo/produits/riz.svg',
    nullable: true,
    description:
      'Image du produit : un chemin du web ou une adresse. `null` l’efface.',
  })
  @ImageData({ maxLength: 60_000, allowUrl: true }, { optional: true })
  imageUrl?: string | null;
}

/** L'unité ne se modifie pas. Tous les champs sont facultatifs. */
export class UpdateProductDto {
  @ApiPropertyOptional()
  @CommercialName({ optional: true })
  nom?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: '`null` retire la catégorie.',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: '`null` retire le fournisseur.',
  })
  @IsOptional()
  @IsUUID()
  supplierId?: string | null;

  @ApiPropertyOptional({
    description: 'Un changement de prix est ajouté à l’historique.',
  })
  @Gnf({ min: 0, optional: true })
  prixVente?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: '`null` enlève le prix minimum.',
  })
  @Gnf({ min: 0, optional: true })
  prixMin?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF. `null` : pas de minimum gros.',
  })
  @Gnf({ min: 0, optional: true })
  prixMinGros?: number | null;

  @ApiPropertyOptional({
    description: 'Un changement de prix est ajouté à l’historique.',
  })
  @Gnf({ min: 0, optional: true })
  prixAchat?: number;

  @ApiPropertyOptional()
  @Threshold({ optional: true })
  seuilAlerte?: number;

  @ApiPropertyOptional({
    nullable: true,
    description: '`null` efface la date.',
  })
  @ExpiryDate({ optional: true, allowTime: true })
  datePeremption?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: '`null` efface le code.',
  })
  @Barcode({ optional: true })
  codeBarres?: string | null;

  @ApiPropertyOptional({
    example: '/demo/produits/riz.svg',
    nullable: true,
    description:
      'Image du produit : un chemin du web ou une adresse. `null` l’efface.',
  })
  @ImageData({ maxLength: 60_000, allowUrl: true }, { optional: true })
  imageUrl?: string | null;

  @ApiPropertyOptional({
    description:
      'Désactiver retire le produit de la vente ; il reste dans l’historique. Un produit ne se supprime jamais.',
  })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class ListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description:
      'Nom (début ou milieu), code-barres du produit ou de son conditionnement.',
  })
  @SearchText()
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({
    description: 'Seulement les produits sans fournisseur (RG-23).',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  sansFournisseur?: boolean;

  @ApiPropertyOptional({ enum: STOCK_STATES })
  @IsOptional()
  @IsIn(STOCK_STATES)
  etatStock?: (typeof STOCK_STATES)[number];

  @ApiPropertyOptional({ description: 'Absent : actifs et inactifs.' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  actif?: boolean;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  override sortOrder: 'asc' | 'desc' = 'asc';
}

export class ProductUnitDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'pièce' })
  nom!: string;

  @ApiProperty({ description: 'Accepte une quantité décimale (kg, litre…).' })
  decimale!: boolean;
}

export class ProductCategoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;
}

export class ProductResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ type: ProductUnitDto })
  unite!: ProductUnitDto;

  @ApiProperty({ type: ProductCategoryDto, nullable: true })
  categorie!: ProductCategoryDto | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  fournisseurId!: string | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix indicatif, GNF, par unité de base.',
  })
  prixVente!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum, GNF.',
  })
  prixMin!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF.',
  })
  prixMinGros!: number | null;

  @ApiPropertyOptional({
    description: 'GNF. Absent sans la permission `products.read-cost`.',
  })
  prixAchat?: number;

  @ApiPropertyOptional({
    description: 'GNF. Absent sans la permission `products.read-cost`.',
  })
  coutRevient?: number;

  @ApiProperty()
  seuilAlerte!: number;

  @ApiProperty({ example: '2027-03-31', nullable: true, type: String })
  datePeremption!: string | null;

  @ApiProperty({ nullable: true, type: String })
  codeBarres!: string | null;

  @ApiProperty({
    description: 'Code généré par la boutique (EAN-13 de 20 à 29).',
  })
  codeInterne!: boolean;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty({ description: 'Stock en unité de base.' })
  stock!: number;

  @ApiProperty({ enum: STOCK_STATES })
  etatStock!: (typeof STOCK_STATES)[number];

  @ApiProperty()
  createdAt!: string;
}

export class ScannedPackagingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Carton' })
  nom!: string;

  @ApiProperty({
    example: 24,
    description: 'Nombre d’unités de base dans un conditionnement.',
  })
  quantiteBase!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix de gros du conditionnement, en GNF.',
  })
  prixVente!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum, GNF.',
  })
  prixMin!: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Prix minimum GROS, en GNF.',
  })
  prixMinGros!: number | null;
}

export class ScanResultDto {
  @ApiProperty({ type: ProductResponseDto })
  produit!: ProductResponseDto;

  @ApiProperty({
    type: ScannedPackagingDto,
    nullable: true,
    description:
      'Renseigné quand le code scanné est celui d’un conditionnement (carton…).',
  })
  conditionnement!: ScannedPackagingDto | null;
}
