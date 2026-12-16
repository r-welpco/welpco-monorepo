import { Test } from '@nestjs/testing';
import { AdminDashboardService } from './admin-dashboard.service';

function builder() {
  return {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orWhere: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getCount: jest.fn().mockResolvedValue(0),
    getRawOne: jest.fn().mockResolvedValue(null),
    getRawMany: jest.fn().mockResolvedValue([]),
    getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
  };
}

it('keeps dispute ages paired with their counts and skips the category report on Today', async () => {
  const d = builder();
  const ledger = builder();
  const oldest = new Date('2026-12-02T10:00:00Z');
  d.getRawMany.mockResolvedValue([
    { status: 'open', count: '4', oldest },
    { status: 'in_review', count: '2', oldest },
    { status: 'awaiting_refund', count: '1', oldest },
  ]);
  ledger.getCount.mockResolvedValue(27);
  ledger.getManyAndCount.mockResolvedValue([[{ bookingId: 'booking' }], 27]);
  const module = await Test.createTestingModule({ providers: [AdminDashboardService] })
    .useMocker(() => ({
      count: jest.fn().mockResolvedValue(0),
      createQueryBuilder: (alias: string) => {
        if (alias === 'so') throw new Error('Unexpected category report');
        if (alias === 'd') return d;
        return alias === 'ledger' ? ledger : builder();
      },
    })).compile();
  const service = module.get(AdminDashboardService);
  const snapshot = await service.getSnapshot(false);
  expect(d.addSelect).toHaveBeenCalledWith('MIN(d.createdAt)', 'oldest');
  expect(d.groupBy).toHaveBeenCalledWith('d.status');
  expect(snapshot.disputes).toEqual({
    open: 4, inReview: 2, escalated: 0, resolved: 0,
    oldestFiledAt: { open: oldest, inReview: oldest, escalated: null, awaitingRefund: oldest },
  });
  expect(snapshot.paymentOperations.awaitingRefunds).toBe(1);
  expect(snapshot.paymentOperations.payoutExceptions).toBe(27);
  const page = await service.listPayoutExceptions(2);
  expect(page).toEqual({ total: 27, totalPages: 2, data: [{ bookingId: 'booking' }] });
  expect(ledger.where).toHaveBeenCalledTimes(2);
  expect(ledger.where.mock.calls[0]).toEqual(ledger.where.mock.calls[1]);
  expect(ledger.orWhere.mock.calls[0]).toEqual(ledger.orWhere.mock.calls[1]);
  expect(ledger.skip).toHaveBeenCalledWith(25);
  expect(ledger.take).toHaveBeenCalledWith(25);
  await module.close();
});
