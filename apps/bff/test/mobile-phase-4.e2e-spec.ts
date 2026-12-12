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
import { WelperProfile } from '../src/domains/profile-management/entities/welper-profile.entity';
import { CustomerProfile } from '../src/domains/profile-management/entities/customer-profile.entity';
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import { BookingRequest, BookingRequestStatus } from '../src/domains/booking/entities/booking-request.entity';
import { ChatThread } from '../src/domains/communication/entities/chat-thread.entity';
import { Message } from '../src/domains/communication/entities/message.entity';
import { NotificationPreference, PushDevice } from '../src/domains/notification/entities';
import { NotificationService } from '../src/domains/notification/notification.service';
import { S3UrlPresignerService } from '../src/clients/s3';
import { TestAuthHelper } from './helpers/test-auth.helper';

/**
 * Mobile Phase 4 endpoints (docs/mobile-phase-4-plan.md): push devices, the
 * push preference, chat inbox role + newest-first paging, and the receipt
 * photo presign. Seeds its own rows and removes them afterwards; the
 * presigner and notification fan-out are stubbed so nothing leaves the process.
 */
describe('Mobile Phase 4 (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const authHelper = new TestAuthHelper();
  const run = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  let categoryId: string;
  let offeringId: string;
  let bookingId: string;
  let customer: UserAccount;
  let welper: UserAccount;
  let otherWelper: UserAccount;

  const token = (user: UserAccount) =>
    `Bearer ${authHelper.generateAccessToken({ id: user.id, email: user.email, accountType: user.accountType })}`;
  const http = () => request(app.getHttpServer());
  const deviceToken = (n: number) => `ExponentPushToken[e2e${run}${n}xxxxxxxxxx]`;

  const seedUser = async (accountType: AccountType): Promise<UserAccount> => {
    const repo = dataSource.getRepository(UserAccount);
    const user = await repo.save(
      repo.create({
        email: `e2e-p4-${run}-${userIds.length}@example.test`,
        passwordHash: await bcrypt.hash('Irrelevant1!', 4),
        accountType,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        signupCompleted: true,
        selectedRole: accountType === AccountType.WELPER ? SelectedRole.WELPER : SelectedRole.CUSTOMER,
        authVersion: 0,
      }),
    );
    userIds.push(user.id);
    return user;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    dataSource = app.get(DataSource);

    jest.spyOn(app.get(NotificationService), 'send').mockResolvedValue(null);
    const presigner = app.get(S3UrlPresignerService);
    jest.spyOn(presigner, 'isConfigured').mockReturnValue(true);
    jest.spyOn(presigner, 'presignPut').mockResolvedValue('https://storage.example.test/put');

    customer = await seedUser(AccountType.CUSTOMER);
    welper = await seedUser(AccountType.WELPER);
    otherWelper = await seedUser(AccountType.WELPER);
    await dataSource.getRepository(CustomerProfile).save(
      dataSource.getRepository(CustomerProfile).create({ customerId: customer.id, firstName: 'Casey', lastName: 'Customer' }),
    );
    for (const w of [welper, otherWelper]) {
      await dataSource.getRepository(WelperProfile).save(
        dataSource.getRepository(WelperProfile).create({ welperId: w.id, firstName: 'Wren', lastName: 'Welper' }),
      );
    }
    const category = await dataSource
      .getRepository(ServiceCategory)
      .save(dataSource.getRepository(ServiceCategory).create({ name: `E2E P4 ${run}`, level: 1, isActive: true }));
    categoryId = category.id;
    const offering = await dataSource.getRepository(ServiceOffering).save(
      dataSource.getRepository(ServiceOffering).create({
        welperId: welper.id,
        serviceCategoryId: categoryId,
        subcategoryIds: [],
        serviceDescription: 'e2e phase 4 offering',
        hourlyRate: 30,
        experienceYears: 1,
        active: true,
      }),
    );
    offeringId = offering.id;
    const booking = await dataSource.getRepository(BookingRequest).save(
      dataSource.getRepository(BookingRequest).create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringId,
        answers: {},
        status: BookingRequestStatus.PENDING,
        scheduledDate: '2030-01-14',
        scheduledStartTime: '09:00',
        scheduledEndTime: '11:00',
        hourlyRate: '30',
      } as unknown as Partial<BookingRequest>),
    );
    bookingId = booking.id;
  }, 30000);

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      const threads = await dataSource.getRepository(ChatThread).find({ where: { bookingId } });
      if (threads.length) {
        await dataSource.getRepository(Message).delete({ chatThreadId: In(threads.map((t) => t.id)) });
        await dataSource.getRepository(ChatThread).delete(threads.map((t) => t.id));
      }
      if (bookingId) await dataSource.getRepository(BookingRequest).delete(bookingId);
      if (offeringId) await dataSource.getRepository(ServiceOffering).delete(offeringId);
      if (categoryId) await dataSource.getRepository(ServiceCategory).delete(categoryId);
      await dataSource.getRepository(PushDevice).delete({ userId: In(userIds) });
      await dataSource.getRepository(NotificationPreference).delete({ userId: In(userIds) });
      await dataSource.getRepository(WelperProfile).delete({ welperId: In(userIds) });
      await dataSource.getRepository(CustomerProfile).delete({ customerId: In(userIds) });
      await dataSource.getRepository(UserAccount).delete(userIds);
    }
    await app?.close();
  });

  describe('push devices', () => {
    it('registers a device, and moves a shared token to whoever signs in last', async () => {
      await http().post('/api/devices').set('Authorization', token(customer)).send({ token: deviceToken(1), platform: 'ios', locale: 'fr' }).expect(204);
      await http().post('/api/devices').set('Authorization', token(welper)).send({ token: deviceToken(1), platform: 'ios' }).expect(204);
      const rows = await dataSource.getRepository(PushDevice).find({ where: { token: deviceToken(1) } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.userId).toBe(welper.id);
    });

    it('only lets the owner unregister', async () => {
      await http().post('/api/devices/unregister').set('Authorization', token(customer)).send({ token: deviceToken(1) }).expect(204);
      expect(await dataSource.getRepository(PushDevice).count({ where: { token: deviceToken(1) } })).toBe(1);
      await http().post('/api/devices/unregister').set('Authorization', token(welper)).send({ token: deviceToken(1) }).expect(204);
      expect(await dataSource.getRepository(PushDevice).count({ where: { token: deviceToken(1) } })).toBe(0);
    });

    it('rejects anything that is not an Expo push token, and anonymous calls', async () => {
      await http().post('/api/devices').set('Authorization', token(customer)).send({ token: 'fcm-123', platform: 'android' }).expect(400);
      await http().post('/api/devices').set('Authorization', token(customer)).send({ token: deviceToken(2), platform: 'web' }).expect(400);
      await http().post('/api/devices').send({ token: deviceToken(2), platform: 'ios' }).expect(401);
    });
  });

  describe('push preference', () => {
    it('defaults on and saves per category', async () => {
      const before = await http().get('/api/notifications/preferences').set('Authorization', token(customer)).expect(200);
      expect(before.body.find((p: { category: string }) => p.category === 'message').pushEnabled).toBe(true);

      const after = await http()
        .put('/api/notifications/preferences')
        .set('Authorization', token(customer))
        .send({ preferences: [{ category: 'message', pushEnabled: false }] })
        .expect(200);
      const message = after.body.find((p: { category: string }) => p.category === 'message');
      expect(message).toMatchObject({ pushEnabled: false, emailEnabled: true, smsEnabled: true });
    });
  });

  describe('chat', () => {
    it('sends, then lists newest first with order=desc', async () => {
      for (const content of ['first', 'second', 'third']) {
        await http().post(`/api/bookings/${bookingId}/chat/messages`).set('Authorization', token(customer)).send({ content }).expect(201);
      }
      const desc = await http()
        .get(`/api/bookings/${bookingId}/chat/messages?order=desc&limit=2`)
        .set('Authorization', token(welper))
        .expect(200);
      expect(desc.body.data.map((m: { content: string }) => m.content)).toEqual(['third', 'second']);
      expect(desc.body.totalPages).toBe(2);

      const asc = await http().get(`/api/bookings/${bookingId}/chat/messages?limit=2`).set('Authorization', token(welper)).expect(200);
      expect(asc.body.data.map((m: { content: string }) => m.content)).toEqual(['first', 'second']);

      await http().get(`/api/bookings/${bookingId}/chat/messages?order=newest`).set('Authorization', token(welper)).expect(400);
    });

    it("tells each side which role they hold in the inbox", async () => {
      const mine = await http().get('/api/chat/inbox').set('Authorization', token(customer)).expect(200);
      expect(mine.body.find((i: { bookingId: string }) => i.bookingId === bookingId).myRole).toBe('customer');
      const theirs = await http().get('/api/chat/inbox').set('Authorization', token(welper)).expect(200);
      expect(theirs.body.find((i: { bookingId: string }) => i.bookingId === bookingId).myRole).toBe('welper');
    });
  });

  describe('receipt photo presign', () => {
    const presign = (user: UserAccount) =>
      http()
        .post(`/api/bookings/${bookingId}/service-receipt/evidence/presign`)
        .set('Authorization', token(user))
        .send({ contentType: 'image/jpeg', sizeBytes: 1024 });

    it('refuses before the job is in progress, and for another welper or a customer', async () => {
      await presign(welper).expect(400);
      await dataSource.getRepository(BookingRequest).update(bookingId, { status: BookingRequestStatus.IN_PROGRESS });
      await presign(otherWelper).expect(403);
      await presign(customer).expect(403);
    });

    it('hands the booking welper a key in their booking namespace', async () => {
      const res = await presign(welper).expect(200);
      expect(res.body.key).toMatch(new RegExp(`^receipts/${welper.id}/${bookingId}/[0-9a-f-]{36}\\.jpg$`));
      expect(res.body.uploadUrl).toBe('https://storage.example.test/put');
    });

    it('accepts photos only', async () => {
      await http()
        .post(`/api/bookings/${bookingId}/service-receipt/evidence/presign`)
        .set('Authorization', token(welper))
        .send({ contentType: 'application/pdf' })
        .expect(400);
    });
  });
});
