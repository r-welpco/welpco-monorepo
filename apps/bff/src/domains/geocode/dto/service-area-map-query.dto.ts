import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { parseQueryBoolean } from '../../../common/dto/parse-query-boolean';

export class ServiceAreaMapQueryDto {
  @ApiProperty({ description: 'Latitude of the centre (-90 to 90)' })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ description: 'Longitude of the centre (-180 to 180)' })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiProperty({ description: 'Travel radius in kilometres' })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  radiusKm!: number;

  @ApiPropertyOptional({ description: 'Dark map colours' })
  @IsOptional()
  @Transform(({ value }) => parseQueryBoolean(value))
  @IsBoolean()
  dark?: boolean;
}

export class ServiceAreaMapDto {
  @ApiProperty({ description: 'PNG of the travel circle as a data URL' })
  image!: string;
}
