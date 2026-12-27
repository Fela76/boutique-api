import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { Throttle } from '@nestjs/throttler';
import { AuthEmailService } from './auth-email.service';
import { AuthProfileService } from './auth-profile.service';
import { SessionUserDto } from './dto/auth-response.dto';
import { RecoveryEmailDto, SetEmailDto, VerifyEmailDto } from './dto/email.dto';
import {
  ChangeIdentifiantDto,
  MySessionDto,
  UpdateProfileDto,
} from './dto/profile.dto';

/** Mon profil : chacun modifie le sien, quel que soit son rôle. */
@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth/me')
export class ProfileController {
  constructor(
    private readonly profile: AuthProfileService,
    private readonly recoveryEmail: AuthEmailService,
  ) {}

  @Patch()
  @ApiOkResponse({
    type: SessionUserDto,
    description: 'IMAGE_INVALID, IMAGE_TOO_LARGE (details.maxKo).',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<SessionUserDto> {
    return this.profile.update(user, dto);
  }

  @Post('identifiant')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: SessionUserDto,
    description:
      'WRONG_PASSWORD (403) ou IDENTIFIANT_ALREADY_USED (409). La prochaine connexion se fait avec le nouvel identifiant.',
  })
  changeIdentifiant(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeIdentifiantDto,
  ): Promise<SessionUserDto> {
    return this.profile.changeIdentifiant(user, dto);
  }

  @Get('email')
  @ApiOkResponse({
    type: RecoveryEmailDto,
    description: 'EMAIL_NOT_ALLOWED (403) pour un vendeur.',
  })
  email(@CurrentUser() user: AuthenticatedUser): Promise<RecoveryEmailDto> {
    return this.recoveryEmail.state(user);
  }

  /** Envoie un code à 6 chiffres à la nouvelle adresse (valable 10 minutes) ; 5 demandes par heure. */
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @Post('email')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: RecoveryEmailDto,
    description:
      'WRONG_PASSWORD (403), EMAIL_NOT_ALLOWED (403), EMAIL_ALREADY_USED (409), MAIL_UNAVAILABLE (502).',
  })
  setEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SetEmailDto,
  ): Promise<RecoveryEmailDto> {
    return this.recoveryEmail.request(user, dto);
  }

  @Post('email/verification')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: RecoveryEmailDto,
    description:
      'EMAIL_CODE_INVALID (400, details.restants), EMAIL_CODE_EXPIRED (410), EMAIL_CODE_TOO_MANY (429), EMAIL_ALREADY_USED (409).',
  })
  verifyEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerifyEmailDto,
  ): Promise<RecoveryEmailDto> {
    return this.recoveryEmail.verify(user, dto);
  }

  @Get('appareils')
  @ApiOkResponse({ type: MySessionDto, isArray: true })
  sessions(@CurrentUser() user: AuthenticatedUser): Promise<MySessionDto[]> {
    return this.profile.sessions(user);
  }

  @Delete('appareils')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description:
      'Ferme toutes mes autres connexions (téléphones, navigateurs) ; celle-ci reste ouverte.',
  })
  signOutOthers(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.profile.signOutOthers(user);
  }
}
