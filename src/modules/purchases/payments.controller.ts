import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { CreatePaymentDto, SupplierPaymentResultDto } from './dto/payment.dto';
import { PurchaseDetailDto } from './dto/purchase.dto';
import { PaymentsService } from './payments.service';

const EXCEEDS =
  'PAYMENT_EXCEEDS_DEBT : le paiement dépasse le reste dû (`details.resteDu`).';

@ApiTags('purchases')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('purchases/:id/payments')
  @HttpCode(200)
  @RequirePermission('suppliers.manage')
  @ApiOkResponse({
    type: PurchaseDetailDto,
    description:
      'Enregistre un paiement sur cet achat ; rend l’achat avec son reste dû à jour.',
  })
  @ApiNotFoundResponse({ description: 'Achat introuvable.' })
  @ApiUnprocessableEntityResponse({ description: EXCEEDS })
  payPurchase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentDto,
  ): Promise<PurchaseDetailDto> {
    return this.payments.payPurchase(user, id, dto);
  }

  @Post('suppliers/:id/payments')
  @HttpCode(200)
  @RequirePermission('suppliers.manage')
  @ApiOkResponse({
    type: SupplierPaymentResultDto,
    description:
      'Enregistre un paiement au fournisseur, réparti sur ses achats non soldés (les plus anciens d’abord) ; rend le fournisseur avec sa dette à jour.',
  })
  @ApiNotFoundResponse({ description: 'Fournisseur introuvable.' })
  @ApiUnprocessableEntityResponse({ description: EXCEEDS })
  paySupplier(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePaymentDto,
  ): Promise<SupplierPaymentResultDto> {
    return this.payments.paySupplier(user, id, dto);
  }
}
