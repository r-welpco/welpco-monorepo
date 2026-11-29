import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { RECEIPT_EVIDENCE_MAX_FILES } from '../receipt-evidence';

export class SubmitServiceReceiptDto {
  @IsISO8601()
  billingCheckInAt!: string;

  @IsISO8601()
  billingCheckOutAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Photo keys from POST /bookings/:id/service-receipt/evidence/presign',
    type: [String],
    maxItems: RECEIPT_EVIDENCE_MAX_FILES,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(RECEIPT_EVIDENCE_MAX_FILES)
  @IsString({ each: true })
  @MaxLength(512, { each: true })
  evidenceKeys?: string[];
}
