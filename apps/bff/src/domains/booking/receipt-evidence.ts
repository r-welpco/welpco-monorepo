import { randomUUID } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import type { ReceiptEvidenceFile } from './entities/booking-service-receipt.entity';

/** Photos only: a receipt shows the work done. */
export const RECEIPT_EVIDENCE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] as const;
export type ReceiptEvidenceContentType = (typeof RECEIPT_EVIDENCE_CONTENT_TYPES)[number];

export const RECEIPT_EVIDENCE_MAX_SIZE_BYTES = 10 * 1024 * 1024;
export const RECEIPT_EVIDENCE_MAX_FILES = 5;

const EXTENSION_BY_TYPE: Record<ReceiptEvidenceContentType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic']);

/** `receipts/<welperUserId>/<bookingId>/`: a key from another booking or welper can't be attached. */
export function receiptEvidencePrefix(welperId: string, bookingId: string): string {
  return `receipts/${welperId}/${bookingId}/`;
}

export function newReceiptEvidenceKey(
  welperId: string,
  bookingId: string,
  contentType: ReceiptEvidenceContentType,
): string {
  return `${receiptEvidencePrefix(welperId, bookingId)}${randomUUID()}.${EXTENSION_BY_TYPE[contentType]}`;
}

/**
 * Keys submitted with the receipt, checked against the booking's namespace
 * and de-duplicated. Null when there are none (matches existing rows).
 */
export function receiptEvidenceFiles(
  keys: readonly string[] | undefined,
  welperId: string,
  bookingId: string,
): ReceiptEvidenceFile[] | null {
  if (!keys || keys.length === 0) return null;
  const prefix = receiptEvidencePrefix(welperId, bookingId);
  const unique = [...new Set(keys)];
  if (unique.length > RECEIPT_EVIDENCE_MAX_FILES) {
    throw new BadRequestException(`Attach at most ${RECEIPT_EVIDENCE_MAX_FILES} photos`);
  }
  for (const key of unique) {
    const name = key.slice(prefix.length);
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
    if (!key.startsWith(prefix) || name.length === 0 || name.includes('/') || key.includes('..') || !ALLOWED_EXTENSIONS.has(ext)) {
      throw new BadRequestException('One of the photos does not belong to this job. Upload it again.');
    }
  }
  return unique.map((key) => ({ type: 'file', key }));
}
