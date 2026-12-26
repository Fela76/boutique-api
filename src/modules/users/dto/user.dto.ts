import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  PersonName,
  Identifiant,
  NewPassword,
  SearchText,
} from '../../../common/validation';

export class CreateUserDto {
  @ApiProperty({ example: 'Mamadou Diallo' })
  @PersonName()
  nom!: string;

  @ApiProperty({ example: '622000001', description: 'Souvent le téléphone.' })
  @Identifiant()
  identifiant!: string;

  @ApiProperty({
    minLength: 6,
    description: 'Mot de passe provisoire, à changer à la première connexion.',
  })
  @NewPassword({ loginField: 'identifiant' })
  motDePasseProvisoire!: string;

  @ApiProperty({ enum: Role })
  @IsEnum(Role)
  role!: Role;
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @PersonName({ optional: true })
  nom?: string;

  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ description: 'Désactiver ferme toutes ses sessions.' })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class ResetPasswordDto {
  @ApiProperty({ minLength: 6 })
  @NewPassword()
  motDePasseProvisoire!: string;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Recherche sur le nom ou l’identifiant.',
  })
  @SearchText()
  search?: string;
}

/** Forme exacte renvoyée : jamais le hash du mot de passe. */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty()
  identifiant!: string;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty()
  actif!: boolean;

  @ApiProperty()
  doitChangerMdp!: boolean;

  @ApiProperty()
  createdAt!: string;
}
