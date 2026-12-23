import { Module } from '@nestjs/common';
import { DeviceRegistryService } from './device-registry.service';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';
import { DEVICES_REPOSITORY } from './repositories/devices-repository.interface';
import { PrismaDevicesRepository } from './repositories/prisma-devices.repository';

@Module({
  controllers: [DevicesController],
  providers: [
    DevicesService,
    DeviceRegistryService,
    { provide: DEVICES_REPOSITORY, useClass: PrismaDevicesRepository },
  ],
  exports: [DeviceRegistryService],
})
export class DevicesModule {}
