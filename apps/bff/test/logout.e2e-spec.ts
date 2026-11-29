import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AccountType, UserAccount } from '../src/domains/user-management/entities/user-account.entity';
import { createE2EApp, seedUser } from './helpers/e2e-app.helper';

/** Sign-out against the real app: a signed-out refresh token must stop working. */
describe('POST /api/auth/logout (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let user: UserAccount;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, dataSource } = await createE2EApp());
    user = await seedUser(dataSource, AccountType.CUSTOMER, `e2e-lo-${randomUUID().slice(0, 8)}`);
  }, 30000);

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized && user) await dataSource.getRepository(UserAccount).delete(user.id);
    } finally {
      await app?.close();
    }
  });

  it('revokes the signed-out session and leaves other sessions alone', async () => {
    // seedUser sets this password.
    const login = () => http().post('/api/auth/login').send({ email: user.email, password: 'Irrelevant1!' }).expect(200);
    const phone = (await login()).body.refreshToken as string;
    // A different second, so the second session's token differs from the first.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const laptop = (await login()).body.refreshToken as string;
    expect(laptop).not.toBe(phone);

    await http().post('/api/auth/refresh').send({ refreshToken: phone }).expect(200);

    await http().post('/api/auth/logout').send({ refreshToken: phone }).expect(204);

    await http().post('/api/auth/refresh').send({ refreshToken: phone }).expect(401);
    await http().post('/api/auth/refresh').send({ refreshToken: laptop }).expect(200);
  });

  it('answers 204 for a token that is not valid, and 400 without one', async () => {
    await http().post('/api/auth/logout').send({ refreshToken: 'not-a-token' }).expect(204);
    await http().post('/api/auth/logout').send({}).expect(400);
  });
});
