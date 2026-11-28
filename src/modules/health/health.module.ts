import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { HEALTH_REPOSITORY } from './repositories/health-repository.interface';
import { PrismaHealthRepository } from './repositories/prisma-health.repository';

@Module({
  controllers: [HealthController],
  providers: [
    HealthService,
    { provide: HEALTH_REPOSITORY, useClass: PrismaHealthRepository },
  ],
})
export class HealthModule {}
