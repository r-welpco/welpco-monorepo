import { BadRequestException } from '@nestjs/common';
import { newReceiptEvidenceKey, receiptEvidenceFiles, receiptEvidencePrefix } from './receipt-evidence';

const WELPER = '11111111-1111-4111-8111-111111111111';
const BOOKING = '22222222-2222-4222-8222-222222222222';
const prefix = receiptEvidencePrefix(WELPER, BOOKING);

describe('receipt evidence', () => {
  it('builds keys inside the booking namespace with a type-based extension', () => {
    const key = newReceiptEvidenceKey(WELPER, BOOKING, 'image/jpeg');
    expect(key.startsWith(prefix)).toBe(true);
    expect(key).toMatch(/\/[0-9a-f-]{36}\.jpg$/);
  });

  it('is null without keys, so existing rows and new ones look the same', () => {
    expect(receiptEvidenceFiles(undefined, WELPER, BOOKING)).toBeNull();
    expect(receiptEvidenceFiles([], WELPER, BOOKING)).toBeNull();
  });

  it('stores valid keys once each', () => {
    const key = `${prefix}a.jpg`;
    expect(receiptEvidenceFiles([key, key, `${prefix}b.png`], WELPER, BOOKING)).toEqual([
      { type: 'file', key },
      { type: 'file', key: `${prefix}b.png` },
    ]);
  });

  it.each([
    ['another booking', `${receiptEvidencePrefix(WELPER, 'other')}a.jpg`],
    ['another welper', `${receiptEvidencePrefix('someone', BOOKING)}a.jpg`],
    ['a dispute key', `disputes/${WELPER}/a.jpg`],
    ['path traversal', `${prefix}../x.jpg`],
    ['a nested path', `${prefix}x/a.jpg`],
    ['a non-image extension', `${prefix}a.pdf`],
    ['no file name', prefix],
  ])('rejects %s', (_label, key) => {
    expect(() => receiptEvidenceFiles([key], WELPER, BOOKING)).toThrow(BadRequestException);
  });

  it('rejects more than five photos', () => {
    const keys = Array.from({ length: 6 }, (_, i) => `${prefix}${i}.jpg`);
    expect(() => receiptEvidenceFiles(keys, WELPER, BOOKING)).toThrow('at most 5');
  });
});
