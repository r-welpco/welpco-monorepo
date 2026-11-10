import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import {
  AccountStatus,
  AccountType,
  SelectedRole,
  UserAccount,
} from '../../src/domains/user-management/entities/user-account.entity';
import { TestAuthHelper } from './test-auth.helper';

/**
 * Boots the whole BFF for an e2e spec with the same prefix and validation as
 * `main.ts`. Pass `configure` to override providers before compiling.
 */
export async function createE2EApp(
  configure: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<{ app: INestApplication; dataSource: DataSource }> {
  const moduleFixture = await configure(Test.createTestingModule({ imports: [AppModule] })).compile();
  const app = moduleFixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  return { app, dataSource: app.get(DataSource) };
}

const authHelper = new TestAuthHelper();

/** `Authorization` header value for a real (seeded) account. */
export function bearer(user: Pick<UserAccount, 'id' | 'email' | 'accountType'>): string {
  return `Bearer ${authHelper.generateAccessToken({ id: user.id, email: user.email, accountType: user.accountType })}`;
}

/**
 * Inserts a real, active, signup-complete account. Real rows matter: the JWT
 * strategy loads the account from the database on every request. Callers
 * delete the rows they seed in `afterAll`.
 */
export async function seedUser(
  dataSource: DataSource,
  accountType: AccountType,
  tag = 'e2e',
): Promise<UserAccount> {
  const repo = dataSource.getRepository(UserAccount);
  return repo.save(
    repo.create({
      email: `${tag}-${randomUUID().slice(0, 12)}@example.test`,
      passwordHash: await bcrypt.hash('Irrelevant1!', 4),
      accountType,
      status: AccountStatus.ACTIVE,
      emailVerified: true,
      signupCompleted: true,
      selectedRole: accountType === AccountType.WELPER ? SelectedRole.WELPER : SelectedRole.CUSTOMER,
      authVersion: 0,
    }),
  );
}
