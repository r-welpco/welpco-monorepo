import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ChatInboxItemDto {
  @ApiPropertyOptional()
  unread?: boolean;

  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  bookings?: Array<Pick<ChatInboxItemDto, 'bookingId' | 'scheduledDate' | 'scheduledStartTime' | 'offeringLabel' | 'status'> & { open: boolean }>;

  @ApiProperty()
  bookingId!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  scheduledDate!: string | null;

  @ApiPropertyOptional({ nullable: true })
  scheduledStartTime!: string | null;

  @ApiProperty()
  otherPartyId!: string;

  @ApiProperty({
    enum: ['customer', 'welper'],
    description: "The requesting user's side of this booking (an account can be on both sides of different bookings)",
  })
  myRole!: 'customer' | 'welper';

  @ApiPropertyOptional({ nullable: true, description: 'Counterparty first name for inbox display' })
  otherPartyFirstName?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Counterparty first name and last initial ("Jane D."), as the bookings list shows it' })
  otherPartyDisplayName?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Counterparty profile photo URL for inbox display' })
  otherPartyPhotoUrl?: string | null;

  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description:
      'Service label of the booking, same value as the bookings list `offeringLabel` (e.g. "Pet Care · Dog Walks"); null when the offering or its category is unknown.',
  })
  offeringLabel?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'ISO timestamp of the latest message, if any' })
  lastMessageAt!: string | null;

  @ApiPropertyOptional({ nullable: true })
  lastMessagePreview!: string | null;

  @ApiPropertyOptional({ nullable: true })
  lastMessageSenderId!: string | null;

  @ApiProperty({ description: 'Use for sorting: max(last message time, booking updatedAt)' })
  sortAt!: string;

  /**
   * Wave 2 (BFF): the requesting user's last-read cursor for this thread.
   * `null` when the thread has never been opened by the requesting user (or
   * when no thread row exists yet). Pair with `lastMessageAt` to compute
   * unread-state without consulting localStorage:
   *   `unread = lastMessageAt != null && (lastReadAt == null || lastReadAt < lastMessageAt)`
   */
  @ApiPropertyOptional({
    type: 'string',
    nullable: true,
    description: 'ISO 8601 timestamp of the requesting user\'s last-read cursor; null means never read.',
  })
  lastReadAt!: string | null;
}
