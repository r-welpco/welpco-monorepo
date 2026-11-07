import { toUserResponse } from './user-response.dto';
import {
  SENSITIVE_USER_FIELDS,
  buildUserAccountWithSecrets,
} from '../../../../test/fixtures/user-account.fixture';

describe('toUserResponse', () => {
  it('returns exactly the allow-listed fields', () => {
    const user = buildUserAccountWithSecrets();

    expect(toUserResponse(user)).toEqual({
      id: 'user-1',
      email: 'test@example.com',
      accountType: 'Customer',
      status: 'Active',
      emailVerified: true,
      signupCompleted: true,
      preferredLocale: 'en',
      selectedRole: 'customer',
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    });
  });

  it.each(SENSITIVE_USER_FIELDS)('never includes %s', (field) => {
    expect(toUserResponse(buildUserAccountWithSecrets())).not.toHaveProperty(
      field,
    );
  });

  it('normalises missing nullable fields to null', () => {
    const user = buildUserAccountWithSecrets({
      selectedRole: undefined as never,
      lastLoginAt: undefined as never,
    });
    const res = toUserResponse(user);
    expect(res.selectedRole).toBeNull();
    expect(res.lastLoginAt).toBeNull();
  });
});
