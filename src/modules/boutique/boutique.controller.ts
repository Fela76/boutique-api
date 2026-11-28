import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { BoutiqueService } from './boutique.service';
import { BoutiqueResponseDto, UpdateBoutiqueDto } from './dto/boutique.dto';

@ApiTags('boutique')
@ApiBearerAuth()
@Controller('boutique')
export class BoutiqueController {
  constructor(private readonly boutique: BoutiqueService) {}

  @Get()
  @RequirePermission('boutique.read')
  @ApiOkResponse({ type: BoutiqueResponseDto })
  get(@CurrentUser() user: AuthenticatedUser): Promise<BoutiqueResponseDto> {
    return this.boutique.get(user);
  }

  @Patch()
  @RequirePermission('boutique.write')
  @ApiOkResponse({ type: BoutiqueResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateBoutiqueDto,
  ): Promise<BoutiqueResponseDto> {
    return this.boutique.update(user, dto);
  }
}
