import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { PurchaseDetailDto } from './dto/purchase.dto';
import { CreateReceptionDto } from './dto/reception.dto';
import { ReceptionsService } from './receptions.service';

@ApiTags('purchases')
@ApiBearerAuth()
@Controller('purchases')
export class ReceptionsController {
  constructor(private readonly receptions: ReceptionsService) {}

  @Post(':id/receptions')
  @HttpCode(200)
  @RequirePermission('purchases.manage')
  @ApiOkResponse({
    type: PurchaseDetailDto,
    description:
      'Reçoit tout ou partie de la marchandise : le stock augmente de ce qui est reçu, les frais sont répartis sur les lignes au prorata de leur valeur, le coût de revient des produits est mis à jour. Rend l’achat avec son état de réception.',
  })
  @ApiNotFoundResponse({ description: 'Achat introuvable.' })
  @ApiBadRequestResponse({
    description: 'Ligne étrangère à l’achat, ou répétée.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'RECEPTION_EXCEEDS_ORDERED : plus que ce qui reste à recevoir (`details.restant`). DECIMAL_NOT_ALLOWED : l’unité se compte en entiers (`details.unit`).',
  })
  receive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReceptionDto,
  ): Promise<PurchaseDetailDto> {
    return this.receptions.receive(user, id, dto);
  }
}
