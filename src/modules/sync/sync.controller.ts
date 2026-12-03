import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { PushDto, PushResponseDto } from './dto/sync.dto';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('push')
  @HttpCode(200)
  @RequirePermission('sync.push')
  @ApiOkResponse({
    type: PushResponseDto,
    description:
      'Applique jusqu’à 100 opérations dans l’ordre. Chaque opération reçoit son résultat ; une opération déjà reçue renvoie le même résultat sans être refaite (SYN-02).',
  })
  @ApiBadRequestResponse({
    description: 'Enveloppe mal formée (pas de liste, trop d’opérations).',
  })
  push(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PushDto,
  ): Promise<PushResponseDto> {
    return this.sync.push(user, dto);
  }
}
