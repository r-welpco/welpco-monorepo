import { DataSource, ILike, JsonContains, Repository } from 'typeorm';
import { Dispute } from '../../dispute/entities/dispute.entity';
import { JobPosting } from '../../job-posting/entities';
import { BookingPayment } from '../../payment/entities/booking-payment.entity';
import { AdminAuditLog } from './admin-audit-log.entity';
import { AdminAuditService } from './admin-audit.service';
import { AdminRecordsService } from './admin-records.service';

describe('Admin record connections', () => {
  const db = { getRepository: jest.fn() };
  const service = new AdminRecordsService(db as unknown as DataSource);

  it('matches the exact booking and returns evidence counts without file keys', async () => {
    const jobs = { find: jest.fn().mockResolvedValue([]) };
    const disputes = { find: jest.fn().mockResolvedValue([{
      id: 'case', evidence: [{ key: 'private' }], responseEvidence: null,
    }]) };
    db.getRepository.mockImplementation((entity) => entity === Dispute ? disputes : jobs);
    const result = await service.bookingLinks('booking');
    expect(db.getRepository).toHaveBeenCalledWith(JobPosting);
    for (const repo of [jobs, disputes]) {
      expect(repo.find).toHaveBeenCalledWith(expect.objectContaining({ where: { bookingId: 'booking' } }));
    }
    expect(result.disputes).toEqual([{ id: 'case', evidenceCount: 1, responseEvidenceCount: 0 }]);
  });

  it('includes both payment roles and paginates without returning Stripe credentials or identifiers', async () => {
    const findAndCount = jest.fn().mockResolvedValue([[], 13]);
    db.getRepository.mockReturnValue({ findAndCount });
    expect(await service.payments('person', 2)).toEqual({ data: [], total: 13, totalPages: 3 });
    expect(db.getRepository).toHaveBeenCalledWith(BookingPayment);
    expect(findAndCount).toHaveBeenCalledWith(expect.objectContaining({
      where: [{ customerId: 'person' }, { welperId: 'person' }], skip: 5, take: 5,
      order: { createdAt: 'DESC', id: 'DESC' },
    }));
    expect(findAndCount.mock.calls[0][0].select).not.toHaveProperty('stripePaymentIntentId');
  });

  it('limits audit history to the target user, leaving global pagination available', async () => {
    const findAndCount = jest.fn().mockResolvedValue([[], 0]);
    const audit = new AdminAuditService({ findAndCount } as unknown as Repository<AdminAuditLog>);
    await audit.findPage(2, 5, 'person');
    expect(findAndCount).toHaveBeenCalledWith(expect.objectContaining({
      where: { metadata: JsonContains({ targetUserId: 'person' }) }, skip: 5, take: 5,
    }));
    for (const record of [{ disputeId: 'case' }, { batchId: 'batch' }]) {
      await audit.findPage(1, 40, undefined, record);
      expect(findAndCount).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { metadata: JsonContains(record) },
      }));
    }
    await audit.findPage(2, 25, undefined, { photoId: 'photo', batchId: undefined }, 'portfolio_photo', 'actor');
    expect(findAndCount).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { metadata: JsonContains({ photoId: 'photo' }), actorUserId: 'actor', action: ILike('%portfolio\\_photo%') },
      skip: 25, take: 25,
    }));
    await audit.findPage();
    expect(findAndCount.mock.calls.at(-1)[0].where).toBeUndefined();
  });
});
