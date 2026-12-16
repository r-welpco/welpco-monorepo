import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsString, IsOptional, IsIn, IsInt, IsNumber, Matches, Min, ValidateIf } from 'class-validator';

const RESOLUTION_TYPES = [
  'refund',
  'partial_refund',
  'warning',
  'no_action',
  'closed',
] as const;

const BOOKING_OUTCOMES = ['completed', 'cancelled'] as const;

export class CreateResolutionDto {
  @ApiPropertyOptional({ description: 'Case revision seen by the operator' })
  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;

  @ApiPropertyOptional({ description: 'Booking status seen by the operator' })
  @IsOptional()
  @IsString()
  expectedBookingStatus?: string;

  @ApiProperty({ description: 'Resolution type', enum: RESOLUTION_TYPES })
  @IsString()
  @IsIn(RESOLUTION_TYPES)
  resolutionType!: (typeof RESOLUTION_TYPES)[number];

  @ApiPropertyOptional({ description: 'Private staff notes' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({
    description:
      'Required when resolutionType is partial_refund (major currency units, e.g. 12.50 CAD). Omit for other decisions.',
  })
  @ValidateIf((o: CreateResolutionDto) => o.resolutionType === 'partial_refund')
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  refundAmount?: number;

  @ApiPropertyOptional({ description: 'Refundable balance shown during refund review, in cents' })
  @ValidateIf((o: CreateResolutionDto) => o.resolutionType === 'refund' || o.resolutionType === 'partial_refund')
  @IsInt()
  @Min(1)
  expectedRefundableCents?: number;

  @ApiPropertyOptional({ description: 'Currency shown during refund review' })
  @ValidateIf((o: CreateResolutionDto) => o.resolutionType === 'refund' || o.resolutionType === 'partial_refund')
  @Matches(/^[A-Z]{3}$/)
  expectedCurrency?: string;

  @ApiPropertyOptional({
    description:
      'Booking status after resolution. Defaults to completed. Use cancelled to void the booking.',
    enum: BOOKING_OUTCOMES,
  })
  @IsOptional()
  @IsString()
  @IsIn(BOOKING_OUTCOMES)
  bookingOutcome?: (typeof BOOKING_OUTCOMES)[number];
}
