import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { WelperEarningStatus } from '../welper-earnings';

export class WelperEarningsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class WelperEarningItemDto {
  @ApiProperty() bookingId!: string;
  @ApiProperty({ nullable: true, description: 'English offering label, e.g. "Care · Babysitter"' })
  offeringLabel!: string | null;
  @ApiProperty({ nullable: true, description: 'Job date (YYYY-MM-DD)' })
  scheduledDate!: string | null;
  @ApiProperty({ description: 'What the Welper receives for this job, after refunds' })
  netCents!: number;
  @ApiProperty({ description: 'Earned before refunds' })
  grossCents!: number;
  @ApiProperty() refundCents!: number;
  @ApiProperty({ enum: ['paid', 'scheduled', 'pending', 'delayed', 'on_hold'] })
  status!: WelperEarningStatus;
  @ApiProperty({ description: 'When the customer payment was released (ISO)' })
  releasedAt!: string;
  @ApiProperty({ nullable: true, description: 'When it was sent to the bank (ISO); null until paid' })
  paidAt!: string | null;
  @ApiProperty({ nullable: true, description: 'Expected payout date (YYYY-MM-DD) while not paid' })
  expectedPayoutDate!: string | null;
}

export class WelperEarningsSummaryDto {
  @ApiProperty() paidCents!: number;
  @ApiProperty() upcomingCents!: number;
  @ApiProperty() onHoldCents!: number;
  @ApiProperty({ nullable: true }) nextPayoutDate!: string | null;
  @ApiProperty() nextPayoutCents!: number;
}

export class WelperEarningsResponseDto {
  @ApiProperty({ example: 'CAD' }) currency!: string;
  @ApiProperty({ type: WelperEarningsSummaryDto }) summary!: WelperEarningsSummaryDto;
  @ApiProperty({ type: [WelperEarningItemDto] }) items!: WelperEarningItemDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}
