import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateBookingRequestDto } from './create-booking-request.dto';
import { SERIES_MAX_VISITS } from '../booking-series-schedule';

/** A booking request that repeats. The booking fields describe the first visit. */
export class CreateBookingSeriesDto extends CreateBookingRequestDto {
  /** 1 = every week, 2 = every two weeks. */
  @Type(() => Number)
  @IsIn([1, 2])
  intervalWeeks!: number;

  /** Last day a visit may fall on. Leave out, with maxVisits, to repeat until stopped. */
  @IsOptional()
  @IsDateString()
  endDate?: string;

  /** Number of visits, the first included. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Max(SERIES_MAX_VISITS)
  maxVisits?: number;
}

export class AcceptBookingSeriesDto {
  /** Dates of the series the Welper cannot do. The first visit cannot be left out. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsDateString({}, { each: true })
  excludedDates?: string[];
}

export class StopBookingSeriesDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export type BookingSeriesVisitState =
  | 'requested'
  | 'planned'
  | 'conflict'
  | 'excluded'
  | 'skipped'
  | 'booked'
  | 'cancelled'
  | 'done';

export interface BookingSeriesVisitDto {
  date: string;
  state: BookingSeriesVisitState;
  originalDate?: string;
  startTime?: string;
  endTime?: string;
  bookingId?: string;
}

export interface BookingSeriesResponseDto {
  id: string;
  status: 'pending' | 'active' | 'ended' | 'declined';
  customerId: string;
  welperId: string;
  firstBookingId: string | null;
  intervalWeeks: number;
  startDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  endDate: string | null;
  maxVisits: number | null;
  endedBy: string | null;
  endReason: string | null;
  /** The customer confirms the series again by this date. */
  confirmBy: string;
  needsConfirmation: boolean;
  visits: BookingSeriesVisitDto[];
  canAccept: boolean;
  canStop: boolean;
  canConfirm: boolean;
  /** Set by a stop request: visits too close to cancel free of charge, left in place. */
  keptBookingIds?: string[];
}
