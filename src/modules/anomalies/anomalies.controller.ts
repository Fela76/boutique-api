import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import { AnomaliesService } from './anomalies.service';
import {
  AnomaliesSummaryDto,
  AnomalyDto,
  ListAnomaliesQueryDto,
  ResolveAnomalyDto,
} from './dto/anomaly.dto';

@ApiTags('anomalies')
@ApiBearerAuth()
@Controller('anomalies')
export class AnomaliesController {
  constructor(private readonly anomalies: AnomaliesService) {}

  @Get()
  @RequirePermission('anomalies.manage')
  @ApiOkResponse({
    type: AnomalyDto,
    isArray: true,
    description:
      'Les ventes « à vérifier » (OFF-03), la plus récente d’abord, avec leur raison, la vente et le stock actuel de ses produits.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAnomaliesQueryDto,
  ): Promise<PaginatedResult<AnomalyDto>> {
    return this.anomalies.list(user, query);
  }

  /** Déclarée avant `:id` : sinon « summary » serait lu comme un identifiant. */
  @Get('summary')
  @RequirePermission('anomalies.manage')
  @ApiOkResponse({
    type: AnomaliesSummaryDto,
    description: 'Combien de ventes sont à vérifier (pastille de l’accueil).',
  })
  summary(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AnomaliesSummaryDto> {
    return this.anomalies.summary(user);
  }

  @Get(':id')
  @RequirePermission('anomalies.manage')
  @ApiOkResponse({ type: AnomalyDto })
  @ApiNotFoundResponse({ description: 'Anomalie introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AnomalyDto> {
    return this.anomalies.get(user, id);
  }

  @Post(':id/resolve')
  @RequirePermission('anomalies.manage')
  @ApiCreatedResponse({
    type: AnomalyDto,
    description:
      'Traite l’anomalie : ACCEPTER (vérifiée), CORRIGER_STOCK (recompte un produit de la vente) ou ANNULER_VENTE. Rien n’est supprimé.',
  })
  @ApiBadRequestResponse({
    description: 'Produit ou quantité manquants, produit hors de la vente.',
  })
  @ApiNotFoundResponse({ description: 'Anomalie introuvable.' })
  @ApiConflictResponse({
    description:
      'ANOMALY_ALREADY_RESOLVED : déjà traitée. SALE_ALREADY_CANCELLED : la vente est déjà annulée.',
  })
  resolve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveAnomalyDto,
  ): Promise<AnomalyDto> {
    return this.anomalies.resolve(user, id, dto);
  }
}
