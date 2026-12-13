import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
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
import { EmailService } from '../src/domains/user-management/email/email.service';
import { SENSITIVE_USER_FIELDS } from '../src/test/fixtures/user-account.fixture';
import { TestAuthHelper } from './helpers/test-auth.helper';

/**
 * Regression coverage for three BFF auth/users security fixes. Unlike most
 * e2e specs this one runs the real guards, orchestrator and repositories, so
 * it seeds its own rows (real UUIDs) into the test Postgres and removes them
 * afterwards.
 *
 *  S1 — `POST /auth/signup/begin` must not resume someone else's unfinished
 *       signup without the original password.
 *  S2 — `/users/me` and `/auth/signup/finish` must not return the raw
 *       `UserAccount` entity (passwordHash, authVersion, Stripe ids, …).
 *  S3 — the domain-layer auth/users controllers must not be mounted.
 */
describe('BFF auth/users security (e2e)', () => {
  let app: INestApplication;
  let userRepo: Repository<UserAccount>;
  const authHelper = new TestAuthHelper();
  const run = randomUUID().slice(0, 8);
  const PASSWORD = 'OriginalPass1!';
  const createdIds: string[] = [];

  const seedUser = async (
    overrides: Partial<UserAccount>,
  ): Promise<UserAccount> => {
    const user = await userRepo.save(
      userRepo.create({
        email: `e2e-sec-${run}-${createdIds.length}@example.test`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        accountType: AccountType.CUSTOMER,
        status: AccountStatus.ACTIVE,
        emailVerified: true,
        signupCompleted: true,
        selectedRole: SelectedRole.CUSTOMER,
        stripeCustomerId: 'cus_e2e_secret',
        stripeDefaultPaymentMethodId: 'pm_e2e_secret',
        statusChangedByAdminId: randomUUID(),
        statusChangeReasonCode: 'e2e',
        statusChangeReasonDetail: 'internal note',
        authVersion: 0,
        ...overrides,
      }),
    );
    createdIds.push(user.id);
    return user;
  };

  const tokenFor = (user: UserAccount) =>
    authHelper.generateAccessToken({
      id: user.id,
      email: user.email,
      accountType: user.accountType,
    });

  const expectNoSensitiveFields = (body: Record<string, unknown>) => {
    for (const field of SENSITIVE_USER_FIELDS) {
      expect(body).not.toHaveProperty(field);
    }
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    userRepo = app.get(DataSource).getRepository(UserAccount);
  }, 30000);

  afterAll(async () => {
    if (userRepo && createdIds.length) {
      await userRepo.delete(createdIds);
    }
    if (app) await app.close();
  });

  // -----------------------------------------------------------------
  // S1 — signup takeover
  // -----------------------------------------------------------------
  describe('POST /api/auth/signup/begin on an existing unfinished signup', () => {
    let pending: UserAccount;

    beforeAll(async () => {
      pending = await seedUser({
        status: AccountStatus.PENDING,
        emailVerified: false,
        signupCompleted: false,
        selectedRole: null,
      });
    });

    it('returns 409 ACCOUNT_EXISTS and no tokens for a wrong password', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/signup/begin')
        .send({ email: pending.email, password: 'AttackerPass1!' })
        .expect(409);

      expect(res.body.code).toBe('ACCOUNT_EXISTS');
      expect(res.body).not.toHaveProperty('accessToken');
      expect(res.body).not.toHaveProperty('refreshToken');
    });

    it('resumes with tokens + state for the original password', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/signup/begin')
        .send({ email: pending.email.toUpperCase(), password: PASSWORD })
        .expect(201);

      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.signupState.userId).toBe(pending.id);
    });

    it('returns 409 for a deactivated unfinished signup, even with the right password', async () => {
      const deactivated = await seedUser({
        status: AccountStatus.DEACTIVATED,
        signupCompleted: false,
        selectedRole: null,
      });

      const res = await request(app.getHttpServer())
        .post('/api/auth/signup/begin')
        .send({ email: deactivated.email, password: PASSWORD })
        .expect(409);
      expect(res.body.code).toBe('ACCOUNT_EXISTS');
    });
  });

  // -----------------------------------------------------------------
  // S2 — sensitive-field leak
  // -----------------------------------------------------------------
  describe('user responses', () => {
    let active: UserAccount;

    beforeAll(async () => {
      active = await seedUser({});
    });

    it('GET /api/users/me returns the allow-listed view only', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/users/me')
        .set('Authorization', `Bearer ${tokenFor(active)}`)
        .expect(200);

      expect(res.body).toMatchObject({
        id: active.id,
        email: active.email,
        accountType: 'Customer',
        status: 'Active',
        emailVerified: true,
        signupCompleted: true,
      });
      expectNoSensitiveFields(res.body);
    });

    it('POST /api/auth/signup/finish returns the allow-listed user only', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/signup/finish')
        .set('Authorization', `Bearer ${tokenFor(active)}`)
        .expect(200);

      expect(res.body.user).toMatchObject({ id: active.id, email: active.email });
      expect(res.body.signupState.signupCompleted).toBe(true);
      expectNoSensitiveFields(res.body.user);
    });

    it('PUT /api/users/me asks for an email change and returns the allow-listed view, address unchanged', async () => {
      // No real email leaves the test run. The full flow is in email-change.e2e-spec.ts.
      const sendCode = jest.spyOn(EmailService.prototype, 'sendEmailChangeCodeEmail').mockResolvedValue(undefined);
      const sendNotice = jest.spyOn(EmailService.prototype, 'sendEmailChangeNoticeEmail').mockResolvedValue(undefined);
      const editable = await seedUser({});
      const newEmail = `e2e-sec-${run}-renamed@example.test`;

      try {
        // A session alone is not enough: the current password is required.
        await request(app.getHttpServer())
          .put('/api/users/me')
          .set('Authorization', `Bearer ${tokenFor(editable)}`)
          .send({ email: newEmail })
          .expect(400);

        const res = await request(app.getHttpServer())
          .put('/api/users/me')
          .set('Authorization', `Bearer ${tokenFor(editable)}`)
          .send({ email: newEmail, currentPassword: PASSWORD })
          .expect(200);

        expect(res.body.email).toBe(editable.email);
        expect(res.body.emailVerified).toBe(true);
        expect(res.body).not.toHaveProperty('pendingEmail');
        expectNoSensitiveFields(res.body);
        expect(sendCode).toHaveBeenCalledWith(newEmail, expect.stringMatching(/^\d{6}$/), expect.anything());
      } finally {
        sendCode.mockRestore();
        sendNotice.mockRestore();
      }
    });

    it('DELETE /api/users/me still deactivates the account', async () => {
      const leaving = await seedUser({});

      const res = await request(app.getHttpServer())
        .delete('/api/users/me')
        .set('Authorization', `Bearer ${tokenFor(leaving)}`)
        .expect(200);

      expect(res.body).toEqual({
        message: 'Account deactivated successfully',
        eraseAfter: expect.any(String),
      });
      const reloaded = await userRepo.findOneByOrFail({ id: leaving.id });
      expect(reloaded.status).toBe(AccountStatus.DEACTIVATED);
    });
  });

  // -----------------------------------------------------------------
  // S3 — domain controllers are no longer mounted
  // -----------------------------------------------------------------
  describe('domain-only routes', () => {
    let active: UserAccount;
    let admin: UserAccount;

    beforeAll(async () => {
      active = await seedUser({});
      admin = await seedUser({ accountType: AccountType.ADMIN });
    });

    // `/api/auth/logout` used to be in this list. It is now a deliberate BFF
    // route that revokes the presented refresh token (see logout.e2e-spec.ts),
    // not the old domain handler; the two routes below still prove the domain
    // controller is unmounted.
    it.each([
      ['get', '/api/auth/session'],
      ['post', '/api/auth/resend-verification'],
    ] as const)('%s %s is not mounted (404)', async (method, path) => {
      await request(app.getHttpServer())
        [method](path)
        .set('Authorization', `Bearer ${tokenFor(active)}`)
        .send({})
        .expect(404);
    });

    it('GET /api/users/:id is not mounted (404), even for an admin', async () => {
      await request(app.getHttpServer())
        .get(`/api/users/${active.id}`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .expect(404);
    });

    it('PUT /api/users/:id/status is not mounted (404), even for an admin', async () => {
      await request(app.getHttpServer())
        .put(`/api/users/${active.id}/status`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`)
        .send({ status: 'Suspended' })
        .expect(404);
    });
  });
});
