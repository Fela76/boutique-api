import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class UpdateBoutiqueDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(2, 80)
  nom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 200)
  adresse?: string;

  @ApiPropertyOptional({ example: '+224 622 00 00 00' })
  @IsOptional()
  @IsString()
  @Length(0, 30)
  telephone?: string;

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
}

export class BoutiqueResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ nullable: true, type: String })
  adresse!: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty({ nullable: true, type: String })
  logoUrl!: string | null;

  @ApiProperty()
  plafondRemisePct!: number;
}
