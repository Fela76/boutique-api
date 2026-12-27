import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOkResponse, ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import {
  FORGOT_LIMIT_PER_ACCOUNT_PER_HOUR,
  HOUR_MS,
  forgotAccountTracker,
} from '../../common/throttling/trackers';
import {
  ForgotPasswordDto,
  ForgotPasswordResponseDto,
  ResetLinkDto,
  ResetPasswordDto,
} from './dto/recovery.dto';
import {
  FORGOT_MESSAGE,
  PasswordRecoveryService,
} from './password-recovery.service';

/** Routes publiques : la personne a oublié son mot de passe, elle n'est pas connectée. */
@ApiTags('auth')
@Controller('auth')
export class PasswordRecoveryController {
  constructor(private readonly recovery: PasswordRecoveryService) {}

  /** Même réponse pour tout compte (inconnu, vendeur, sans e-mail, désactivé). 3 par heure et par compte. */
  @Public()
  @Throttle({
    default: {
      limit: FORGOT_LIMIT_PER_ACCOUNT_PER_HOUR,
      ttl: HOUR_MS,
      getTracker: forgotAccountTracker,
    },
  })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ForgotPasswordResponseDto })
  forgot(@Body() dto: ForgotPasswordDto): ForgotPasswordResponseDto {
    this.recovery.requestReset(dto.identifiant);
    return { message: FORGOT_MESSAGE };
  }

  @Public()
  @Post('reset-password/check')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'RESET_LINK_INVALID (410) si le lien ne vaut plus.',
  })
  async check(@Body() dto: ResetLinkDto): Promise<void> {
    await this.recovery.check(dto.jeton);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description:
      'RESET_LINK_INVALID (410) ; erreurs de champ pour le mot de passe.',
  })
  async reset(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.recovery.reset(dto);
  }
}
