import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class RefreshDto {
  @ApiProperty({ description: 'Jeton de renouvellement gardé par le proxy.' })
  @IsString()
  @Length(40, 200)
  refreshToken!: string;
}
