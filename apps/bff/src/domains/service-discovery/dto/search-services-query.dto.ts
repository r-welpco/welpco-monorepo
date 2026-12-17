import { IsOptional, IsString, IsInt, IsNumber, IsBoolean, Min, Max, IsIn, MaxLength, Matches } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { parseQueryBoolean } from '../../../common/dto/parse-query-boolean';

function optionalNumberTransform({ value }: { value: unknown }) {
  if (value === '' || value === null || value === undefined) return undefined;
  return value;
}

export class SearchServicesQueryDto {
  @ApiPropertyOptional({ description: 'Text search (name, bio, service description)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Category ID or comma-separated sibling service IDs' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Country code for postal disambiguation only (e.g. CA). Not used for filtering.' })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  @ApiPropertyOptional({ description: 'Postal/ZIP code to search near (resolved to lat/lng via geocode)' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  postalCode?: string;

  @ApiPropertyOptional({ description: 'Search center latitude for radius filter (-90 to 90)' })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ description: 'Search center longitude for radius filter (-180 to 180)' })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ description: 'Deprecated: Matching uses welper service area (welper radius). Ignored when postalCode or lat/lng provided.' })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  radiusKm?: number;

  @ApiPropertyOptional({ description: 'Minimum hourly rate filter' })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Maximum hourly rate filter' })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Minimum rating filter (0-5)' })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(5)
  minRating?: number;

  @ApiPropertyOptional({
    description: 'When true, return only Welpers whose background check status is Passed.',
  })
  @IsOptional()
  @Transform(({ value }) => parseQueryBoolean(value))
  @IsBoolean()
  verifiedOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Only Welpers who work on this date (YYYY-MM-DD) and have not blocked it.',
    example: '2026-12-14',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;

  @ApiPropertyOptional({
    description: 'With date and endTime: only Welpers free for the whole window (HH:mm).',
    example: '09:00',
  })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'startTime must be in HH:mm format' })
  startTime?: string;

  @ApiPropertyOptional({ description: 'End of the window (HH:mm). Requires date and startTime.', example: '12:00' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'endTime must be in HH:mm format' })
  endTime?: string;

  @ApiPropertyOptional({ description: 'Page number (1-based)', default: 1 })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 20 })
  @IsOptional()
  @Transform(optionalNumberTransform)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Sort order', enum: ['relevance', 'price', 'distance'] })
  @IsOptional()
  @IsIn(['relevance', 'price', 'distance'])
  sort?: 'relevance' | 'price' | 'distance' = 'relevance';
}
