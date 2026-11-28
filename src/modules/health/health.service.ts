import { Inject, Injectable } from '@nestjs/common';
import type { HealthResponseDto } from './health-response.dto';
import {
  HEALTH_REPOSITORY,
  type IHealthRepository,
} from './repositories/health-repository.interface';

@Injectable()
export class HealthService {
  constructor(
    @Inject(HEALTH_REPOSITORY) private readonly repository: IHealthRepository,
  ) {}

  async check(): Promise<HealthResponseDto> {
    const database = await this.repository.ping();
    return {
      status: database ? 'ok' : 'degrade',
      database,
      timestamp: new Date().toISOString(),
    };
  }
}
