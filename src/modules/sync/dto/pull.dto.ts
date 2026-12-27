import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProfilBoutique } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

/** Lignes renvoyées au plus, par table et par page (architecture : pages de 500). */
export const PULL_PAGE_SIZE = 500;

export class PullQueryDto {
  @ApiPropertyOptional({
    example: '0',
    default: '0',
    description:
      'Le curseur reçu au pull précédent (0 au premier). On reçoit ce qui a changé depuis.',
  })
  @IsOptional()
  @Matches(/^\d{1,18}$/)
  since?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: PULL_PAGE_SIZE,
    default: PULL_PAGE_SIZE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PULL_PAGE_SIZE)
  limit?: number;
}

export class PullBoutiqueDto {
  @ApiProperty()
  nom!: string;

  @ApiProperty({
    enum: ProfilBoutique,
    enumName: 'ProfilBoutique',
    description:
      'Profil de départ : l’appareil en déduit les suggestions de noms à proposer, même hors ligne.',
  })
  profil!: ProfilBoutique;

  @ApiProperty({ nullable: true, type: String })
  adresse!: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty({
    description: 'Remise maximale autorisée au vendeur, en % (RG-04).',
  })
  plafondRemisePct!: number;

  @ApiProperty({ nullable: true, type: String })
  slogan!: string | null;

  @ApiProperty({ nullable: true, type: String })
  quartier!: string | null;

  @ApiProperty({ nullable: true, type: String })
  ville!: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone2!: string | null;

  @ApiProperty({ nullable: true, type: String })
  whatsapp!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Seulement si le reçu affiche RCCM et NIF.',
  })
  rccm!: string | null;

  @ApiProperty({ nullable: true, type: String })
  nif!: string | null;

  @ApiProperty()
  recuAfficheLogo!: boolean;

  @ApiProperty()
  recuAfficheAdresse!: boolean;

  @ApiProperty()
  recuAfficheTelephones!: boolean;

  @ApiProperty()
  recuAfficheLegal!: boolean;

  @ApiProperty()
  recuAfficheQr!: boolean;

  @ApiProperty()
  recuLargeurMm!: number;

  @ApiProperty({ nullable: true, type: String })
  messageRecu!: string | null;

  @ApiProperty({ enum: ['ESPECES', 'ORANGE_MONEY', 'MTN_MOMO'], isArray: true })
  moyensPaiement!: ('ESPECES' | 'ORANGE_MONEY' | 'MTN_MOMO')[];

  @ApiProperty({ nullable: true, type: String })
  numeroMarchand!: string | null;
}

export class PullProductDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  categoryId!: string | null;

  @ApiProperty()
  unitId!: string;

  @ApiProperty({ nullable: true, type: String })
  supplierId!: string | null;

  @ApiProperty({ description: 'Prix de l’unité de base, GNF.' })
  prixVente!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  prixMin!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  prixMinGros!: number | null;

  @ApiPropertyOptional({
    description: 'Seulement avec `products.read-cost` (SYN-04).',
  })
  prixAchat?: number;

  @ApiPropertyOptional({
    description: 'Seulement avec `products.read-cost` (SYN-04).',
  })
  coutRevient?: number;

  @ApiProperty()
  seuilAlerte!: number;

  @ApiProperty({ nullable: true, type: String })
  codeBarres!: string | null;

  @ApiProperty({ nullable: true, type: String })
  imageUrl!: string | null;

  @ApiProperty({
    description: 'Un produit désactivé est envoyé avec `actif: false`.',
  })
  actif!: boolean;

  @ApiProperty({
    format: 'date-time',
    description:
      'Date d’ajout : la liste hors ligne montre le dernier en haut.',
  })
  createdAt!: string;
}

export class PullPackagingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty()
  quantiteBase!: number;

  @ApiProperty({ nullable: true, type: Number })
  prixVente!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  prixMin!: number | null;

  @ApiProperty({ nullable: true, type: Number })
  prixMinGros!: number | null;

  @ApiProperty({ nullable: true, type: String })
  codeBarres!: string | null;

  @ApiProperty()
  actif!: boolean;
}

export class PullNamedDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty()
  actif!: boolean;
}

export class PullUnitDto extends PullNamedDto {
  @ApiProperty({ description: 'Autorise 2,5 (RG-17).' })
  decimale!: boolean;

  @ApiProperty({
    description:
      'Position d’affichage (1, 2, 3…) ; 0 = pas d’ordre voulu, tri par nom.',
  })
  ordre!: number;
}

export class PullCustomerDto extends PullNamedDto {
  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;
}

export class PullStockDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty({
    description: 'Stock du serveur, unité de base (peut être négatif).',
  })
  quantite!: number;
}

export class PullDeletedDto {
  @ApiProperty({ enum: ['product', 'category', 'customer'] })
  entity!: 'product' | 'category' | 'customer';

  @ApiProperty({ format: 'uuid' })
  id!: string;
}

export class PullDeviceDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'A1', description: 'Préfixe des numéros de reçu.' })
  code!: string;

  @ApiProperty({ example: 'Téléphone de Mariam' })
  nom!: string;

  @ApiProperty({
    example: 41,
    description:
      "Plus grand numéro de reçu déjà enregistré pour cet appareil. L'appareil repart de là si son compteur local est en retard (réinstallation, vente faite ailleurs).",
  })
  dernierNumero!: number;
}

export class PullDto {
  @ApiProperty({
    example: '1042',
    description:
      'À renvoyer tel quel au prochain pull (`since`). Il ne recule jamais.',
  })
  cursor!: string;

  @ApiProperty({
    description:
      'Vrai : il reste des changements, rappeler tout de suite avec ce curseur.',
  })
  hasMore!: boolean;

  @ApiProperty({
    type: PullBoutiqueDto,
    description: 'Réglages de la boutique (SYN-03), toujours envoyés.',
  })
  boutique!: PullBoutiqueDto;

  @ApiProperty({
    type: PullDeviceDto,
    nullable: true,
    description:
      "L'appareil de la session (code des reçus, dernier numéro) ; `null` si la session n'est pas reliée à un appareil.",
  })
  appareil!: PullDeviceDto | null;

  @ApiProperty({ type: PullProductDto, isArray: true })
  produits!: PullProductDto[];

  @ApiProperty({ type: PullPackagingDto, isArray: true })
  conditionnements!: PullPackagingDto[];

  @ApiProperty({ type: PullNamedDto, isArray: true })
  categories!: PullNamedDto[];

  @ApiProperty({ type: PullUnitDto, isArray: true })
  unites!: PullUnitDto[];

  @ApiProperty({ type: PullCustomerDto, isArray: true })
  clients!: PullCustomerDto[];

  @ApiProperty({ type: PullStockDto, isArray: true })
  stocks!: PullStockDto[];

  @ApiProperty({
    type: PullDeletedDto,
    isArray: true,
    description:
      'Fiches supprimées par l’admin : à effacer de la copie de l’appareil.',
  })
  supprimes!: PullDeletedDto[];
}
