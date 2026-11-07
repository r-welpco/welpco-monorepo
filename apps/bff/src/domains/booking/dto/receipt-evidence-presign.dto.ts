import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  RECEIPT_EVIDENCE_CONTENT_TYPES,
  RECEIPT_EVIDENCE_MAX_SIZE_BYTES,
  type ReceiptEvidenceContentType,
} from '../receipt-evidence';

/** Presign a photo for the service receipt (welper, booking in progress). */
export class ReceiptEvidencePresignRequestDto {
  @ApiProperty({ enum: RECEIPT_EVIDENCE_CONTENT_TYPES, example: 'image/jpeg' })
  @IsString()
  @IsIn(RECEIPT_EVIDENCE_CONTENT_TYPES)
  contentType!: ReceiptEvidenceContentType;

  @ApiPropertyOptional({ minimum: 1, maximum: RECEIPT_EVIDENCE_MAX_SIZE_BYTES })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(RECEIPT_EVIDENCE_MAX_SIZE_BYTES)
  sizeBytes?: number;
}

export class ReceiptEvidencePresignResponseDto {
  @ApiProperty({ description: 'Short-lived presigned PUT URL' })
  uploadUrl!: string;

  @ApiProperty({ description: 'Object key to send back in `evidenceKeys` with the receipt' })
  key!: string;

  @ApiProperty({ description: 'Content-Type header the PUT must use' })
  contentType!: ReceiptEvidenceContentType;

  @ApiProperty()
  ttlSeconds!: number;
}
