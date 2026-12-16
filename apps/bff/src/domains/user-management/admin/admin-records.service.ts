import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Dispute } from '../../dispute/entities/dispute.entity';
import { JobApplication, JobPosting } from '../../job-posting/entities';
import { BookingPayment } from '../../payment/entities/booking-payment.entity';

const PAGE_SIZE = 5;

@Injectable()
export class AdminRecordsService {
  constructor(private readonly db: DataSource) {}

  async bookingLinks(bookingId: string) {
    const [jobs, disputes] = await Promise.all([
      this.db.getRepository(JobPosting).find({
        where: { bookingId },
        select: { id: true, title: true, status: true },
      }),
      this.db.getRepository(Dispute).find({
        where: { bookingId },
        select: {
          id: true, subject: true, status: true, createdAt: true, respondedAt: true,
          evidence: true, responseEvidence: true,
        },
        order: { createdAt: 'DESC', id: 'DESC' },
      }),
    ]);
    return {
      jobs,
      disputes: disputes.map(({ evidence, responseEvidence, ...row }) => ({
        ...row, evidenceCount: evidence?.length ?? 0, responseEvidenceCount: responseEvidence?.length ?? 0,
      })),
    };
  }

  async payments(userId: string, page: number) {
    const [data, total] = await this.db.getRepository(BookingPayment).findAndCount({
      where: [{ customerId: userId }, { welperId: userId }],
      select: {
        id: true, bookingId: true, paymentKind: true, amountCents: true, currency: true,
        status: true, capturedAmountCents: true, refundedAmountCents: true, createdAt: true, capturedAt: true,
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: PAGE_SIZE, skip: (Math.max(1, page) - 1) * PAGE_SIZE,
    });
    return { data, total, totalPages: Math.ceil(total / PAGE_SIZE) };
  }

  async jobs(userId: string, page: number) {
    const query = this.db.getRepository(JobPosting).createQueryBuilder('job');
    const applications = query.subQuery().select('application.jobPostingId')
      .from(JobApplication, 'application').where('application.welperId = :userId').getQuery();
    const [data, total] = await query
      .select(['job.id', 'job.title', 'job.status', 'job.scheduledDate', 'job.bookingId', 'job.customerId'])
      .where('job.customerId = :userId OR job.id IN ' + applications, { userId })
      .orderBy('job.createdAt', 'DESC').addOrderBy('job.id', 'DESC')
      .take(PAGE_SIZE).skip((Math.max(1, page) - 1) * PAGE_SIZE).getManyAndCount();
    return { data, total, totalPages: Math.ceil(total / PAGE_SIZE) };
  }
}
