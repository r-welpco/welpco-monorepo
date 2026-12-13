import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { CreateDisputeEvidenceItemDto } from './create-dispute.dto';

export const DISPUTE_ALREADY_ANSWERED = 'DISPUTE_ALREADY_ANSWERED';
export const DISPUTE_NOT_OPEN = 'DISPUTE_NOT_OPEN';

/** The other party's side of a dispute. Sent once; it cannot be edited afterwards. */
export class RespondToDisputeDto {
  @ApiProperty({ description: 'What happened, from the other party', minLength: 10, maxLength: 5000 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  message!: string;

  @ApiPropertyOptional({
    description: 'Evidence references, same rules as on the report (max 5 items)',
    type: [CreateDisputeEvidenceItemDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => CreateDisputeEvidenceItemDto)
  evidence?: CreateDisputeEvidenceItemDto[];
}
