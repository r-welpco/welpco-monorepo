import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BookingRequest } from '../booking/entities/booking-request.entity';
import { ServiceCategory } from '../content-management/entities/service-category.entity';
import { ServiceOffering } from '../profile-management/entities/service-offering.entity';
import {
  buildOfferingLabel,
  type OfferingLabelCategory,
} from '../profile-management/service-offering/offering-label.util';
import type { WelperEarningItemDto, WelperEarningsResponseDto } from './dto/welper-earnings.dto';
import { PayoutBatch } from './entities/payout-batch.entity';
import { WelperPayoutLedger } from './entities/welper-payout-ledger.entity';
import {
  expectedPayoutDate,
  summarizeWelperEarnings,
  toWelperEarningStatus,
  type WelperEarningLine,
} from './welper-earnings';

const DEFAULT_LIMIT = 20;

/** A Welper's own view of the payout ledger: totals, the next payout, and one line per paid job. */
@Injectable()
export class WelperEarningsService {
  constructor(
    @InjectRepository(WelperPayoutLedger)
    private readonly ledgerRepo: Repository<WelperPayoutLedger>,
    @InjectRepository(PayoutBatch)
    private readonly batchRepo: Repository<PayoutBatch>,
    @InjectRepository(BookingRequest)
    private readonly bookingRepo: Repository<BookingRequest>,
  ) {}

  async getEarnings(
    welperId: string,
    query: { page?: number; limit?: number } = {},
    now: Date = new Date(),
  ): Promise<WelperEarningsResponseDto> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? DEFAULT_LIMIT));

    // The summary covers the whole ledger; only the money columns are loaded for it.
    const all = await this.ledgerRepo.find({
      where: { welperId },
      select: {
        id: true,
        status: true,
        welperNetCents: true,
        paymentReleasedAt: true,
        payoutBatchId: true
      },
    });
    const batchDates = await this.loadBatchDates(all.map((row) => row.payoutBatchId));
    const toLine = (row: Pick<WelperPayoutLedger, 'status' | 'welperNetCents' | 'paymentReleasedAt' | 'payoutBatchId'>): WelperEarningLine => ({
      status: row.status,
      welperNetCents: row.welperNetCents,
      paymentReleasedAt: row.paymentReleasedAt,
      batchPayoutDate: row.payoutBatchId ? (batchDates.get(row.payoutBatchId) ?? null) : null,
    });
    const summary = summarizeWelperEarnings(all.map(toLine), now);

    const rows = await this.ledgerRepo.find({
      where: { welperId },
      order: { paymentReleasedAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    const bookings = rows.length
      ? await this.bookingRepo.find({
          where: { id: In(rows.map((row) => row.bookingId)) },
          select: {
            id: true,
            serviceOfferingId: true,
            scheduledDate: true
          },
        })
      : [];
    const bookingById = new Map(bookings.map((b) => [b.id, b]));
    const labels = await this.loadOfferingLabels(bookings.map((b) => b.serviceOfferingId));

    const items: WelperEarningItemDto[] = rows.map((row) => {
      const booking = bookingById.get(row.bookingId);
      const scheduled = booking?.scheduledDate as unknown as string | Date | null | undefined;
      return {
        bookingId: row.bookingId,
        offeringLabel: booking ? (labels.get(booking.serviceOfferingId) ?? null) : null,
        scheduledDate:
          scheduled == null
            ? null
            : scheduled instanceof Date
              ? scheduled.toISOString().slice(0, 10)
              : String(scheduled).slice(0, 10),
        netCents: Math.max(0, row.welperNetCents),
        grossCents: row.welperGrossCents,
        refundCents: row.welperRefundCents,
        status: toWelperEarningStatus(row.status),
        releasedAt: row.paymentReleasedAt.toISOString(),
        paidAt: row.transferredAt ? row.transferredAt.toISOString() : null,
        expectedPayoutDate: expectedPayoutDate(toLine(row), now),
      };
    });

    return { currency: 'CAD', summary, items, total: all.length, page, limit };
  }

  private async loadBatchDates(batchIds: Array<string | null>): Promise<Map<string, string>> {
    const ids = [...new Set(batchIds.filter((id): id is string => !!id))];
    if (ids.length === 0) return new Map();
    const batches = await this.batchRepo.find({ where: { id: In(ids) }, select: {
      id: true,
      payoutDate: true
    } });
    return new Map(batches.map((b) => [b.id, String(b.payoutDate).slice(0, 10)]));
  }

  /** Same labels as booking lists (see ServiceOfferingService.findCategoryLabelsByIds). */
  private async loadOfferingLabels(offeringIds: string[]): Promise<Map<string, string>> {
    const ids = [...new Set(offeringIds.filter(Boolean))];
    if (ids.length === 0) return new Map();
    const manager = this.ledgerRepo.manager;
    const offerings = await manager.getRepository(ServiceOffering).find({
      where: { id: In(ids) },
      select: {
        id: true,
        serviceCategoryId: true,
        subcategoryIds: true
      },
    });
    const categoryIds = new Set<string>();
    for (const offering of offerings) {
      categoryIds.add(offering.serviceCategoryId);
      if (Array.isArray(offering.subcategoryIds) && offering.subcategoryIds.length === 1) {
        categoryIds.add(offering.subcategoryIds[0]);
      }
    }
    if (categoryIds.size === 0) return new Map();
    const categories = await manager.getRepository(ServiceCategory).find({
      where: { id: In([...categoryIds]) },
      relations: { parent: true },
    });
    const categoriesById = new Map<string, OfferingLabelCategory>(
      categories.map((c) => [c.id, { name: c.name, parentName: c.parent?.name ?? null }]),
    );
    const labels = new Map<string, string>();
    for (const offering of offerings) {
      const label = buildOfferingLabel(offering, categoriesById);
      if (label) labels.set(offering.id, label);
    }
    return labels;
  }
}
