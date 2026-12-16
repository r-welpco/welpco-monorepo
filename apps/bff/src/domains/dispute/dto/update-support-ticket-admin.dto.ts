import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Min, ValidateIf, Matches, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum SupportTicketAdminStatus {
  OPEN = 'open',
  IN_PROGRESS = 'in_progress',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
}

export enum SupportTicketAdminPriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
}

export class ReplyToTicketDto {
  @ApiProperty({ minimum: 1 })
  @IsInt() @Min(1)
  expectedRevision!: number;

  @ApiProperty({ maxLength: 2000 })
  @IsString() @Matches(/\S/) @MaxLength(2000)
  body!: string;
}

export class UpdateSupportTicketAdminDto {
  @ApiProperty({ minimum: 1 })
  @IsInt() @Min(1)
  expectedRevision!: number;

  @ApiPropertyOptional({ enum: SupportTicketAdminStatus })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(SupportTicketAdminStatus)
  status?: SupportTicketAdminStatus;

  @ApiPropertyOptional({ enum: SupportTicketAdminPriority })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(SupportTicketAdminPriority)
  priority?: SupportTicketAdminPriority;

  /** Omit to leave unchanged; `null` or `""` clears assignment (validated in service). */
  @ApiPropertyOptional({ description: 'Admin user UUID; null or empty string unassigns' })
  @IsOptional()
  @IsString()
  assignedToUserId?: string | null;

  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  internalNote?: string | null;
}
