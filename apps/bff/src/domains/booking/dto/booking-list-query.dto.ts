import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsDateString, IsEnum, IsIn, IsNumber, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { BookingRequestStatus } from '../entities/booking-request.entity';

/** Plain groups the apps show instead of raw statuses. */
export const BOOKING_GROUPS = {
  upcoming: [
    BookingRequestStatus.PENDING,
    BookingRequestStatus.ACCEPTED,
    BookingRequestStatus.IN_PROGRESS,
  ],
  past: [
    BookingRequestStatus.COMPLETED,
    BookingRequestStatus.PAYMENT_RELEASED,
    BookingRequestStatus.DISPUTED,
    BookingRequestStatus.NO_SHOW,
  ],
  cancelled: [BookingRequestStatus.CANCELLED, BookingRequestStatus.DECLINED],
} as const satisfies Record<string, readonly BookingRequestStatus[]>;

export type BookingGroup = keyof typeof BOOKING_GROUPS;
export const BOOKING_GROUP_NAMES = Object.keys(BOOKING_GROUPS) as BookingGroup[];

export class BookingListQueryDto {
  @ApiPropertyOptional({ enum: ['visit'], description: 'Prioritize active and upcoming customer visits before pagination.' })
  @IsOptional()
  @IsIn(['visit'])
  order?: 'visit';

  @ApiPropertyOptional({
    description:
      'Filter by group of statuses. When set, the response also carries `groupCounts` for all groups.',
    enum: BOOKING_GROUP_NAMES,
  })
  @IsOptional()
  @IsIn(BOOKING_GROUP_NAMES)
  group?: BookingGroup;

  @ApiPropertyOptional({ description: 'Filter by status', enum: BookingRequestStatus })
  @IsOptional()
  @IsEnum(BookingRequestStatus)
  status?: BookingRequestStatus;

  @ApiPropertyOptional({ description: 'Filter by role (customer or welper)', enum: ['customer', 'welper'] })
  @IsOptional()
  @IsString()
  role?: 'customer' | 'welper';

  @ApiPropertyOptional({ description: 'Filter bookings from this date (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @ApiPropertyOptional({ description: 'Filter bookings until this date (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  dateTo?: string;

  @ApiPropertyOptional({ description: 'Page number (default 1)', default: 1 })
  @IsOptional()
  @Transform(({ value }) => (value !== undefined && value !== '' ? parseInt(value, 10) : undefined))
  @IsNumber()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page (default 20)', default: 20 })
  @IsOptional()
  @Transform(({ value }) => (value !== undefined && value !== '' ? parseInt(value, 10) : undefined))
  @IsNumber()
  @Min(1)
  limit?: number;
}
