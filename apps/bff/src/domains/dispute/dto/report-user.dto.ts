import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export const USER_REPORT_CATEGORY = 'user_report';

export const USER_REPORT_REASONS = ['harassment', 'inappropriate', 'fraud', 'safety', 'other'] as const;
export type UserReportReason = (typeof USER_REPORT_REASONS)[number];

/** Shown to admins in the ticket subject. */
export const USER_REPORT_REASON_LABELS: Record<UserReportReason, string> = {
  harassment: 'Harassment or abuse',
  inappropriate: 'Inappropriate content',
  fraud: 'Fraud or payment outside Welpco',
  safety: 'Safety concern',
  other: 'Other',
};

export class ReportUserDto {
  @ApiProperty({ enum: USER_REPORT_REASONS })
  @IsIn(USER_REPORT_REASONS)
  reason!: UserReportReason;

  @ApiPropertyOptional({ description: 'What happened', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  details?: string;

  @ApiPropertyOptional({ description: 'The booking the report is about; must be between the two people' })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @ApiPropertyOptional({ description: 'Also block the person' })
  @IsOptional()
  @IsBoolean()
  alsoBlock?: boolean;
}
