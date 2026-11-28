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
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { DevicesService } from './devices.service';
import {
  CreateDeviceDto,
  DeviceResponseDto,
  UpdateDeviceDto,
} from './dto/device.dto';

@ApiTags('devices')
@ApiBearerAuth()
@RequirePermission('devices.manage')
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @ApiOkResponse({ type: DeviceResponseDto, isArray: true })
  list(@CurrentUser() user: AuthenticatedUser): Promise<DeviceResponseDto[]> {
    return this.devices.list(user);
  }

  @Post()
  @ApiCreatedResponse({ type: DeviceResponseDto })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devices.create(user, dto);
  }

  @Patch(':id')
  @ApiOkResponse({ type: DeviceResponseDto })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDeviceDto,
  ): Promise<DeviceResponseDto> {
    return this.devices.update(user, id, dto);
  }
}
