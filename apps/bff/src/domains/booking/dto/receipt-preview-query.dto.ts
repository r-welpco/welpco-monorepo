import { IsISO8601, IsOptional } from "class-validator";

export class ReceiptPreviewQueryDto {
  @IsOptional() @IsISO8601() billingCheckInAt?: string;
  @IsOptional() @IsISO8601() billingCheckOutAt?: string;
}
