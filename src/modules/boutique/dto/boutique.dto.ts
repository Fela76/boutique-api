import { IsString, Length } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, ProfilBoutique } from '@prisma/client';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
} from 'class-validator';
import {
  CommercialName,
  LongText,
  Phone,
  Percent,
  Email,
  LegalId,
} from '../../../common/validation';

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
  @CommercialName({ optional: true })
  nom?: string;

  @ApiPropertyOptional({ description: 'Facultatif ; vide = aucun.' })
  @LongText({ optional: true, empty: 'allow', max: 120 })
  slogan?: string;

  @ApiPropertyOptional()
  @LongText({ optional: true, empty: 'allow' })
  adresse?: string;

  @ApiPropertyOptional()
  @LongText({ optional: true, empty: 'allow', max: 120 })
  quartier?: string;

  @ApiPropertyOptional()
  @LongText({ optional: true, empty: 'allow', max: 120 })
  ville?: string;

  @ApiPropertyOptional({ example: '+224 622 00 00 00' })
  @Phone({ optional: true, empty: 'allow' })
  telephone?: string;

  @ApiPropertyOptional()
  @Phone({ optional: true, empty: 'allow' })
  telephone2?: string;

  @ApiPropertyOptional()
  @Phone({ optional: true, empty: 'allow' })
  whatsapp?: string;

  @ApiPropertyOptional()
  @Email({ optional: true, empty: 'allow' })
  email?: string;

  @ApiPropertyOptional({ description: 'Registre du commerce (facultatif).' })
  @LegalId({ optional: true, empty: 'allow' })
  rccm?: string;

  @ApiPropertyOptional({ description: 'Numéro d’identification fiscale.' })
  @LegalId({ optional: true, empty: 'allow' })
  nif?: string;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    description: 'Remise maximale autorisée au vendeur, en % (RG-04).',
  })
  @IsInt()
  @Percent({ optional: true })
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
  @LongText({ optional: true, empty: 'allow', multiline: true })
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
  @Phone({ optional: true, empty: 'allow' })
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

  @ApiProperty({
    enum: ProfilBoutique,
    enumName: 'ProfilBoutique',
    description:
      'Profil de départ (unités, catégories, suggestions de noms). Non modifiable depuis l’interface en V1.',
  })
  profil!: ProfilBoutique;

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
