import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { MovementDto } from './dto/movement.dto';
import {
  CorrectionResultDto,
  CreateCorrectionDto,
  CreateExitDto,
} from './dto/operations.dto';
import { StockOperationsService } from './stock-operations.service';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock')
export class StockOperationsController {
  constructor(private readonly operations: StockOperationsService) {}

  @Post('exits')
  @RequirePermission('stock.adjust')
  @ApiCreatedResponse({
    type: MovementDto,
    description: 'Le mouvement SORTIE créé (quantité négative).',
  })
  @ApiNotFoundResponse({ description: 'Produit ou fournisseur introuvable.' })
  @ApiUnprocessableEntityResponse({
    description:
      'REASON_INVALID : « Autre » sans précision, ou fournisseur hors retour. DECIMAL_NOT_ALLOWED : l’unité se compte en entiers (`details.unit`).',
  })
  exit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateExitDto,
  ): Promise<MovementDto> {
    return this.operations.exit(user, dto);
  }

  @Post('corrections')
  @RequirePermission('stock.adjust')
  @ApiCreatedResponse({
    type: CorrectionResultDto,
    description:
      'L’écart (compté − stock du moment) et le mouvement CORRECTION ; aucun mouvement si le comptage égale le stock.',
  })
  @ApiNotFoundResponse({ description: 'Produit introuvable.' })
  @ApiUnprocessableEntityResponse({
    description:
      'REASON_INVALID : « Autre » sans précision. DECIMAL_NOT_ALLOWED : l’unité se compte en entiers (`details.unit`).',
  })
  correct(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCorrectionDto,
  ): Promise<CorrectionResultDto> {
    return this.operations.correct(user, dto);
  }
}
