import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

/** Largeurs de ticket proposées (le PDF reste en A4). */
export const RECEIPT_WIDTHS_MM = [58, 80] as const;

/** Mêmes limites que le schéma zod du web (`features/settings/api/schemas.ts`). */
export const BOUTIQUE_LIMITS = {
  nom: { min: 2, max: 80 },
  slogan: 120,
  adresse: 200,
  quartier: 80,
  ville: 80,
  telephone: 30,
  email: 120,
  rccm: 40,
  nif: 40,
} as const;

export class UpdateBoutiqueDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(BOUTIQUE_LIMITS.nom.min, BOUTIQUE_LIMITS.nom.max)
  nom?: string;

  @ApiPropertyOptional({ description: 'Facultatif ; vide = aucun.' })
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.slogan)
  slogan?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.adresse)
  adresse?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.quartier)
  quartier?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.ville)
  ville?: string;

  @ApiPropertyOptional({ example: '+224 622 00 00 00' })
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.telephone)
  telephone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.telephone)
  telephone2?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.telephone)
  whatsapp?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((_o, value: unknown) => value !== '')
  @IsEmail()
  @Length(0, BOUTIQUE_LIMITS.email)
  email?: string;

  @ApiPropertyOptional({ description: 'Registre du commerce (facultatif).' })
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.rccm)
  rccm?: string;

  @ApiPropertyOptional({ description: 'Numéro d’identification fiscale.' })
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.nif)
  nif?: string;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    description: 'Remise maximale autorisée au vendeur, en % (RG-04).',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  plafondRemisePct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recuAfficheLogo?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recuAfficheAdresse?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recuAfficheTelephones?: boolean;

  @ApiPropertyOptional({ description: 'RCCM et NIF sur le reçu.' })
  @IsOptional()
  @IsBoolean()
  recuAfficheLegal?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recuAfficheQr?: boolean;

  @ApiPropertyOptional({ enum: RECEIPT_WIDTHS_MM })
  @IsOptional()
  @IsIn(RECEIPT_WIDTHS_MM)
  recuLargeurMm?: number;

  @ApiPropertyOptional({
    description: 'Message en bas du reçu ; vide = aucun.',
  })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  messageRecu?: string;

  @ApiPropertyOptional({
    enum: PaymentMethod,
    isArray: true,
    description: 'Moyens de paiement acceptés ; au moins un.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(PaymentMethod, { each: true })
  moyensPaiement?: PaymentMethod[];

  @ApiPropertyOptional({ description: 'Numéro marchand imprimé sur le reçu.' })
  @IsOptional()
  @IsString()
  @Length(0, BOUTIQUE_LIMITS.telephone)
  numeroMarchand?: string;
}

export class SetLogoDto {
  @ApiProperty({
    description:
      'Image « data:image/jpeg|png|webp;base64,… » déjà recadrée et compressée (≤ 512 px, ≤ 150 Ko).',
  })
  @IsString()
  @Length(30, 400_000)
  image!: string;
}

export class BoutiqueResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  slogan!: string | null;

  @ApiProperty({ nullable: true, type: String })
  adresse!: string | null;

  @ApiProperty({ nullable: true, type: String })
  quartier!: string | null;

  @ApiProperty({ nullable: true, type: String })
  ville!: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone2!: string | null;

  @ApiProperty({ nullable: true, type: String })
  whatsapp!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Réservé à l’administrateur.',
  })
  email!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Le vendeur ne le reçoit que si le reçu l’affiche.',
  })
  rccm!: string | null;

  @ApiProperty({ nullable: true, type: String })
  nif!: string | null;

  @ApiProperty({ nullable: true, type: String })
  logoUrl!: string | null;

  @ApiProperty()
  plafondRemisePct!: number;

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

  @ApiProperty({ enum: RECEIPT_WIDTHS_MM })
  recuLargeurMm!: number;

  @ApiProperty({ nullable: true, type: String })
  messageRecu!: string | null;

  @ApiProperty({ enum: PaymentMethod, isArray: true })
  moyensPaiement!: PaymentMethod[];

  @ApiProperty({ nullable: true, type: String })
  numeroMarchand!: string | null;
}
