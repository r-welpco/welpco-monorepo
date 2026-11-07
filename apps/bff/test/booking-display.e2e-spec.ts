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
import { ServiceOffering } from '../src/domains/profile-management/entities/service-offering.entity';
import { ServiceCategory } from '../src/domains/content-management/entities/service-category.entity';
import {
  BookingRequest,
  BookingRequestStatus,
} from '../src/domains/booking/entities/booking-request.entity';
import { TestAuthHelper } from './helpers/test-auth.helper';

/**
 * B1 (mobile Phase 2): the customer's booking list and detail carry the
 * welper's display name and photo and the booked offering's label, so the
 * app doesn't fetch a profile per row.
 *
 * Runs the real service and repositories against the test Postgres. Seeds
 * its own rows (real UUIDs) and removes them afterwards.
 */
describe('Booking welper/offering display info (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const authHelper = new TestAuthHelper();
  const run = randomUUID().slice(0, 8);

  const userIds: string[] = [];
  const categoryIds: string[] = [];
  const offeringIds: string[] = [];
  const bookingIds: string[] = [];
  const welperProfileIds: string[] = [];

  let customer: UserAccount;
  let welper: UserAccount;
  let welperWithoutProfile: UserAccount;
  let parentName: string;
  let childName: string;
  let bookingWithProfile: BookingRequest;
  let bookingWithoutProfile: BookingRequest;
  const PHOTO_URL = `https://cdn.example.test/welpers/${run}.jpg`;

  const seedUser = async (accountType: AccountType): Promise<UserAccount> => {
    const repo = dataSource.getRepository(UserAccount);
    const user = await repo.save(
      repo.create({
        email: `e2e-bkdisp-${run}-${userIds.length}@example.test`,
        passwordHash: await bcrypt.hash('Irrelevant1!', 4),
        accountType,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        signupCompleted: true,
        selectedRole:
          accountType === AccountType.WELPER ? SelectedRole.WELPER : SelectedRole.CUSTOMER,
        authVersion: 0,
      }),
    );
    userIds.push(user.id);
    return user;
  };

  const tokenFor = (user: UserAccount) =>
    authHelper.generateAccessToken({
      id: user.id,
      email: user.email,
      accountType: user.accountType,
    });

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

    customer = await seedUser(AccountType.CUSTOMER);
    welper = await seedUser(AccountType.WELPER);
    welperWithoutProfile = await seedUser(AccountType.WELPER);

    const categoryRepo = dataSource.getRepository(ServiceCategory);
    parentName = `E2E Care ${run}`;
    childName = `E2E Babysitter ${run}`;
    const parent = await categoryRepo.save(
      categoryRepo.create({ name: parentName, level: 1, isActive: true }),
    );
    categoryIds.push(parent.id);
    const child = await categoryRepo.save(
      categoryRepo.create({ name: childName, level: 2, parentId: parent.id, isActive: true }),
    );
    categoryIds.push(child.id);

    const profileRepo = dataSource.getRepository(WelperProfile);
    const profile = await profileRepo.save(
      profileRepo.create({
        welperId: welper.id,
        firstName: 'Jane',
        lastName: 'doe',
        profilePhotoUrl: PHOTO_URL,
      }),
    );
    welperProfileIds.push(profile.id);

    const offeringRepo = dataSource.getRepository(ServiceOffering);
    // Top-level category with exactly one subcategory → "Parent · Child".
    const offeringWithSub = await offeringRepo.save(
      offeringRepo.create({
        welperId: welper.id,
        serviceCategoryId: parent.id,
        subcategoryIds: [child.id],
        serviceDescription: 'e2e offering',
        hourlyRate: 30,
        experienceYears: 2,
        active: true,
      }),
    );
    // Offering whose category is itself a subcategory → "Parent · Child".
    // Inactive on purpose: bookings outlive offerings.
    const offeringOnChild = await offeringRepo.save(
      offeringRepo.create({
        welperId: welperWithoutProfile.id,
        serviceCategoryId: child.id,
        subcategoryIds: [],
        serviceDescription: 'e2e offering 2',
        hourlyRate: 25,
        experienceYears: 1,
        active: false,
      }),
    );
    offeringIds.push(offeringWithSub.id, offeringOnChild.id);

    const bookingRepo = dataSource.getRepository(BookingRequest);
    bookingWithProfile = await bookingRepo.save(
      bookingRepo.create({
        customerId: customer.id,
        welperId: welper.id,
        serviceOfferingId: offeringWithSub.id,
        status: BookingRequestStatus.PENDING,
        answers: {},
      }),
    );
    bookingWithoutProfile = await bookingRepo.save(
      bookingRepo.create({
        customerId: customer.id,
        welperId: welperWithoutProfile.id,
        serviceOfferingId: offeringOnChild.id,
        status: BookingRequestStatus.PENDING,
        answers: {},
      }),
    );
    bookingIds.push(bookingWithProfile.id, bookingWithoutProfile.id);
  }, 30000);

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (bookingIds.length) await dataSource.getRepository(BookingRequest).delete(bookingIds);
      if (offeringIds.length) await dataSource.getRepository(ServiceOffering).delete(offeringIds);
      if (welperProfileIds.length) {
        await dataSource.getRepository(WelperProfile).delete(welperProfileIds);
      }
      // Child before parent (parent_id FK).
      for (const id of [...categoryIds].reverse()) {
        await dataSource.getRepository(ServiceCategory).delete(id);
      }
      if (userIds.length) {
        await dataSource.getRepository(UserAccount).delete({ id: In(userIds) });
      }
    }
    if (app) await app.close();
  });

  it('GET /api/bookings (customer) includes welper name, photo and offering label', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/bookings')
      .set('Authorization', `Bearer ${tokenFor(customer)}`)
      .expect(200);

    expect(res.body.total).toBe(2);
    const byId = new Map<string, Record<string, unknown>>(
      res.body.data.map((b: Record<string, unknown>) => [b.id as string, b]),
    );

    expect(byId.get(bookingWithProfile.id)).toMatchObject({
      welperDisplayName: 'Jane D.',
      welperPhotoUrl: PHOTO_URL,
      offeringLabel: `${parentName} · ${childName}`,
    });
    expect(byId.get(bookingWithoutProfile.id)).toMatchObject({
      welperDisplayName: null,
      welperPhotoUrl: null,
      offeringLabel: `${parentName} · ${childName}`,
    });
  });

  it('GET /api/bookings/:id (customer) includes the same fields', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/bookings/${bookingWithProfile.id}`)
      .set('Authorization', `Bearer ${tokenFor(customer)}`)
      .expect(200);

    expect(res.body).toMatchObject({
      id: bookingWithProfile.id,
      welperId: welper.id,
      welperDisplayName: 'Jane D.',
      welperPhotoUrl: PHOTO_URL,
      offeringLabel: `${parentName} · ${childName}`,
    });
  });

  it('GET /api/bookings/:id (welper) carries the fields too and keeps the welper actions', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/bookings/${bookingWithProfile.id}`)
      .set('Authorization', `Bearer ${tokenFor(welper)}`)
      .expect(200);

    expect(res.body.welperDisplayName).toBe('Jane D.');
    expect(res.body.offeringLabel).toBe(`${parentName} · ${childName}`);
    expect(res.body.availableActions).toEqual(expect.arrayContaining(['accept', 'decline']));
  });
});
