import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { ChatThread, Message } from '../src/domains/communication/entities';
import { SupportTicket } from '../src/domains/dispute/entities/support-ticket.entity';
import { JobPosting } from '../src/domains/job-posting/entities/job-posting.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { UserBlock } from '../src/domains/user-management/entities/user-block.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Block and report against the real app and database. A block closes chat, new
 * bookings and job applications between the two people, in both directions,
 * and undoing it opens them again. A report becomes a support ticket about the
 * reported person.
 */
describe('Block and report a user (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let customer: UserAccount;
  let welper: UserAccount;
  let booking: BookingRequest;
  let offering: ServiceOffering;
  const userIds: string[] = [];
  const bookingIds: string[] = [];

  const http = () => request(app.getHttpServer());
  const as = (user: UserAccount) => ({ Authorization: bearer(user) });
  const say = (user: UserAccount, content = 'hello') =>
    http().post(`/api/bookings/${booking.id}/chat/messages`).set(as(user)).send({ content });
  const thread = (user: UserAccount) => http().get(`/api/bookings/${booking.id}/chat`).set(as(user));
  const user = async (type: AccountType): Promise<UserAccount> => {
    const account = await seedUser(dataSource, type, 'e2e-block');
    userIds.push(account.id);
    return account;
  };

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    customer = await user(AccountType.CUSTOMER);
    welper = await user(AccountType.WELPER);
    await dataSource.getRepository(WelperProfile).save(
      dataSource.getRepository(WelperProfile).create({ welperId: welper.id, firstName: 'Marie', lastName: 'tremblay' }),
    );
    offering = await dataSource.getRepository(ServiceOffering).save(
      dataSource.getRepository(ServiceOffering).create({
        welperId: welper.id,
        serviceCategoryId: randomUUID(),
        subcategoryIds: [],
        serviceDescription: 'e2e block offering',
        hourlyRate: 30,
        experienceYears: 1,
        active: true,
      }),
    );
    const repo = dataSource.getRepository(BookingRequest);
    booking = await repo.save(
      repo.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offering.id,
        status: BookingRequestStatus.ACCEPTED,
        answers: {},
      }),
    );
    bookingIds.push(booking.id);
  });

  afterAll(async () => {
    if (dataSource) {
      const threads = await dataSource.getRepository(ChatThread).find({ where: { bookingId: In(bookingIds) } });
      if (threads.length) {
        await dataSource.getRepository(Message).delete({ chatThreadId: In(threads.map((t) => t.id)) });
        await dataSource.getRepository(ChatThread).delete({ id: In(threads.map((t) => t.id)) });
      }
      await dataSource.getRepository(SupportTicket).delete({ userId: In(userIds) });
      await dataSource.getRepository(UserBlock).delete({ blockerId: In(userIds) });
      await dataSource.getRepository(JobPosting).delete({ customerId: In(userIds) });
      await dataSource.getRepository(BookingRequest).delete({ id: In(bookingIds) });
      await dataSource.getRepository(ServiceOffering).delete({ welperId: In(userIds) });
      await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
      await dataSource.getRepository(UserAccount).delete({ id: In(userIds) });
    }
    await app?.close();
  });

  it('a block closes chat and new bookings both ways, and unblocking opens them again', async () => {
    await say(customer).expect(201);
    expect((await thread(customer).expect(200)).body).toMatchObject({ blocked: false, blockedByMe: false });

    await http().post(`/api/users/${welper.id}/block`).set(as(customer)).expect(204);
    // Blocking twice is not an error.
    await http().post(`/api/users/${welper.id}/block`).set(as(customer)).expect(204);
    expect(await dataSource.getRepository(UserBlock).countBy({ blockerId: customer.id })).toBe(1);

    const mine = await http().get('/api/users/me/blocks').set(as(customer)).expect(200);
    expect(mine.body).toEqual([{ userId: welper.id, name: 'Marie T.', blockedAt: expect.any(String) }]);
    // The blocked person has no list entry and is not told who blocked.
    expect((await http().get('/api/users/me/blocks').set(as(welper)).expect(200)).body).toEqual([]);

    expect((await thread(customer).expect(200)).body).toMatchObject({ blocked: true, blockedByMe: true });
    expect((await thread(welper).expect(200)).body).toMatchObject({ blocked: true, blockedByMe: false });

    for (const sender of [customer, welper]) {
      const refused = await say(sender).expect(403);
      expect(refused.body.code).toBe('USER_BLOCKED');
    }

    const newBooking = await http().post('/api/bookings').set(as(customer)).send({
      welperId: welper.id,
      offeringId: offering.id,
      answers: {},
      scheduledDate: '2030-01-15',
      scheduledStartTime: '10:00',
      scheduledEndTime: '12:00',
      durationMinutes: 120,
    });
    expect(newBooking.status).toBe(403);
    expect(newBooking.body.code).toBe('USER_BLOCKED');

    // The booking they already share is untouched.
    const kept = await dataSource.getRepository(BookingRequest).findOneByOrFail({ id: booking.id });
    expect(kept.status).toBe(BookingRequestStatus.ACCEPTED);

    await http().delete(`/api/users/${welper.id}/block`).set(as(customer)).expect(204);
    await say(welper).expect(201);
    expect((await thread(customer).expect(200)).body).toMatchObject({ blocked: false, blockedByMe: false });
  });

  it('a blocked welper cannot apply to that customer’s job post', async () => {
    const jobs = dataSource.getRepository(JobPosting);
    const job = await jobs.save(
      jobs.create({
        customerId: customer.id,
        categoryId: randomUUID(),
        subcategoryId: randomUUID(),
        serviceQuestionCategoryId: randomUUID(),
        title: 'e2e block job',
        description: 'e2e',
        scheduledDate: '2030-01-15',
        scheduledStartTime: '10:00',
        scheduledEndTime: '12:00',
        durationMinutes: 120,
        locationAddress: '1 Main St',
        expiresAt: new Date('2030-01-14T00:00:00Z'),
      }),
    );
    const apply = () =>
      http().post(`/api/jobs/${job.id}/applications`).set(as(welper)).send({ offeringId: offering.id, proposalMessage: 'I can help with this job next week.' });

    await http().post(`/api/users/${customer.id}/block`).set(as(welper)).expect(204);
    const refused = await apply().expect(403);
    expect(refused.body.code).toBe('USER_BLOCKED');

    // Without the block the same request gets past this check (and is then
    // judged on the job itself).
    await http().delete(`/api/users/${customer.id}/block`).set(as(welper)).expect(204);
    const judged = await apply();
    expect(judged.body.code).not.toBe('USER_BLOCKED');
  });

  it('refuses blocking yourself, an admin or an unknown account', async () => {
    const admin = await user(AccountType.ADMIN);
    await http().post(`/api/users/${customer.id}/block`).set(as(customer)).expect(400);
    await http().post(`/api/users/${admin.id}/block`).set(as(customer)).expect(404);
    await http().post(`/api/users/${randomUUID()}/block`).set(as(customer)).expect(404);
    await http().post('/api/users/not-a-uuid/block').set(as(customer)).expect(400);
  });

  it('a report becomes a high-priority ticket about the person, and can block too', async () => {
    const reporter = await user(AccountType.CUSTOMER);
    const report = (body: Record<string, unknown>, target = welper.id) =>
      http().post(`/api/users/${target}/report`).set(as(reporter)).send(body);

    // The booking is not one between the reporter and the welper.
    await report({ reason: 'harassment', bookingId: booking.id }).expect(400);
    await report({ reason: 'not-a-reason' }).expect(400);
    await report({ reason: 'other' }, reporter.id).expect(400);
    await report({ reason: 'other' }, randomUUID()).expect(404);
    expect(await dataSource.getRepository(SupportTicket).countBy({ userId: reporter.id })).toBe(0);

    const created = await report({ reason: 'harassment', details: '  Rude messages.  ', alsoBlock: true }).expect(201);
    expect(created.body).toEqual({ ticketId: expect.any(String), blocked: true });

    const ticket = await dataSource.getRepository(SupportTicket).findOneByOrFail({ id: created.body.ticketId });
    expect(ticket).toMatchObject({
      userId: reporter.id,
      reportedUserId: welper.id,
      bookingId: null,
      category: 'user_report',
      priority: 'high',
      status: 'open',
      subject: 'User report: Harassment or abuse',
      description: 'Rude messages.',
    });
    expect(
      await dataSource.getRepository(UserBlock).countBy({ blockerId: reporter.id, blockedId: welper.id }),
    ).toBe(1);

    // From a booking between the two, the ticket carries the booking.
    const fromBooking = await http()
      .post(`/api/users/${welper.id}/report`)
      .set(as(customer))
      .send({ reason: 'safety', bookingId: booking.id })
      .expect(201);
    expect(fromBooking.body.blocked).toBe(false);
    const second = await dataSource.getRepository(SupportTicket).findOneByOrFail({ id: fromBooking.body.ticketId });
    expect(second).toMatchObject({ reportedUserId: welper.id, bookingId: booking.id, description: null });
  });
});
