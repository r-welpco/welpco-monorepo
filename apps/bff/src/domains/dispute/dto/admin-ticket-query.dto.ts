import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { SupportTicketAdminPriority, SupportTicketAdminStatus } from './update-support-ticket-admin.dto';

export class AdminTicketQueryDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @IsIn(['active', 'all', ...Object.values(SupportTicketAdminStatus)]) status?: string;
  @IsOptional() @IsIn(Object.values(SupportTicketAdminPriority)) priority?: string;
  @IsOptional() @IsIn(['account', 'billing', 'other', 'user_report']) category?: string;
  @IsOptional() @IsIn(['mine', 'unassigned']) owner?: string;
  @IsOptional() @IsString() @MaxLength(255) search?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() bookingId?: string;
}
