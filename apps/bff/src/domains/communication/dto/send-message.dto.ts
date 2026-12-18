import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, IsString, IsNotEmpty, MaxLength } from 'class-validator';

const MAX_CONTENT_LENGTH = 4000;

export class SendMessageDto {
  @ApiPropertyOptional({ description: 'One UUID per send, reused on retry' })
  @IsOptional()
  @IsUUID('4')
  clientMessageId?: string;

  @ApiProperty({ description: 'Message content', maxLength: MAX_CONTENT_LENGTH })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_CONTENT_LENGTH)
  content!: string;
}
