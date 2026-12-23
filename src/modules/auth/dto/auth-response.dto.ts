import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  PERMISSIONS,
  type PermissionKey,
} from '../../../common/access/permission-catalog';

export class SessionUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty()
  identifiant!: string;

  @ApiProperty({ nullable: true, type: String })
  telephone!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Photo de profil ; null = initiales.',
  })
  photoUrl!: string | null;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty({ format: 'uuid' })
  boutiqueId!: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  deviceId!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'A1',
    description:
      "Code de l'appareil : préfixe des numéros de reçu (A1-000042). Vide tant que l'appareil n'est pas relié.",
  })
  deviceCode!: string | null;

  @ApiProperty({ description: 'Mot de passe provisoire à changer.' })
  mustChangePassword!: boolean;

  @ApiProperty({ enum: Object.keys(PERMISSIONS), isArray: true })
  permissions!: readonly PermissionKey[];
}

/**
 * Réponse de connexion et de renouvellement. Elle n'est lue que par le proxy
 * Next.js, qui range les jetons dans des cookies `httpOnly` : le navigateur ne
 * reçoit jamais `accessToken` ni `refreshToken`.
 */
export class AuthResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ example: 900 })
  accessTokenExpiresIn!: number;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ example: '2026-12-23T10:42:05.000Z' })
  refreshTokenExpiresAt!: string;

  @ApiProperty({ type: SessionUserDto })
  user!: SessionUserDto;
}

/** Réponse de « rattacher cet appareil » : seul le jeton d'accès change (la session reste la même). */
export class AttachDeviceResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ example: 900 })
  accessTokenExpiresIn!: number;

  @ApiProperty({ type: SessionUserDto })
  user!: SessionUserDto;
}
