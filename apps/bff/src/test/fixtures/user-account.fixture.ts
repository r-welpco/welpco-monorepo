import {
  AccountStatus,
  AccountType,
  SelectedRole,
  UserAccount,
} from '../../domains/user-management/entities/user-account.entity';

/**
 * Entity fields that must never appear in a client-facing user response.
 * Shared by unit and e2e specs that guard against leaking the raw
 * `UserAccount` entity.
 */
export const SENSITIVE_USER_FIELDS = [
  'passwordHash',
  'authVersion',
  'stripeCustomerId',
  'stripeDefaultPaymentMethodId',
  'statusChangedAt',
  'statusChangedByAdminId',
  'statusChangeReasonCode',
  'statusChangeReasonDetail',
  'platformAccessEnabled',
  'updatedAt',
] as const;

/** A fully populated `UserAccount`, including every sensitive column. */
export function buildUserAccountWithSecrets(
  overrides: Partial<UserAccount> = {},
): UserAccount {
  return {
    id: 'user-1',
    email: 'test@example.com',
    passwordHash: '$2b$12$secret-hash-that-must-not-leak',
    accountType: AccountType.CUSTOMER,
    status: AccountStatus.ACTIVE,
    emailVerified: true,
    authVersion: 3,
    signupCompleted: true,
    platformAccessEnabled: true,
    preferredLocale: 'en',
    selectedRole: SelectedRole.CUSTOMER,
    lastLoginAt: new Date('2026-11-01T10:00:00.000Z'),
    stripeCustomerId: 'cus_secret',
    stripeDefaultPaymentMethodId: 'pm_secret',
    statusChangedAt: new Date('2026-10-01T10:00:00.000Z'),
    statusChangedByAdminId: 'admin-1',
    statusChangeReasonCode: 'reinstated',
    statusChangeReasonDetail: 'internal moderation note',
    createdAt: new Date('2026-09-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
    ...overrides,
  } as UserAccount;
}
