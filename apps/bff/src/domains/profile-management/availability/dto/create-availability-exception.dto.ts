import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateAvailabilityExceptionDto {
  @ApiProperty({ description: 'Calendar ID (availability calendar belonging to the welper)' })
  @IsUUID()
  calendarId!: string;

  @ApiProperty({ description: 'Exception date (YYYY-MM-DD)' })
  @IsDateString()
  date!: string;

  @ApiProperty({ description: 'Optional end date for range (YYYY-MM-DD). If set, exception applies from date to endDate inclusive.', required: false })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({ required: false, example: '13:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime?: string;

  @ApiProperty({ required: false, example: '15:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime?: string;

  @ApiProperty({ description: 'Whether available on this date' })
  @IsBoolean()
  available!: boolean;

  @ApiProperty({ description: 'Optional reason', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
