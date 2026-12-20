import { ProfileCompletionStatus } from '../src/domains/profile-management/entities/profile-completion-status.enum';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import {
  AccountStatus,
  AccountType,
  SelectedRole,
  UserAccount,
} from '../src/domains/user-management/entities/user-account.entity';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { AvailabilityService } from '../src/domains/profile-management/availability/availability.service';
import { AvailabilityCalendar } from '../src/domains/profile-management/entities/availability-calendar.entity';
import { AvailabilityException } from '../src/domains/profile-management/entities/availability-exception.entity';
import { DayOfWeek } from '../src/domains/profile-management/entities/day-of-week.enum';
import { RecurringPattern } from '../src/domains/profile-management/entities/recurring-pattern.enum';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { JobPosting } from '../src/domains/job-posting/entities/job-posting.entity';
import { BookingSeries } from '../src/domains/booking/entities/booking-series.entity';
import { BookingSeriesService } from '../src/domains/booking/booking-series.service';
import { BookingRescheduleService } from '../src/domains/booking/booking-reschedule.service';
import { BookingReschedule } from '../src/domains/booking/entities/booking-reschedule.entity';
import { AuthService } from '../src/domains/user-management/auth/auth.service';
import { CalendarSubscriptionService } from '../src/domains/booking/calendar-subscription.service';
import { BookingService } from '../src/domains/booking/booking.service';
import { BookingPayment, BookingPaymentRecordStatus } from '../src/domains/payment/entities/booking-payment.entity';
import { PaymentService } from '../src/domains/payment/payment.service';
import { BackgroundCheckService } from '../src/domains/safety-verification/background-check.service';
import { PayoutMethodChoice } from '../src/domains/profile-management/entities/payout-method-choice.enum';
import { BookingTaxService } from '../src/domains/payment/booking-tax.service';
import { NotificationService } from '../src/domains/notification/notification.service';
import { TestAuthHelper } from './helpers/test-auth.helper';

/**
 * W1 (mobile Phase 3): a welper who takes ad-hoc requests only
 * (`availabilityAdHocOnly` and no `available: true` calendar rows) can be
 * booked through POST /api/bookings. Blackout exceptions and conflicts with
 * their other bookings still apply, and a welper without rows who is not
 * ad-hoc-only is still rejected.
 *
 * Runs the real controller, guards, booking/availability services and
 * repositories against the test Postgres. Seeds its own rows (real UUIDs)
 * and removes them afterwards. The customer's card requirement only reads
 * `stripeDefaultPaymentMethodId`, so a fake id is seeded; the Stripe Tax
 * estimate and notification fan-out are stubbed so nothing leaves the process.
 */
