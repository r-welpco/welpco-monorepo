import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { DataSource, In } from 'typeorm';
import { EmailService } from '../src/domains/user-management/email/email.service';
import { EmailVerificationToken } from '../src/domains/user-management/entities/email-verification-token.entity';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { bearer, createE2EApp, seedUser } from './helpers/e2e-app.helper';

/**
 * Email change against the real app and database. The address must not move
 * until the code sent to the new mailbox comes back, and a signed-in session
 * alone (no password) must not be able to start the change.
 */
describe('Email change (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sendCode: jest.SpyInstance;
  let sendNotice: jest.SpyInstance;
  const PASSWORD = 'OriginalPass1!';
  const seeded: string[] = [];

  const account = async (): Promise<UserAccount> => {
    const user = await seedUser(dataSource, AccountType.CUSTOMER, 'e2e-ec');
    user.passwordHash = await bcrypt.hash(PASSWORD, 4);
    await dataSource.getRepository(UserAccount).save(user);
    seeded.push(user.id);
    return user;
  };
  const stored = (id: string) => dataSource.getRepository(UserAccount).findOneByOrFail({ id });
  const newAddressFor = (user: UserAccount) => user.email.replace('e2e-ec-', 'e2e-ec-new-');
  const requestChange = (user: UserAccount, body: Record<string, unknown>) =>
    request(app.getHttpServer()).put('/api/users/me').set('Authorization', bearer(user)).send(body);
  const confirm = (user: UserAccount, code: string) =>
    request(app.getHttpServer()).post('/api/users/me/email/confirm').set('Authorization', bearer(user)).send({ code });
  const codeSentTo = (email: string): string => {
    const call = sendCode.mock.calls.filter(([to]) => to === email).pop();
    if (!call) throw new Error(`no code was sent to ${email}`);
    return call[1] as string;
  };

  beforeAll(async () => {
    // No real email leaves the test run.
    sendCode = jest.spyOn(EmailService.prototype, 'sendEmailChangeCodeEmail').mockResolvedValue(undefined);
    sendNotice = jest.spyOn(EmailService.prototype, 'sendEmailChangeNoticeEmail').mockResolvedValue(undefined);
    ({ app, dataSource } = await createE2EApp());
  });

  afterAll(async () => {
    if (seeded.length) await dataSource.getRepository(UserAccount).delete({ id: In(seeded) });
    await app.close();
    sendCode.mockRestore();
    sendNotice.mockRestore();
  });

  it('refuses without the current password, or with a wrong one, and changes nothing', async () => {
    const user = await account();
    const next = newAddressFor(user);

    const missing = await requestChange(user, { email: next });
    const wrong = await requestChange(user, { email: next, currentPassword: 'AttackerPass1!' });

    expect(missing.status).toBe(400);
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toBe('Current password is incorrect');
    expect(await stored(user.id)).toMatchObject({ email: user.email, pendingEmail: null, emailVerified: true });
    expect(sendCode.mock.calls.filter(([to]) => to === next)).toHaveLength(0);
    expect(sendNotice.mock.calls.filter(([to]) => to === user.email)).toHaveLength(0);
  });

  it('keeps the address until the code from the new mailbox is confirmed', async () => {
    const user = await account();
    const next = newAddressFor(user);

    const requested = await requestChange(user, { email: next.toUpperCase(), currentPassword: PASSWORD });

    expect(requested.status).toBe(200);
    expect(requested.body.email).toBe(user.email);
    expect(requested.body).not.toHaveProperty('pendingEmail');
    expect(await stored(user.id)).toMatchObject({ email: user.email, pendingEmail: next, emailVerified: true });
    const code = codeSentTo(next);
    expect(code).toMatch(/^\d{6}$/);
    const notice = sendNotice.mock.calls.filter(([to]) => to === user.email);
    expect(notice).toHaveLength(1);
    expect(notice[0][1]).toBe(`${next[0]}•••@example.test`);

    // A wrong code leaves everything as it was.
    const wrongCode = code === '111111' ? '222222' : '111111';
    expect((await confirm(user, wrongCode)).status).toBe(400);
    expect(await stored(user.id)).toMatchObject({ email: user.email, pendingEmail: next });

    const confirmed = await confirm(user, code);

    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({ id: user.id, email: next, emailVerified: true });
    expect(await stored(user.id)).toMatchObject({ email: next, pendingEmail: null, emailVerified: true });
    const token = await dataSource.getRepository(EmailVerificationToken).findOneByOrFail({ userId: user.id, token: code });
    expect(token.usedAt).not.toBeNull();

    // The same session keeps working, and the code cannot be replayed.
    await request(app.getHttpServer()).get('/api/users/me').set('Authorization', bearer(user)).expect(200);
    expect((await confirm(user, code)).status).toBe(400);
  });

  it('refuses an address that belongs to another account, at request and at confirmation', async () => {
    const user = await account();
    const other = await account();

    const taken = await requestChange(user, { email: other.email, currentPassword: PASSWORD });
    expect(taken.status).toBe(403);
    expect(await stored(user.id)).toMatchObject({ email: user.email, pendingEmail: null });

    // Free when requested, taken by someone else before the code comes back.
    const next = newAddressFor(user);
    await requestChange(user, { email: next, currentPassword: PASSWORD }).expect(200);
    const code = codeSentTo(next);
    other.email = next;
    await dataSource.getRepository(UserAccount).save(other);

    expect((await confirm(user, code)).status).toBe(403);
    expect(await stored(user.id)).toMatchObject({ email: user.email, pendingEmail: null });
  });

  it('refuses a confirmation when no change was requested, and a malformed code', async () => {
    const user = await account();

    expect((await confirm(user, '123456')).status).toBe(400);
    expect((await confirm(user, 'abc')).status).toBe(400);
    expect(await stored(user.id)).toMatchObject({ email: user.email, pendingEmail: null });
  });
});
