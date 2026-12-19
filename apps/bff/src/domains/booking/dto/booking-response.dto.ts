import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { PromoSnapshot } from '../../promotions/promo-pricing';
import { ServiceReceiptDto } from './service-receipt-summary.dto';

export class BookingResponseDto {
  reschedules?: import('../entities/booking-reschedule.entity').BookingReschedule[];
  @ApiPropertyOptional() promo?: PromoSnapshot | null;
  @ApiProperty() id!: string;
  @ApiProperty() customerId!: string;
  @ApiProperty() welperId!: string;
  @ApiProperty() serviceOfferingId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() answers!: Record<string, string | number | boolean>;

  @ApiPropertyOptional() scheduledDate!: string | null;
  @ApiPropertyOptional() scheduledStartTime!: string | null;
  @ApiPropertyOptional() scheduledEndTime!: string | null;
  @ApiPropertyOptional() durationMinutes!: number | null;
  @ApiPropertyOptional() timezoneName?: string | null;

  @ApiPropertyOptional() hourlyRate!: number | null;
  @ApiPropertyOptional() totalPrice!: number | null;
  @ApiPropertyOptional({ description: 'Customer receipt total on booking lists, in cents' })
  receiptTotalCents?: number;

  @ApiPropertyOptional({
    description: 'Welper pre-tax service earnings in cents (from receipt subtotal share)',
  })
  welperEarningsCents?: number | null;

  @ApiPropertyOptional({
    description:
      'What the welper would earn before tax for the booked hours at the booked rate, in cents. An estimate until the receipt is confirmed.',
  })
  welperEstimatedEarningsCents?: number | null;

  @ApiPropertyOptional() address!: Record<string, string> | null;
  @ApiPropertyOptional() notes!: string | null;

  @ApiPropertyOptional() cancellationReason!: string | null;
  @ApiPropertyOptional() cancelledBy?: string | null;
  @ApiPropertyOptional() requestExpiresAt?: string | null;
  @ApiPropertyOptional() cancellationSource?: string | null;
  @ApiPropertyOptional() cancellationFeeCents?: number;
  @ApiPropertyOptional() declineReason!: string | null;

  @ApiPropertyOptional() acceptedAt!: Date | null;
  @ApiPropertyOptional({ description: 'Recurring series this visit belongs to' })
  seriesId?: string | null;
  @ApiPropertyOptional({ description: 'First time the Welper opened the request' })
  welperSeenAt?: Date | null;
  @ApiPropertyOptional() declinedAt!: Date | null;
  @ApiPropertyOptional() cancelledAt!: Date | null;
  @ApiPropertyOptional() checkedInAt!: Date | null;
  @ApiPropertyOptional() checkedOutAt!: Date | null;
  @ApiPropertyOptional() completedAt!: Date | null;

  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;

  /** Valid next statuses for the current user */
  @ApiPropertyOptional({ type: [String] })
  availableActions?: string[];

  @ApiPropertyOptional({
    description: 'Earliest time the Welper may check in, as an ISO timestamp',
  })
  checkInAvailableAt?: string | null;

  @ApiPropertyOptional()
  refundSummary?: { capturedCents: number; refundedCents: number; netPaidCents: number; currency: string };

  @ApiPropertyOptional()
  paymentPhase?:
    | 'none'
    | 'scheduled'
    | 'pending'
    | 'requires_action'
    | 'authorized'
    | 'captured'
    | 'canceled'
    | 'failed';

  @ApiPropertyOptional()
  captureEligibleAt?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationStatus?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationDueAt?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationDeadlineAt?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationExpiresAt?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationRiskCode?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationLastAttemptAt?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationAttemptCount?: number;

  @ApiPropertyOptional()
  paymentAuthorizationFailureCode?: string | null;

  @ApiPropertyOptional()
  paymentAuthorizationFailureMessage?: string | null;

  @ApiPropertyOptional({ description: 'Admin-only Stripe PaymentIntent id' })
  stripePaymentIntentId?: string | null;

  @ApiPropertyOptional({ description: 'Admin-only Stripe Dashboard payment link' })
  stripeDashboardUrl?: string | null;

  @ApiPropertyOptional({ description: 'Admin-only Stripe Charge id' })
  stripeChargeId?: string | null;

  @ApiPropertyOptional({ description: 'Admin-only card brand for the active hold' })
  paymentCardBrand?: string | null;

  @ApiPropertyOptional({ description: 'Admin-only payment capture reason' })
  paymentCaptureReason?: string | null;

  @ApiPropertyOptional({ description: 'Present when SCA / confirm is required' })
  paymentClientSecret?: string | null;

  @ApiPropertyOptional({ type: ServiceReceiptDto })
  serviceReceipt?: ServiceReceiptDto | null;

  @ApiPropertyOptional({ description: 'Customer first name for booking detail display' })
  customerFirstName?: string | null;

  @ApiPropertyOptional({ description: 'Customer profile photo URL for booking detail display' })
  customerPhotoUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Welper public display name (first name + last initial, same rule as search and the public profile). Null when the welper has no profile. Set on GET /bookings and GET /bookings/:id.',
    example: 'Jane D.',
  })
  welperDisplayName?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Welper profile photo URL, or null. Set on GET /bookings and GET /bookings/:id.',
  })
  welperPhotoUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'English label of the booked offering\'s category. "Parent · Subcategory" when the offering\'s category is a subcategory, or when the offering lists exactly one subcategory; otherwise the category name. Null when the offering or category is unknown. Set on GET /bookings and GET /bookings/:id.',
    example: 'Care · Babysitter',
  })
  offeringLabel?: string | null;

  @ApiPropertyOptional({
    description:
      'Last moment a participant can file a problem report after completion. Null while service is in progress.',
  })
  disputeReportDeadlineAt?: string | null;
}
