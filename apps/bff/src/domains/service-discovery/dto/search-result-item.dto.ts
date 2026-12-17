import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WeeklyAvailabilitySummaryDto } from '../../profile-management/availability/dto/weekly-availability-summary.dto';

export class SearchResultItemDto {
  @ApiProperty({ description: 'Welper user/profile ID' })
  welperId!: string;

  @ApiProperty({ description: 'Display name (first name + last initial for privacy)' })
  name!: string;

  @ApiProperty({ description: 'Short title (e.g. first category or "Welper")' })
  title!: string;

  @ApiProperty({ description: 'Location/service area summary (e.g. "Ontario, Canada")' })
  location!: string;

  @ApiProperty({ description: 'Minimum hourly rate across matching active offerings' })
  hourlyRate!: number;

  @ApiProperty({ description: 'Category names for display' })
  categories!: string[];

  @ApiPropertyOptional({ description: 'Profile photo URL' })
  profilePhotoUrl?: string | null;

  @ApiPropertyOptional({ description: 'Bio snippet' })
  bioSnippet?: string | null;

  @ApiPropertyOptional({ description: 'Average rating (0 if no reviews)' })
  rating?: number;

  @ApiPropertyOptional({ description: 'Review count' })
  reviewCount?: number;

  @ApiPropertyOptional({
    description: 'Background-check verified flag. True only when background_check_status is Passed.',
  })
  verified?: boolean;

  @ApiPropertyOptional({
    description:
      'Minor welper flag (14–17). True only when date of birth is present and the welper is under 18.',
  })
  isMinor?: boolean;

  @ApiPropertyOptional({
    description: 'Distance in km from the search point to the welper, one decimal. Null when the search has no point.',
  })
  distanceKm?: number | null;

  @ApiPropertyOptional({ description: 'City the welper serves from, when they set one.' })
  city?: string | null;

  @ApiPropertyOptional({ description: 'Jobs that reached a completed, customer-paid state.' })
  completedJobs?: number;

  @ApiPropertyOptional({
    description: 'Average minutes to accept a request over the last 90 days. Null below five accepted bookings.',
  })
  responseTimeMinutes?: number | null;

  @ApiPropertyOptional({ description: 'Line from the most recent customer review of four stars or more; null when there is none.' })
  reviewSnippet?: string | null;

  @ApiProperty({ type: WeeklyAvailabilitySummaryDto })
  weeklyAvailability!: WeeklyAvailabilitySummaryDto;
}

export class SearchServicesResponseDto {
  @ApiProperty({ type: [SearchResultItemDto] })
  items!: SearchResultItemDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;
}
