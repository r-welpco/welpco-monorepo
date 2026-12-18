import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class MessageDto {
  @ApiPropertyOptional()
  bookingId?: string;

  @ApiPropertyOptional()
  seen?: boolean;

  @ApiPropertyOptional()
  unread?: boolean;

  @ApiProperty({ description: 'Message ID' })
  id!: string;

  @ApiProperty({ description: 'Sender user ID' })
  senderId!: string;

  @ApiProperty({ description: 'Display name for the sender' })
  senderDisplayName!: string;

  @ApiPropertyOptional({ description: 'Sender profile photo URL', nullable: true })
  senderPhotoUrl?: string | null;

  @ApiProperty({ description: 'Message content' })
  content!: string;

  @ApiProperty({ description: 'ISO 8601 timestamp' })
  createdAt!: string;
}