describe('Booking an ad-hoc-only welper (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const authHelper = new TestAuthHelper();
  const run = randomUUID().slice(0, 8);

  // 2030-01-14 is a Monday.
  const DATE = '2030-01-14';
  const BLACKOUT_DATE = '2030-01-15';

  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const offeringIds: string[] = [];
  const welperIds: string[] = [];

  let customer: UserAccount;
  let adHocWelper: UserAccount;
  let adHocOfferingId: string;
  let adHocWithBlackout: UserAccount;
  let blackoutOfferingId: string;
  let regularWelper: UserAccount;
  let regularOfferingId: string;

  const seedUser = async (
    accountType: AccountType,
    overrides: Partial<UserAccount> = {},
  ): Promise<UserAccount> => {
    const repo = dataSource.getRepository(UserAccount);
    const user = await repo.save(
      repo.create({
        email: `e2e-adhoc-${run}-${userIds.length}@example.test`,
        passwordHash: await bcrypt.hash('Irrelevant1!', 4),
        accountType,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        signupCompleted: true,
        selectedRole:
          accountType === AccountType.WELPER ? SelectedRole.WELPER : SelectedRole.CUSTOMER,
        authVersion: 0,
        ...overrides,
      }),
    );
    userIds.push(user.id);
    return user;
  };

  const seedWelper = async (
    adHocOnly: boolean,
    categoryId: string,
  ): Promise<{ welper: UserAccount; offeringId: string }> => {
    const welper = await seedUser(AccountType.WELPER);
    welperIds.push(welper.id);
    const profileRepo = dataSource.getRepository(WelperProfile);
    await profileRepo.save(
      profileRepo.create({
        welperId: welper.id,
        firstName: 'Ada',
        lastName: 'Hoc',
        availabilityAdHocOnly: adHocOnly,
        profileCompletionStatus: ProfileCompletionStatus.COMPLETE,
      }),
    );
    const offeringRepo = dataSource.getRepository(ServiceOffering);
    const offering = await offeringRepo.save(
      offeringRepo.create({
        welperId: welper.id,
        serviceCategoryId: categoryId,
        subcategoryIds: [],
        serviceDescription: 'e2e ad-hoc offering',
        hourlyRate: 30,
        experienceYears: 1,
        active: true,
      }),
    );
    offeringIds.push(offering.id);
    return { welper, offeringId: offering.id };
  };

  const book = (welperId: string, offeringId: string, date: string, start: string, end: string) =>
    request(app.getHttpServer())
      .post('/api/bookings')
      .set(
        'Authorization',
        `Bearer ${authHelper.generateAccessToken({
          id: customer.id,
          email: customer.email,
          accountType: customer.accountType,
        })}`,
      )
      .send({
        welperId,
        offeringId,
        answers: {},
        scheduledDate: date,
        scheduledStartTime: start,
        scheduledEndTime: end,
        durationMinutes: 120,
      });

  const openings = (id: string, from = DATE) => request(app.getHttpServer())
    .get('/api/bookings/availability/' + id)
    .query({ from })
    .set('Authorization', 'Bearer ' + authHelper.generateAccessToken({
      id: customer.id, email: customer.email, accountType: customer.accountType,
    }));

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    dataSource = app.get(DataSource);

    // Keep the request in-process: no Stripe Tax call, no email/SMS/in-app rows.
    jest
      .spyOn(app.get(BookingTaxService), 'quoteScheduledJobTotal')
      .mockResolvedValue({ totalDollars: 75, quote: null });
    jest.spyOn(app.get(NotificationService), 'send').mockResolvedValue(null);

    customer = await seedUser(AccountType.CUSTOMER, {
      stripeDefaultPaymentMethodId: `pm_e2e_${run}`,
    });
    const customerProfileRepo = dataSource.getRepository(CustomerProfile);
    await customerProfileRepo.save(
      customerProfileRepo.create({
        customerId: customer.id,
        firstName: 'Casey',
        lastName: 'Customer',
        address: {
          streetAddress: '123 Main St',
          city: 'Montreal',
          state: 'QC',
          zipCode: 'H2X 1Y4',
          country: 'CA',
        },
      }),
    );

    const categoryRepo = dataSource.getRepository(ServiceCategory);
    const category = await categoryRepo.save(
      categoryRepo.create({ name: `E2E Ad-hoc ${run}`, level: 1, isActive: true }),
    );
    categoryIds.push(category.id);

    ({ welper: adHocWelper, offeringId: adHocOfferingId } = await seedWelper(true, category.id));
    ({ welper: adHocWithBlackout, offeringId: blackoutOfferingId } = await seedWelper(
      true,
      category.id,
    ));
    ({ welper: regularWelper, offeringId: regularOfferingId } = await seedWelper(
      false,
      category.id,
    ));

    await app.get(AvailabilityService).createException(adHocWithBlackout.id, {
      calendarId: adHocWithBlackout.id, date: BLACKOUT_DATE, available: false,
    });
  }, 30000);

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (welperIds.length) {
        await dataSource.getRepository(BookingSeries).delete({ welperId: In(welperIds) });
        await dataSource.getRepository(BookingRequest).delete({ welperId: In(welperIds) });
        await dataSource.getRepository(AvailabilityException).delete({ welperId: In(welperIds) });
        await dataSource.getRepository(AvailabilityCalendar).delete({ welperId: In(welperIds) });
      }
      if (offeringIds.length) await dataSource.getRepository(ServiceOffering).delete(offeringIds);
      if (welperIds.length) {
        await dataSource.getRepository(WelperProfile).delete({ welperId: In(welperIds) });
      }
      if (customer) {
        await dataSource.getRepository(CustomerProfile).delete({ customerId: customer.id });
      }
      for (const id of categoryIds) {
        await dataSource.getRepository(ServiceCategory).delete(id);
      }
      if (userIds.length) {
        await dataSource.getRepository(UserAccount).delete({ id: In(userIds) });
      }
    }
    if (app) await app.close();
  });

  it('creates a pending booking for an ad-hoc-only welper with no calendar rows', async () => {
    const res = await book(adHocWelper.id, adHocOfferingId, DATE, '10:00', '12:00').expect(201);

    expect(res.body).toMatchObject({
      welperId: adHocWelper.id,
      customerId: customer.id,
      status: 'pending',
      scheduledDate: DATE,
    });
    const row = await dataSource
      .getRepository(BookingRequest)
      .findOne({ where: { id: res.body.id } });
    expect(row).not.toBeNull();
  });

  it('still rejects an overlapping request against that welper’s pending booking', async () => {
    const res = await book(adHocWelper.id, adHocOfferingId, DATE, '11:00', '13:00').expect(400);
    expect(res.body.message).toMatch(/scheduling conflict/);
  });

  it('still rejects an ad-hoc-only welper on a blackout date', async () => {
    const res = await book(
      adHocWithBlackout.id,
      blackoutOfferingId,
      BLACKOUT_DATE,
      '10:00',
      '12:00',
    ).expect(400);
    expect(res.body.message).toMatch(/not available in the welper's schedule/);
  });

  it('books that same welper on a day without an exception', async () => {
    await book(adHocWithBlackout.id, blackoutOfferingId, DATE, '10:00', '12:00').expect(201);
  });

  it('still rejects a welper without rows who is not ad-hoc-only', async () => {
    const res = await book(regularWelper.id, regularOfferingId, DATE, '10:00', '12:00').expect(400);
    expect(res.body.message).toMatch(/not available in the welper's schedule/);
  });

  describe('booking lifecycle', () => {
    const accepted = async (date: string) => {
      const { body } = await book(adHocWelper.id, adHocOfferingId, date, '10:00', '12:00').expect(201);
      const repo = dataSource.getRepository(BookingRequest);
      await app.get(PaymentService).prepareAuthorizationForAcceptance(body.id);
      await repo.update(body.id, { status: BookingRequestStatus.ACCEPTED, acceptedAt: new Date() });
      return repo.findOneByOrFail({ id: body.id });
    };

    async function authorized(date: string, expires: string) {
      const b = await accepted(date);
      const expiry = new Date(expires);
      await dataSource.manager.update(BookingRequest, b.id, {
        paymentAuthorizationStatus: 'authorized', paymentAuthorizationExpiresAt: expiry, paymentAuthorizationAttemptCount: 1,
      });
      const holds = dataSource.getRepository(BookingPayment);
      const hold = await holds.save(holds.create({
        customerId: b.customerId, welperId: b.welperId, bookingId: b.id, amountCents: 4312, currency: 'cad',
        stripePaymentIntentId: 'pi_' + b.id, stripeChargeId: 'ch_' + b.id,
        status: BookingPaymentRecordStatus.AUTHORIZED, authorizationExpiresAt: expiry,
      }));
      return { b, hold };
    }

    it('keeps bookings and holds intact when editing weekly hours and rejecting a stale save', async () => {
      const { b, hold } = await authorized('2030-01-21', '2030-01-23T22:00Z');
      const booking = () => dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id });
      const payment = () => dataSource.manager.findOneByOrFail(BookingPayment, { id: hold.id });
      const before = await Promise.all([booking(), payment()]);
      const api = request(app.getHttpServer());
      const path = '/api/profiles/me/availability';
      const token = 'Bearer ' + authHelper.generateAccessToken({
        id: adHocWelper.id, email: adHocWelper.email, accountType: adHocWelper.accountType,
      });
      const load = async () => (await api.get(path).set('Authorization', token).expect(200)).body;
      const initial = await load();
      const timeSlots = [{ dayOfWeek: 1, startTime: '13:15', endTime: '18:45' }];
      try {
        const { body } = await api.put(path).set('Authorization', token).send({
          revision: initial.revision, timeSlots, recurringPattern: 'weekly',
          effectiveStartDate: '2030-01-14', effectiveEndDate: '2030-02-28',
        }).expect(200);
        expect(body.revision).not.toEqual(initial.revision);
        await api.put(path).set('Authorization', token)
          .send({ revision: initial.revision, timeSlots: [] }).expect(409);
        expect(await load()).toMatchObject({
          revision: body.revision, timeSlots, effectiveStartDate: '2030-01-14T00:00:00.000Z',
          effectiveEndDate: '2030-02-28T00:00:00.000Z',
        });
        expect((await openings(b.welperId, '2030-01-21').expect(200)).body.days[0].windows)
          .toEqual([{ startTime: '13:15', endTime: '18:45' }]);
        expect(await Promise.all([booking(), payment()])).toEqual(before);
      } finally {
        await app.get(AvailabilityService).update(b.welperId, [], b.welperId);
      }
    });

    it('explains a blocked move to both participants without opening a new time window', async () => {
      const b = await accepted('2030-08-19');
      const moves = app.get(BookingRescheduleService);
      const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-08-18T14:00Z'));
      try {
        for (const participant of [customer.id, b.welperId]) {
          expect(await moves.detail(b.id, participant)).toEqual({ reschedule: null, rescheduleUnavailable: 'tooLate' });
          await expect(moves.openings(b.id, participant)).rejects.toMatchObject({ status: 409 });
        }
        clock.mockReturnValue(Date.parse('2030-08-19T14:00Z'));
        expect(await moves.detail(b.id, customer.id)).toEqual({ reschedule: null, rescheduleUnavailable: null });
      } finally {
        clock.mockRestore();
      }
    });

    it('reuses the same authorization through the exact capture buffer and preserves its history', async () => {
      const { b, hold } = await authorized('2030-09-04', '2030-09-05T22:00:00Z');
      const moves = app.get(BookingRescheduleService);
      const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-09-03T13:00:00Z'));
      const verify = jest.spyOn(app.get(PaymentService), 'verifyRescheduleHold').mockResolvedValue(undefined);
      try {
        expect((await moves.detail(b.id, customer.id)).reschedule).toMatchObject({
          reusesHold: true, latest: new Date('2030-09-05T14:00Z'),
        });
        expect((await moves.detail(b.id, b.welperId)).reschedule?.reusesHold).toBe(false);
        for (const input of [{ date: '2030-09-04', time: '09:00' }, { date: '2030-09-05', time: '10:01' }]) {
          await expect(moves.request(b.id, b.welperId, input)).rejects.toMatchObject({ status: 409 });
        }
        const req = await moves.request(b.id, b.welperId, { date: '2030-09-05', time: '10:00' });
        expect((await moves.detail(b.id, customer.id)).reschedule?.pending?.expiresAt).toEqual(new Date('2030-09-03T14:00Z'));
        expect(await moves.expire()).toBe(0);
        expect(verify).not.toHaveBeenCalled();
        const accept = () => moves.respond(b.id, customer.id, req.id, { action: 'accept' });
        verify.mockRejectedValueOnce(new Error('Stripe unavailable'));
        await expect(accept()).rejects.toThrow('Stripe unavailable');
        expect((await dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id })).scheduledDate).toBe(b.scheduledDate);
        await expect(accept()).resolves.toEqual({ status: 'accepted' });
        expect(await dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id })).toMatchObject({
          scheduledDate: '2030-09-05', paymentAuthorizationDueAt: b.paymentAuthorizationDueAt,
          paymentAuthorizationDeadlineAt: new Date('2030-09-04T14:00Z'),
          paymentAuthorizationStatus: 'authorized', paymentAuthorizationAttemptCount: 1,
          paymentAuthorizationExpiresAt: hold.authorizationExpiresAt, acceptedAt: b.acceptedAt,
        });
        expect(await dataSource.manager.findBy(BookingPayment, { bookingId: b.id })).toMatchObject([
          { id: hold.id, stripePaymentIntentId: hold.stripePaymentIntentId, status: 'authorized', updatedAt: hold.updatedAt },
        ]);
      } finally {
        clock.mockRestore();
        verify.mockRestore();
      }
    });

    it('blocks a webhook cancellation or replacement between the Stripe read and approval', async () => {
      const { b, hold } = await authorized('2030-09-07', '2030-09-09T22:00Z');
      const moves = app.get(BookingRescheduleService);
      const req = await moves.request(b.id, customer.id, { date: '2030-09-08', time: '11:00' });
      const verify = jest.spyOn(app.get(PaymentService), 'verifyRescheduleHold').mockImplementationOnce(async () => {
        await dataSource.manager.update(BookingPayment, hold.id, { status: BookingPaymentRecordStatus.CANCELED });
      });
      try {
        const approve = () => moves.respond(b.id, b.welperId, req.id, { action: 'accept' });
        await expect(approve()).rejects.toMatchObject({ status: 409 });
        expect(await moves.detail(b.id, customer.id)).toEqual({ reschedule: null, rescheduleUnavailable: 'payment' });
        await dataSource.manager.save(BookingPayment, {
          ...hold, id: randomUUID(), stripePaymentIntentId: 'pi_replaced_' + b.id, createdAt: new Date(Date.now() + 1),
        });
        await expect(approve()).rejects.toMatchObject({ status: 409 });
        expect(verify).toHaveBeenCalledTimes(1);
        expect(await moves.expire()).toBe(1);
        expect((await dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id })).scheduledDate).toBe(b.scheduledDate);
      } finally {
        verify.mockRestore();
      }
    });

    it('moves the same booking once across DST and shifts only the deferred payment dates', async () => {
      const b = await accepted('2030-03-08');
      const moves = app.get(BookingRescheduleService);
      const repo = dataSource.getRepository(BookingRequest);
      const input = { date: '2030-03-12', time: '11:00' };
      await expect(moves.request(b.id, regularWelper.id, input)).rejects.toMatchObject({ status: 403 });
      const req = await moves.request(b.id, customer.id, input);
      await expect(moves.request(b.id, b.welperId, input)).rejects.toMatchObject({ status: 409 });
      await expect(moves.respond(b.id, customer.id, req.id, { action: 'accept' })).rejects.toMatchObject({ status: 403 });
      expect((await repo.findOneByOrFail({ id: b.id })).scheduledDate).toBe(b.scheduledDate);
      const accept = () => moves.respond(b.id, b.welperId, req.id, { action: 'accept' });
      const results = await Promise.allSettled([accept(), accept()]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      const moved = await repo.findOneByOrFail({ id: b.id });
      expect(moved).toMatchObject({
        scheduledDate: input.date, scheduledStartTime: '11:00:00', scheduledEndTime: '13:00:00',
        timezoneOffsetMinutes: -240, status: 'accepted', acceptedAt: b.acceptedAt, totalPrice: b.totalPrice,
        paymentAuthorizationStatus: 'scheduled', paymentAuthorizationAttemptCount: 0,
        paymentAuthorizationDueAt: new Date('2030-03-09T15:00Z'),
        paymentAuthorizationDeadlineAt: new Date('2030-03-11T15:00Z'),
      });
      expect(await dataSource.query('select id from booking_payments where booking_id=$1', [b.id])).toEqual([]);
    });

    it('keeps the original for withdrawal, decline, expiration and a newly occupied slot', async () => {
      const b = await accepted('2030-08-06');
      const moves = app.get(BookingRescheduleService);
      const type = { date: '2030-08-07', time: '11:00' };
      const propose = () => moves.request(b.id, b.welperId, type);
      await moves.respond(b.id, b.welperId, (await propose()).id, { action: 'withdraw' });
      await moves.respond(b.id, customer.id, (await propose()).id, { action: 'decline' });
      const expired = await propose();
      await dataSource.manager.update(BookingReschedule, expired.id, { expiresAt: new Date(Date.now() - 1000) });
      await expect(moves.respond(b.id, customer.id, expired.id, { action: 'accept' })).rejects.toMatchObject({ status: 409 });
      expect(await moves.expire()).toBe(1);
      expect(await moves.expire()).toBe(0);
      const req = await propose();
      await book(b.welperId, adHocOfferingId, type.date, '12:00', '14:00').expect(201);
      await expect(moves.respond(b.id, customer.id, req.id, { action: 'accept' })).rejects.toThrow('conflict');
      expect(await dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id })).toMatchObject({
        scheduledDate: b.scheduledDate, paymentAuthorizationDueAt: b.paymentAuthorizationDueAt,
      });
    });

    it('rejects approval once an authorization worker claims the original, even before Stripe responds', async () => {
      const b = await accepted('2030-08-08');
      const moves = app.get(BookingRescheduleService);
      const proposal = await moves.request(b.id, customer.id, { date: '2030-08-09', time: '12:00' });
      const accept = () => moves.respond(b.id, b.welperId, proposal.id, { action: 'accept' });
      const repo = dataSource.getRepository(BookingRequest);
      for (const patch of [
        { paymentAuthorizationLeaseUntil: new Date(Date.now() + 60000) },
        { paymentAuthorizationLeaseUntil: null, paymentAuthorizationStatus: 'authorized' },
        { paymentAuthorizationStatus: 'scheduled', paymentAuthorizationAttemptCount: 1 },
        { paymentAuthorizationAttemptCount: 0, paymentAuthorizationDueAt: new Date(Date.now() - 1) },
      ]) {
        await repo.update(b.id, patch);
        await expect(accept()).rejects.toMatchObject({ status: 409 });
      }
      await repo.update(b.id, { paymentAuthorizationDueAt: b.paymentAuthorizationDueAt });
      expect((await repo.findOneByOrFail({ id: b.id })).scheduledDate).toBe(b.scheduledDate);
    });

    it('blocks approval during customer payment preparation and releases the claim on failure', async () => {
      const b = await accepted('2030-08-14');
      const moves = app.get(BookingRescheduleService);
      const req = await moves.request(b.id, b.welperId, { date: '2030-08-15', time: '10:00' });
      const approve = () => moves.respond(b.id, customer.id, req.id, { action: 'accept' });
      const payments = app.get(PaymentService);
      const stripe = jest.spyOn(payments as unknown as { requireStripe(): object }, 'requireStripe').mockReturnValue({});
      const quote = jest.spyOn(app.get(BookingTaxService), 'quoteAuthorizationHold').mockImplementationOnce(async () => {
        await expect(approve()).rejects.toMatchObject({ status: 409 });
        throw new Error('simulated quote failure');
      });
      try {
        await expect(payments.createBookingAuthorizationIntent(b.id, customer.id, 'customer')).rejects.toThrow('simulated quote failure');
        await expect(approve()).resolves.toEqual({ status: 'accepted' });
      } finally {
        quote.mockRestore();
        stripe.mockRestore();
      }
    });

    async function repeat(first: BookingRequest, ...later: BookingRequest[]) {
      const series = await dataSource.manager.save(BookingSeries, {
        customerId: first.customerId, welperId: first.welperId, firstBookingId: first.id, status: 'active',
        serviceOfferingId: first.serviceOfferingId, intervalWeeks: 1, startDate: first.scheduledDate!,
        startTime: '10:00', endTime: '12:00', durationMinutes: 120, timezoneName: first.timezoneName,
        confirmedThrough: '2030-12-31', maxVisits: 1 + later.length,
      });
      await dataSource.manager.update(BookingRequest, [first, ...later].map(row => row.id), { seriesId: series.id });
      return series;
    }

    it('keeps one occurrence through repeated moves, simultaneous approval and generator retries', async () => {
      const first = await accepted('2030-10-01');
      const second = await accepted('2030-10-08');
      const series = await repeat(first, second);
      const moves = app.get(BookingRescheduleService);
      const repo = dataSource.getRepository(BookingRequest);
      const sibling = await repo.findOneByOrFail({ id: second.id });
      const propose = (date: string) => moves.request(first.id, customer.id, { date, time: '13:00' });
      await expect(propose('2030-10-08')).rejects.toMatchObject({ status: 409 });
      for (const date of ['2030-10-03', '2030-10-05']) {
        const req = await propose(date);
        const approve = () => moves.respond(first.id, first.welperId, req.id, { action: 'accept' });
        const results = await Promise.allSettled([approve(), approve()]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      }
      const generate = () => app.get(BookingService).createSeriesVisit({
        seriesId: series.id, customerId: customer.id, welperId: first.welperId, offeringId: adHocOfferingId,
        answers: {}, notes: null, date: '2030-10-01', startTime: '10:00', endTime: '12:00',
        durationMinutes: 120, timezoneOffsetMinutes: null, timezoneName: first.timezoneName,
      });
      expect(await Promise.all([generate(), generate()])).toEqual([{ skipped: 'exists' }, { skipped: 'exists' }]);
      await expect(repo.update(second.id, { seriesOccurrenceDate: '2030-10-01' })).rejects.toMatchObject({ code: '23505' });
      expect(await repo.findOneByOrFail({ id: second.id })).toEqual(sibling);
      expect(await repo.findOneByOrFail({ id: first.id })).toMatchObject({
        seriesOccurrenceDate: '2030-10-01', scheduledDate: '2030-10-05', paymentAuthorizationStatus: 'scheduled',
        paymentAuthorizationDueAt: new Date('2030-10-02T17:00Z'), paymentAuthorizationAttemptCount: 0,
      });
      expect(await dataSource.manager.countBy(BookingPayment, { bookingId: first.id })).toBe(0);
      const details = await app.get(BookingSeriesService).getForUser(series.id, customer.id);
      expect(details.visits).toMatchObject([
        { bookingId: first.id, originalDate: '2030-10-01', date: '2030-10-05', startTime: '13:00', endTime: '15:00' },
        { bookingId: second.id, date: '2030-10-08' },
      ]);
      await expect(moves.request(second.id, customer.id, { date: '2030-10-04', time: '15:00' }))
        .rejects.toMatchObject({ status: 409 });
    });

    it('rechecks active series, adjacent moves and payment coverage before approving a held visit', async () => {
      const { b, hold } = await authorized('2030-11-01', '2030-11-05T21:00Z');
      const next = await accepted('2030-11-08');
      const series = await repeat(b, next);
      const moves = app.get(BookingRescheduleService);
      const verify = jest.spyOn(app.get(PaymentService), 'verifyRescheduleHold').mockResolvedValue(undefined);
      try {
        const request = (date: string) => moves.request(b.id, b.welperId, { date, time: '10:00' });
        await expect(request('2030-11-05')).rejects.toMatchObject({ status: 409 });
        const req = await request('2030-11-04');
        await moves.respond(b.id, customer.id, req.id, { action: 'accept' });
        expect(verify).toHaveBeenCalledTimes(1);
        expect(await dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id })).toMatchObject({
          seriesOccurrenceDate: '2030-11-01', scheduledDate: '2030-11-04', timezoneOffsetMinutes: -300,
          paymentAuthorizationStatus: 'authorized', paymentAuthorizationAttemptCount: 1,
        });
        expect(await dataSource.manager.findBy(BookingPayment, { bookingId: b.id })).toMatchObject([
          { id: hold.id, stripePaymentIntentId: hold.stripePaymentIntentId, updatedAt: hold.updatedAt },
        ]);
        const pending = await request('2030-11-03');
        await dataSource.manager.update(BookingSeries, series.id, { status: 'ended' });
        await expect(moves.respond(b.id, customer.id, pending.id, { action: 'accept' })).rejects.toMatchObject({ status: 409 });
        expect(verify).toHaveBeenCalledTimes(1);
        expect(await moves.expire()).toBe(1);
      } finally {
        verify.mockRestore();
      }
    });

    it('invalidates a pending move on repricing and rejects dates beyond the confirmed period', async () => {
      const first = await accepted('2030-12-30');
      await repeat(first);
      const moves = app.get(BookingRescheduleService);
      const service = app.get(BookingService);
      await dataSource.manager.update(BookingRequest, first.id, { hourlyRate: 20 });
      const propose = (date: string) => moves.request(first.id, customer.id, { date, time: '12:30' });
      await expect(propose('2031-01-01')).rejects.toMatchObject({ status: 409 });
      const proposal = await propose('2030-12-30');
      expect(await service.repriceSeriesVisit(first.id, '2030-12-30')).not.toBeNull();
      await expect(moves.respond(first.id, first.welperId, proposal.id, { action: 'accept' }))
        .rejects.toMatchObject({ status: 409 });
    });

    it('excludes orphaned series visits and bookings linked to a marketplace job', async () => {
      const b = await accepted('2030-08-16');
      const moves = app.get(BookingRescheduleService);
      const repo = dataSource.getRepository(BookingRequest);
      const target = { date: '2030-08-17', time: '11:00' };
      await repo.update(b.id, { seriesId: randomUUID() });
      expect(await moves.detail(b.id, b.welperId)).toEqual({ reschedule: null, rescheduleUnavailable: 'series' });
      await expect(moves.request(b.id, b.welperId, target)).rejects.toMatchObject({ status: 409 });
      await repo.update(b.id, { seriesId: null });
      const jobs = dataSource.getRepository(JobPosting);
      const categoryId = categoryIds[0];
      const job = await jobs.save(jobs.create({
        customerId: customer.id, categoryId, subcategoryId: categoryId, serviceQuestionCategoryId: categoryId,
        title: 'Test job', description: 'Test', locationAddress: 'Test', bookingId: b.id,
        scheduledDate: '2030-08-16', scheduledStartTime: '10:00', scheduledEndTime: '12:00',
        durationMinutes: 120, expiresAt: new Date('2030-08-16T00:00:00Z'),
      }));
      try {
        expect(await moves.detail(b.id, customer.id)).toEqual({ reschedule: null, rescheduleUnavailable: 'marketplace' });
        await expect(moves.request(b.id, customer.id, target)).rejects.toMatchObject({ status: 409 });
      } finally {
        await jobs.delete(job.id);
      }
    });

    it('closes a proposal atomically on cancellation without a rescheduling fee', async () => {
      const b = await accepted('2030-08-12');
      const moves = app.get(BookingRescheduleService);
      const req = await moves.request(b.id, b.welperId, { date: '2030-08-13', time: '11:00' });
      await app.get(BookingService).cancel(b.id, customer.id, 'customer');
      expect((await dataSource.manager.findOneByOrFail(BookingReschedule, { id: req.id })).status).toBe('expired');
      await expect(moves.respond(b.id, customer.id, req.id, { action: 'accept' })).rejects.toMatchObject({ status: 409 });
      expect((await dataSource.manager.findOneByOrFail(BookingRequest, { id: b.id })).cancellationFeeCents).toBe(0);
    });

    it('caps short-notice requests at the local start and excludes the first visit of a series', async () => {
      const service = app.get(BookingService);
      const dto = {
        welperId: adHocWelper.id, offeringId: adHocOfferingId, answers: {},
        scheduledDate: '2030-07-30', scheduledStartTime: '10:00', scheduledEndTime: '12:00',
        durationMinutes: 120, timezoneName: 'America/Toronto',
      };
      const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-07-30T08:00:00Z'));
      try {
        const direct = await service.create(customer.id, dto);
        expect(direct.requestExpiresAt).toBe('2030-07-30T14:00:00.000Z');
        const series = await service.create(customer.id, { ...dto, scheduledDate: '2030-07-31' }, 'series');
        expect(series.requestExpiresAt).toBeNull();
      } finally {
        clock.mockRestore();
      }
    });

    it('expires once, protects in-flight acceptance, and frees the slot before cleanup without a payment', async () => {
      const create = () => book(adHocWelper.id, adHocOfferingId, '2030-07-29', '10:00', '12:00');
      const before = Date.now();
      const { body } = await create().expect(201);
      const submitted = Date.parse(body.requestExpiresAt) - 86400000;
      expect(submitted).toBeGreaterThanOrEqual(before);
      expect(submitted).toBeLessThanOrEqual(Date.now());
      const repo = dataSource.getRepository(BookingRequest);
      const service = app.get(BookingService);
      const payments = app.get(PaymentService);
      const prepare = jest.spyOn(payments, 'prepareAuthorizationForAcceptance');
      const release = jest.spyOn(payments, 'onBookingCanceled');
      const background = jest.spyOn(app.get(BackgroundCheckService), 'assertCanAcceptBookings').mockResolvedValue(undefined);
      try {
        await dataSource.getRepository(WelperProfile).update({ welperId: adHocWelper.id }, {
          payoutMethodChoice: PayoutMethodChoice.STRIPE,
        });
        await repo.update(body.id, {
          requestExpiresAt: new Date(Date.now() - 1000),
          paymentAuthorizationLeaseUntil: new Date(Date.now() + 60000),
        });
        expect(await service.expireDueRequests()).toBe(0);
        await repo.update(body.id, { paymentAuthorizationLeaseUntil: null });
        await expect(service.accept(body.id, adHocWelper.id, 'welper')).rejects.toThrow('expired');
        await expect(service.decline(body.id, adHocWelper.id)).rejects.toThrow('expired');
        const upcoming = await service.findAll(customer.id, 'customer', { group: 'upcoming' });
        const history = await service.findAll(customer.id, 'customer', { group: 'cancelled' });
        expect(upcoming.data.some(item => item.id === body.id)).toBe(false);
        expect(history.data.find(item => item.id === body.id)?.cancellationSource).toBe('request_expired');
        expect(upcoming.groupCounts?.cancelled).toBe(history.total);
        const replacement = await create().expect(201);
        await repo.update(replacement.body.id, { requestExpiresAt: null });
        expect(await service.expireDueRequests()).toBe(1);
        expect(await service.expireDueRequests()).toBe(0);
        expect(await repo.findOneByOrFail({ id: body.id })).toMatchObject({
          status: 'cancelled', cancellationSource: 'request_expired', cancellationFeeCents: 0, cancelledBy: null,
        });
        expect(prepare).not.toHaveBeenCalled();
        expect(release).not.toHaveBeenCalled();
      } finally {
        prepare.mockRestore();
        release.mockRestore();
        background.mockRestore();
      }
    });

    it('allows retry after a failure but only one acceptance can prepare a hold at a time', async () => {
      const { body } = await book(adHocWelper.id, adHocOfferingId, '2030-07-24', '10:00', '12:00').expect(201);
      await dataSource.getRepository(WelperProfile).update({ welperId: adHocWelper.id }, {
        payoutMethodChoice: PayoutMethodChoice.STRIPE,
      });
      const accept = () => app.get(BookingService).accept(body.id, adHocWelper.id, 'welper');
      const background = jest.spyOn(app.get(BackgroundCheckService), 'assertCanAcceptBookings').mockResolvedValue(undefined);
      const payments = app.get(PaymentService);
      const release = jest.spyOn(payments, 'onBookingCanceled');
      let overlap: unknown;
      const prepare = jest.spyOn(payments, 'prepareAuthorizationForAcceptance')
        .mockRejectedValueOnce(new Error('temporary failure'))
        .mockImplementationOnce(async () => {
          await dataSource.getRepository(BookingRequest).update(body.id, { requestExpiresAt: new Date(Date.now() - 1) });
          expect(await app.get(BookingService).expireDueRequests()).toBe(0);
          overlap = await accept().catch(error => error);
          return 'scheduled' as const;
        })
        .mockResolvedValue('scheduled');
      try {
        await expect(accept()).rejects.toThrow('temporary failure');
        const result = await accept().catch(error => error);
        expect(prepare).toHaveBeenCalledTimes(2);
        expect(overlap).toMatchObject({ status: 409 });
        expect(result).toMatchObject({ status: 'accepted' });
        await expect(accept()).resolves.toMatchObject({ status: 'accepted' });
        expect(prepare).toHaveBeenCalledTimes(2);
        expect(release).not.toHaveBeenCalled();
      } finally {
        prepare.mockRestore();
        release.mockRestore();
        background.mockRestore();
      }
    });

    it.each([true, false])('preserves a recurring visit cancellation during payment preparation (success: %s)', async (success) => {
      const payments = app.get(PaymentService);
      const repo = dataSource.getRepository(BookingRequest);
      const seriesId = randomUUID();
      const prepare = jest.spyOn(payments, 'prepareAuthorizationForAcceptance').mockImplementationOnce(async (id) => {
        await repo.update(id, {
          status: BookingRequestStatus.CANCELLED, cancellationSource: 'customer', cancelledAt: new Date(),
        });
        if (!success) throw new Error('authorization failed');
        return 'scheduled' as const;
      });
      try {
        const result = await app.get(BookingService).createSeriesVisit({
          seriesId, customerId: customer.id, welperId: adHocWelper.id, offeringId: adHocOfferingId,
          answers: {}, notes: null, date: success ? '2030-07-10' : '2030-07-17',
          startTime: '10:00', endTime: '11:00', durationMinutes: 60,
          timezoneOffsetMinutes: null, timezoneName: 'America/Toronto',
        });
        expect(prepare).toHaveBeenCalledTimes(1);
        expect(await repo.findOneByOrFail({ seriesId })).toMatchObject({
          requestExpiresAt: null,
          status: BookingRequestStatus.CANCELLED, cancellationSource: 'customer', acceptedAt: null,
          paymentAuthorizationStatus: 'canceled',
        });
        expect(result).toEqual({ skipped: 'exists' });
      } finally {
        prepare.mockRestore();
      }
    });
  });

  it('serializes simultaneous requests and allows an adjacent visit', async () => {
    const submit = () => book(adHocWelper.id, adHocOfferingId, BLACKOUT_DATE, '09:00', '11:00');
    const responses = await Promise.all([submit(), submit()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);
    await book(adHocWelper.id, adHocOfferingId, BLACKOUT_DATE, '11:00', '13:00').expect(201);
  });

  it('returns only free intervals, with pending visits and time off excluded', async () => {
    const { body } = await openings(adHocWithBlackout.id).expect(200);
    expect(body.flexible).toBe(true);
    expect(body.days).toHaveLength(14);
    expect(body.days[0]).toEqual({
      date: DATE,
      windows: [{ startTime: '00:00', endTime: '10:00' }, { startTime: '12:00', endTime: '23:59' }],
    });
    expect(body.days[1].windows).toEqual([]);
    expect(JSON.stringify(body)).not.toContain(customer.id);
    await openings(adHocWithBlackout.id, '2030-02-30').expect(400);
  });

  it('keeps time off when changing and removing all weekly hours', async () => {
    const service = app.get(AvailabilityService);
    const id = adHocWithBlackout.id;
    const slot = {
      dayOfWeek: DayOfWeek.TUESDAY, startTime: '09:00', endTime: '17:00',
      recurringPattern: RecurringPattern.WEEKLY, available: true,
    };
    await service.update(id, [slot], id);
    const { body } = await openings(id).expect(200);
    expect(body.flexible).toBe(false);
    expect(body.days[0].windows).toEqual([]);
    expect(body.days[1].windows).toEqual([]);
    expect(body.days[8].windows).toEqual([{ startTime: '09:00', endTime: '17:00' }]);
    await service.update(id, [{ ...slot, endTime: '16:00' }], id);
    expect(await service.isSlotAvailable(id, BLACKOUT_DATE, '10:00', '11:00')).toBe(false);
    await service.update(id, [], id);
    expect(await service.findExceptionsByWelperId(id)).toHaveLength(1);
    expect(await service.isSlotAvailable(id, BLACKOUT_DATE, '10:00', '11:00')).toBe(false);
    expect(await service.isSlotAvailable(id, DATE, '10:00', '11:00')).toBe(true);
  });

  it('splits flexible hours around private time off and allows adjacent visits', async () => {
    const service = app.get(AvailabilityService);
    const id = adHocWithBlackout.id;
    const date = '2030-02-01';
    const input = { calendarId: id, date, available: false, startTime: '13:00', endTime: '14:00' };
    for (const invalid of [{ endTime: undefined }, { endTime: '12:59' }, { endDate: '2030-02-02' }]) {
      await expect(service.createException(id, { ...input, ...invalid })).rejects.toThrow(/start and a later end/);
    }
    const block = await service.createException(id, { ...input, reason: 'private break' });
    try {
      const { body } = await openings(id, date).expect(200);
      expect(body.days[0].windows).toEqual([
        { startTime: '00:00', endTime: '13:00' }, { startTime: '14:00', endTime: '23:59' },
      ]);
      expect(JSON.stringify(body)).not.toContain('private break');
      await book(id, blackoutOfferingId, date, '12:00', '14:00').expect(400);
      await book(id, blackoutOfferingId, date, '11:00', '13:00').expect(201);
      await book(id, blackoutOfferingId, date, '14:00', '16:00').expect(201);
    } finally {
      await service.deleteException(id, block.id);
    }
    expect(await service.isSlotAvailable(id, date, '13:00', '14:00')).toBe(true);
  });

  it('keeps calendar subscriptions private, up to date and revocable', async () => {
    const api = request(app.getHttpServer());
    const path = '/api/calendar/subscription';
    const auth = (user: UserAccount) => 'Bearer ' + authHelper.generateAccessToken({
      id: user.id, email: user.email, accountType: user.accountType,
    });
    const enable = (user: UserAccount) => api.post(path).set('Authorization', auth(user)).expect(201);
    const feed = (key: string) => api.get('/api/calendar/visits.ics').query({ key });
    await api.get(path).expect(401);
    await api.post(path).expect(401);
    await api.delete(path).expect(401);
    await feed('invalid').expect(404);
    const status = async () => (await api.get(path).set('Authorization', auth(customer)).expect(200)).body;
    const { body: { key } } = await enable(customer);
    expect((await enable(customer)).body.key).toBe(key);
    expect((await api.get(path).set('Authorization', auth(customer))).body.key).toBe(key);
    const { body: { key: other } } = await enable(regularWelper);
    const { body: { key: welper } } = await enable(adHocWelper);
    await feed(key.slice(0, -1) + (key.endsWith('a') ? 'b' : 'a')).expect(404);
    expect((await status()).lastRequestedAt).toBeNull();
    const { body: booking } = await book(adHocWelper.id, adHocOfferingId, '2030-07-01', '10:00', '12:00').expect(201);
    const repo = dataSource.getRepository(BookingRequest);
    expect((await feed(key).expect(200)).text).not.toContain(booking.id);
    expect(Date.parse((await status()).lastRequestedAt)).toBeGreaterThan(0);
    await repo.update(booking.id, { status: BookingRequestStatus.ACCEPTED });
    for (const access of [key, welper]) {
      const { text } = await feed(access).expect(200).expect('Content-Type', /text\/calendar/).expect('Cache-Control', /no-store/);
      expect(text).toContain('UID:' + booking.id + '@welpco.com');
      expect(text).toContain('DTSTART:20300701T140000Z');
      expect(text).toContain('DTEND:20300701T160000Z');
      expect(text).not.toMatch(/LOCATION|ATTENDEE|DESCRIPTION|Casey|example.test/);
      expect(text).not.toContain(customer.id);
      expect(text).not.toContain(access);
      expect(text.replace(/\r\n /g, '')).toContain('URL:http://localhost:8080/dashboard/bookings/' + booking.id);
      for (const line of text.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    }
    expect((await feed(other).expect(200)).text).not.toContain(booking.id);
    await app.get(AuthService).changePassword(adHocWelper.id, {
      currentPassword: 'Irrelevant1!', newPassword: 'UpdatedForTest123!',
    });
    await feed(welper).expect(404);
    const replacement = await app.get(CalendarSubscriptionService).get(adHocWelper.id);
    expect((await feed(replacement.key!).expect(200)).text).toContain('UID:' + booking.id + '@welpco.com');
    await feed(key).expect(200);
    await repo.update(booking.id, { status: BookingRequestStatus.CANCELLED });
    expect((await feed(key).expect(200)).text).not.toContain(booking.id);
    await api.delete(path).set('Authorization', auth(customer)).expect(200);
    await feed(key).expect(404);
    await feed(replacement.key!).expect(200);
    expect((await enable(customer)).body.key).not.toBe(key);
    expect((await status()).lastRequestedAt).toBeNull();
    await feed(key).expect(404);
    await dataSource.getRepository(UserAccount).update(regularWelper.id, { status: AccountStatus.SUSPENDED });
    await feed(other).expect(404);
  });
});
