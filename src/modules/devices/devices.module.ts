import { Module } from '@nestjs/common';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';
import { DEVICES_REPOSITORY } from './repositories/devices-repository.interface';
import { PrismaDevicesRepository } from './repositories/prisma-devices.repository';

@Module({
  controllers: [DevicesController],
  providers: [
    DevicesService,
    { provide: DEVICES_REPOSITORY, useClass: PrismaDevicesRepository },
  ],
})
export class DevicesModule {}
