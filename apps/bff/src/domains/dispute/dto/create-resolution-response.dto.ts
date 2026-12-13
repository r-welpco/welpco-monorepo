import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StripeRefundOutcomeDto {
  @ApiProperty({
    enum: ['pending', 'succeeded', 'failed', 'partial', 'skipped', 'not_applicable'],
  })
  status!: 'pending' | 'succeeded' | 'failed' | 'partial' | 'skipped' | 'not_applicable';

  @ApiPropertyOptional({
    description: 'Number of Stripe refund API calls that completed successfully',
  })
  refundsCreated?: number;

  @ApiPropertyOptional()
  message?: string;
}

export class CreateResolutionResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  disputeId!: string;

  @ApiProperty()
  resolutionType!: string;

  @ApiPropertyOptional()
  notes?: string | null;

  @ApiPropertyOptional()
  refundAmount?: number | null;

  @ApiProperty()
  resolvedAt!: string;

  @ApiProperty({ description: 'Linked booking ID' })
  bookingId!: string;

  @ApiProperty({
    description:
      'New booking status after resolution. "in_progress" means no service receipt existed, so the welper can still submit it.',
    enum: ['completed', 'cancelled', 'disputed', 'in_progress'],
  })
  bookingStatus!: 'completed' | 'cancelled' | 'disputed' | 'in_progress';

  @ApiProperty({
    type: StripeRefundOutcomeDto,
    description: 'Stripe card refund outcome (dispute resolutions)',
  })
  stripeRefund!: StripeRefundOutcomeDto;

  @ApiPropertyOptional()
  workflowStatus?: string;

  @ApiPropertyOptional()
  stripeDashboardActions?: Array<Record<string, unknown>>;
}
