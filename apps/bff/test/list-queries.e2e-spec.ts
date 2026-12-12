import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { Dispute } from '../src/domains/dispute/entities/dispute.entity';
import { PaymentService } from '../src/domains/payment/payment.service';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Paginated queries that also join another table, run against a real
 * database. TypeORM builds these differently (ORDER BY goes through entity
 * metadata), so a query that orders by a column name instead of a property
 * name only fails at runtime: unit tests with a mocked query builder can't
 * catch it. `GET /api/disputes` returned 500 for every customer and welper
 * that way, and the receipt reconciliation job threw on every run.
 */
describe('Paginated list queries with joins (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  let customer: UserAccount;
  let welper: UserAccount;
  let outsider: UserAccount;
  let categoryId: string;
  let offeringId: string;
  let bookingId: string;
  const disputeIds: string[] = [];
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-lq-${run}`);
    welper = await seedUser(dataSource, AccountType.WELPER, `e2e-lq-${run}`);
    outsider = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-lq-${run}`);
    const customerProfiles = dataSource.getRepository(CustomerProfile);
    await customerProfiles.save([
      customerProfiles.create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
      customerProfiles.create({ customerId: outsider.id, firstName: 'Olive', lastName: 'Outsider' }),
    ]);
    const welperProfiles = dataSource.getRepository(WelperProfile);
    await welperProfiles.save(welperProfiles.create({ welperId: welper.id, firstName: 'Wren', lastName: 'Welper' }));
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E LQ ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    offeringId = (
      await offerings.save(
        offerings.create({
          welperId: welper.id,
          serviceCategoryId: categoryId,
          subcategoryIds: [],
          serviceDescription: 'e2e list queries offering',
          hourlyRate: 30,
          experienceYears: 1,
          active: true,
        }),
      )
    ).id;
    const bookings = dataSource.getRepository(BookingRequest);
    bookingId = (
      await bookings.save(
        bookings.create({
          customerId: customer.id,
          welperId: welper.id,
          serviceOfferingId: offeringId,
          answers: {},
          status: BookingRequestStatus.DISPUTED,
          scheduledDate: '2030-01-14',
          scheduledStartTime: '09:00',
          scheduledEndTime: '11:00',
          hourlyRate: '30',
        } as unknown as Partial<BookingRequest>),
      )
    ).id;
    const disputes = dataSource.getRepository(Dispute);
    for (const subject of ['First report', 'Second report']) {
      const saved = await disputes.save(
        disputes.create({
          bookingId,
          filerId: customer.id,
          filerType: 'customer',
          category: 'quality',
          subject: `${subject} ${run}`,
          description: 'e2e',
          // Closed, so the seeded rows never block or trigger other flows.
          status: 'closed',
        }),
      );
      disputeIds.push(saved.id);
      // Distinct timestamps so ordering is observable.
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  }, 30000);

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const userIds = [customer, welper, outsider].filter(Boolean).map((u) => u.id);
      if (disputeIds.length) await dataSource.getRepository(Dispute).delete(disputeIds);
      if (bookingId) await dataSource.getRepository(BookingRequest).delete(bookingId);
      if (offeringId) await dataSource.getRepository(ServiceOffering).delete(offeringId);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      if (userIds.length) {
        await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
        await dataSource.getRepository(CustomerProfile).delete({ customerId: In(userIds) });
        await dataSource.getRepository(UserAccount).delete(userIds);
      }
    }
    await app?.close();
  });

  describe('GET /api/disputes', () => {
    it('lists a customer their own disputes, newest first', async () => {
      const res = await http().get('/api/disputes?page=1&limit=10').set('Authorization', bearer(customer)).expect(200);
      expect(res.body.total).toBe(2);
      expect(res.body.data.map((d: { id: string }) => d.id)).toEqual([disputeIds[1], disputeIds[0]]);
    });

    it('lists the welper on the booking the same disputes', async () => {
      const res = await http().get('/api/disputes').set('Authorization', bearer(welper)).expect(200);
      expect(res.body.data.map((d: { id: string }) => d.id).sort()).toEqual([...disputeIds].sort());
    });

    it('paginates', async () => {
      const res = await http().get('/api/disputes?page=2&limit=1').set('Authorization', bearer(customer)).expect(200);
      expect(res.body).toMatchObject({ total: 2, page: 2, limit: 1, totalPages: 2 });
      expect(res.body.data.map((d: { id: string }) => d.id)).toEqual([disputeIds[0]]);
    });

    it("returns an empty list to someone who isn't on the booking", async () => {
      const res = await http().get('/api/disputes').set('Authorization', bearer(outsider)).expect(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.total).toBe(0);
    });
  });

  describe('receipt reconciliation job', () => {
    it('runs its query without throwing', async () => {
      const payments = app.get(PaymentService);
      // The job is skipped without a Stripe client; capture is stubbed so no
      // request leaves the process.
      Object.defineProperty(payments, 'stripe', { value: {}, configurable: true });
      jest
        .spyOn(payments, 'captureForServiceReceipt')
        .mockResolvedValue(undefined as unknown as Awaited<ReturnType<PaymentService['captureForServiceReceipt']>>);
      await expect(payments.reconcileCompletedServiceReceipts(1)).resolves.toBeUndefined();
    });
  });
});
