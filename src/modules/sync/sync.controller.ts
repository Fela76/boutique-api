import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { PullDto, PullQueryDto } from './dto/pull.dto';
import { PushDto, PushResponseDto } from './dto/sync.dto';
import { SyncPullService } from './sync-pull.service';
import { SyncService } from './sync.service';

@ApiTags('sync')
@ApiBearerAuth()
@Controller('sync')
export class SyncController {
  constructor(
    private readonly sync: SyncService,
    private readonly pulling: SyncPullService,
  ) {}

  @Get('pull')
  @RequirePermission('sync.push')
  @ApiOkResponse({
    type: PullDto,
    description:
      'Ce qui a changé depuis le curseur (produits, conditionnements, catégories, unités, clients, stock, réglages), par pages de 500. Le prix d’achat et le coût de revient n’arrivent qu’avec `products.read-cost` (SYN-04). Rappeler avec le nouveau curseur tant que `hasMore` est vrai.',
  })
  @ApiBadRequestResponse({ description: 'Curseur mal formé.' })
  pull(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PullQueryDto,
  ): Promise<PullDto> {
    return this.pulling.pull(user, query);
  }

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
