import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { CreateUnitDto, UnitResponseDto, UpdateUnitDto } from './dto/unit.dto';
import { UnitsService } from './units.service';

@ApiTags('units')
@ApiBearerAuth()
@Controller('units')
export class UnitsController {
  constructor(private readonly units: UnitsService) {}

  @Get()
  @RequirePermission('units.read')
  @ApiOkResponse({
    type: UnitResponseDto,
    isArray: true,
    description: 'Toutes les unités, actives ou non, triées par nom.',
  })
  list(@CurrentUser() user: AuthenticatedUser): Promise<UnitResponseDto[]> {
    return this.units.list(user);
  }

  @Post()
  @RequirePermission('units.write')
  @ApiCreatedResponse({ type: UnitResponseDto })
  @ApiConflictResponse({
    description: 'NAME_ALREADY_USED : ce nom existe déjà.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUnitDto,
  ): Promise<UnitResponseDto> {
    return this.units.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission('units.write')
  @ApiOkResponse({ type: UnitResponseDto })
  @ApiConflictResponse({
    description: 'NAME_ALREADY_USED : ce nom existe déjà.',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUnitDto,
  ): Promise<UnitResponseDto> {
    return this.units.update(user, id, dto);
  }
}
