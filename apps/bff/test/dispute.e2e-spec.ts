import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Filing and resolving a dispute against the real app and database: who may
 * do what, and what it does to the booking. Seeds its own accounts and
 * bookings and removes them afterwards.
 */
describe('Dispute flow (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const run = randomUUID().slice(0, 8);
  let customer: UserAccount;
  let welper: UserAccount;
  let admin: UserAccount;
  let categoryId: string;
  let offeringId: string;
  const bookingIds: string[] = [];
  const http = () => request(app.getHttpServer());

  async function inProgressBooking(): Promise<string> {
    const bookings = dataSource.getRepository(BookingRequest);
    const saved = await bookings.save(
      bookings.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringId,
        status: BookingRequestStatus.IN_PROGRESS,
        answers: {},
      }),
    );
    bookingIds.push(saved.id);
    return saved.id;
  }

  const fileDispute = (bookingId: string, body: Record<string, string>) =>
    http().post(`/api/bookings/${bookingId}/disputes`).set('Authorization', bearer(customer)).send(body);

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-dp-${run}`);
    welper = await seedUser(dataSource, AccountType.WELPER, `e2e-dp-${run}`);
    admin = await seedUser(dataSource, AccountType.ADMIN, `e2e-dp-${run}`);
    const customerProfiles = dataSource.getRepository(CustomerProfile);
    await customerProfiles.save(
      customerProfiles.create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
    );
    const welperProfiles = dataSource.getRepository(WelperProfile);
    await welperProfiles.save(welperProfiles.create({ welperId: welper.id, firstName: 'Wren', lastName: 'Welper' }));
    const categories = dataSource.getRepository(ServiceCategory);
    categoryId = (await categories.save(categories.create({ name: `E2E DP ${run}`, level: 1, isActive: true }))).id;
    const offerings = dataSource.getRepository(ServiceOffering);
    offeringId = (
      await offerings.save(
        offerings.create({
          welperId: welper.id,
          serviceCategoryId: categoryId,
          subcategoryIds: [],
          serviceDescription: 'e2e dispute flow offering',
          hourlyRate: 30,
          experienceYears: 1,
          active: true,
        }),
      )
    ).id;
  }, 30000);

  afterAll(async () => {
    try {
      if (!dataSource?.isInitialized) return;
      if (bookingIds.length) {
        await dataSource.query(
          'DELETE FROM resolutions WHERE dispute_id IN (SELECT id FROM disputes WHERE booking_id = ANY($1))',
          [bookingIds],
        );
        await dataSource.query('DELETE FROM disputes WHERE booking_id = ANY($1)', [bookingIds]);
        await dataSource.getRepository(BookingRequest).delete(bookingIds);
      }
      if (offeringId) await dataSource.getRepository(ServiceOffering).delete(offeringId);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      const userIds = [customer, welper, admin].filter(Boolean).map((u) => u.id);
      if (userIds.length) {
        await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
        await dataSource.getRepository(CustomerProfile).delete({ customerId: In(userIds) });
        await dataSource.query('DELETE FROM notifications WHERE user_id = ANY($1)', [userIds]);
        await dataSource.getRepository(UserAccount).delete(userIds);
      }
    } finally {
      // Always close, or a failed cleanup leaves the run hanging.
      await app?.close();
    }
  });

  it('opens a dispute and stops the welper from checking out the booking', async () => {
    const bookingId = await inProgressBooking();

    const dispute = await fileDispute(bookingId, {
      subject: 'Quality issue after visit',
      category: 'quality',
      description: 'Service did not meet expectations',
    }).expect(201);
    expect(dispute.body.status).toBe('open');

    const booking = await http().get(`/api/bookings/${bookingId}`).set('Authorization', bearer(customer)).expect(200);
    expect(booking.body.status).toBe('disputed');

    // A disputed booking is closed by a support resolution, not by the welper.
    await http().patch(`/api/bookings/${bookingId}/check-out`).set('Authorization', bearer(welper)).expect(400);
  });

  it('lets only an admin resolve a dispute, which completes the booking', async () => {
    const bookingId = await inProgressBooking();
    const dispute = await fileDispute(bookingId, {
      subject: 'Billing disagreement',
      category: 'overcharge',
      description: 'Charged more than quoted',
    }).expect(201);
    const resolve = (user: UserAccount) =>
      http()
        .post(`/api/disputes/${dispute.body.id}/resolution`)
        .set('Authorization', bearer(user))
        .send({ resolutionType: 'no_action' });

    await resolve(customer).expect(403);
    await resolve(welper).expect(403);

    const resolution = await resolve(admin).expect(201);
    expect(resolution.body.bookingId).toBe(bookingId);
    expect(resolution.body.bookingStatus).toBe('completed');

    const booking = await http().get(`/api/bookings/${bookingId}`).set('Authorization', bearer(customer)).expect(200);
    expect(booking.body.status).toBe('completed');
  });
});
