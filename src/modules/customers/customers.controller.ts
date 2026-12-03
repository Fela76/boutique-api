import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PaginatedResult } from '../../common/pagination/paginated-result';
import type { AuthenticatedUser } from '../../types/auth';
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  CreateCustomerPaymentDto,
  CustomerDetailDto,
  CustomerDto,
  CustomerPaymentResultDto,
  CustomersSummaryDto,
  ListCustomersQueryDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermission('customers.read')
  @ApiOkResponse({
    type: CustomerDto,
    isArray: true,
    description:
      'Liste paginée avec la dette de chacun (CLI-02). Recherche (nom, quartier, téléphone), filtre « avec dette », tri par nom ou par dette.',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCustomersQueryDto,
  ): Promise<PaginatedResult<CustomerDto>> {
    return this.customers.list(user, query);
  }

  /** Déclarée avant `:id` : sinon « summary » serait lu comme un identifiant. */
  @Get('summary')
  @RequirePermission('customers.read')
  @ApiOkResponse({
    type: CustomersSummaryDto,
    description:
      'Le total dû par tous les clients, et par combien d’entre eux.',
  })
  summary(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CustomersSummaryDto> {
    return this.customers.summary(user);
  }

  @Get(':id')
  @RequirePermission('customers.read')
  @ApiOkResponse({
    type: CustomerDetailDto,
    description: 'La fiche : dette, ventes récentes, remboursements (CLI-04).',
  })
  @ApiNotFoundResponse({ description: 'Client introuvable.' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomerDetailDto> {
    return this.customers.get(user, id);
  }

  @Post()
  @RequirePermission('customers.create')
  @ApiCreatedResponse({
    type: CustomerDto,
    description:
      'Crée le client (CLI-01), aussi pour un vendeur. `doublon` signale un autre client avec le même téléphone ; rejouer le même `id` renvoie le client sans le dupliquer.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCustomerDto,
  ): Promise<CustomerDto> {
    return this.customers.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission('customers.read')
  @ApiOkResponse({
    type: CustomerDto,
    description:
      'Modifie la fiche ou la désactive (`actif: false`). Une fiche ne se supprime jamais.',
  })
  @ApiNotFoundResponse({ description: 'Client introuvable.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ): Promise<CustomerDto> {
    return this.customers.update(user, id, dto);
  }

  @Post(':id/payments')
  @RequirePermission('customers.payments')
  @ApiCreatedResponse({
    type: CustomerPaymentResultDto,
    description:
      'Enregistre un remboursement de dette (CLI-03). Rejouer le même `id` ne l’enregistre pas deux fois.',
  })
  @ApiNotFoundResponse({ description: 'Client introuvable.' })
  @ApiUnprocessableEntityResponse({
    description:
      'PAYMENT_EXCEEDS_DEBT : au-dessus de la dette (`details.resteDu`, RG-19).',
  })
  pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateCustomerPaymentDto,
  ): Promise<CustomerPaymentResultDto> {
    return this.customers.pay(user, id, dto);
  }
}
