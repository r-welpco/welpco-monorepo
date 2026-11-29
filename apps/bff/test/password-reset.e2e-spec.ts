import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { EmailService } from '../src/domains/user-management/email/email.service';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * `POST /api/auth/reset-password` against the real app and database. The
 * endpoint must answer the same way for an email with an account and one
 * without, otherwise anyone can use it to check who is registered.
 */
describe('Password reset request (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let known: UserAccount;
  let sendResetEmail: jest.SpyInstance;
  const run = randomUUID().slice(0, 8);
  const unknownEmail = `e2e-pr-${run}-nobody@example.test`;

  const requestReset = (email: string) =>
    request(app.getHttpServer()).post('/api/auth/reset-password').send({ email });

  /** The email goes out after the response, so give it a moment. */
  const emailsSentTo = async (email: string, expected: number): Promise<number> => {
    const count = () => sendResetEmail.mock.calls.filter(([to]) => to === email).length;
    for (let i = 0; i < 40 && count() < expected; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    return count();
  };

  beforeAll(async () => {
    // No real email leaves the test run.
    sendResetEmail = jest
      .spyOn(EmailService.prototype, 'sendPasswordResetEmail')
      .mockResolvedValue(undefined);
    ({ app, dataSource } = await createE2EApp());
    known = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-pr-${run}`);
  });

  afterAll(async () => {
    await dataSource.getRepository(UserAccount).delete({ id: In([known.id]) });
    await app.close();
    sendResetEmail.mockRestore();
  });

  it('answers a registered and an unregistered email identically', async () => {
    const forKnown = await requestReset(known.email);
    const forUnknown = await requestReset(unknownEmail);

    expect(forKnown.status).toBe(200);
    expect(forUnknown.status).toBe(200);
    expect(forUnknown.body).toEqual(forKnown.body);
    expect(forUnknown.text).toBe(forKnown.text);
  });

  it('emails a reset link only to the registered address', async () => {
    expect(await emailsSentTo(known.email, 1)).toBe(1);
    expect(await emailsSentTo(unknownEmail, 0)).toBe(0);

    const [, token] = sendResetEmail.mock.calls.find(([to]) => to === known.email)!;
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(0);
  });

  it('still answers 200 when the email provider fails', async () => {
    sendResetEmail.mockRejectedValueOnce(new Error('provider down'));

    await requestReset(known.email).expect(200);
    expect(await emailsSentTo(known.email, 2)).toBe(2);
  });

  it('answers the same once an account is over its hourly limit', async () => {
    // The service allows 5 emails an hour per account, the route 5 requests an
    // hour per email. Whichever trips first, an unregistered email must get
    // the same answer as a registered one on the same attempt.
    const statuses = async (email: string, attempts: number) => {
      const seen: number[] = [];
      for (let i = 0; i < attempts; i += 1) seen.push((await requestReset(email)).status);
      return seen;
    };

    // Each address has already been requested (twice for the known one).
    const knownStatuses = [200, 200, ...(await statuses(known.email, 5))];
    const unknownStatuses = [200, ...(await statuses(unknownEmail, 6))];

    expect(unknownStatuses).toEqual(knownStatuses);
    expect(await emailsSentTo(known.email, 6)).toBeLessThanOrEqual(5);
  });
});
