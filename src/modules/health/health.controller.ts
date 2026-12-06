import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { HealthResponseDto } from './health-response.dto';
import { HealthService } from './health.service';

/** Sonde de disponibilité : `GET /api/health`, hors versionnage. */
@ApiTags('health')
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Public()
  @SkipThrottle()
  @Get()
  @ApiOkResponse({ type: HealthResponseDto })
  check(): Promise<HealthResponseDto> {
    return this.health.check();
  }

  /**
   * Sonde sans base de données : sert à garder l'API éveillée sans réveiller Neon
   * (la base se met en veille toute seule, ce qui économise ses heures gratuites).
   */
  @Public()
  @SkipThrottle()
  @Get('live')
  @ApiOkResponse({ description: 'L’API répond.' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
