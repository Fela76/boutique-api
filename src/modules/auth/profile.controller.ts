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
import { AuthProfileService } from './auth-profile.service';
import { SessionUserDto } from './dto/auth-response.dto';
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
  constructor(private readonly profile: AuthProfileService) {}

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
