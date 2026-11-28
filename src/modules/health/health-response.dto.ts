import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ enum: ['ok', 'degrade'] })
  status!: 'ok' | 'degrade';

  @ApiProperty({ description: 'La base Neon répond.' })
  database!: boolean;

  @ApiProperty({ example: '2026-11-23T10:42:05.000Z' })
  timestamp!: string;
}
