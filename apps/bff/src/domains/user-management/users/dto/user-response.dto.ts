import { ApiProperty } from '@nestjs/swagger';
import {
  AccountType,
  AccountStatus,
  SelectedRole,
  UserAccount,
} from '../../entities/user-account.entity';

/**
 * Public view of a `UserAccount` for the account holder (`GET /users/me`,
 * `PUT /users/me`, `POST /auth/signup/finish`).
 *
 * This is an explicit allow-list: never return the entity itself, which
 * carries `passwordHash`, `authVersion`, Stripe ids and admin moderation
 * fields. Add a field here only when a client needs it.
 */
export class UserResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: AccountType })
  accountType!: AccountType;

  @ApiProperty({ enum: AccountStatus })
  status!: AccountStatus;

  @ApiProperty()
  emailVerified!: boolean;

  @ApiProperty()
  signupCompleted!: boolean;

  @ApiProperty({ enum: ['en', 'fr'] })
  preferredLocale!: 'en' | 'fr';

  @ApiProperty({ enum: SelectedRole, nullable: true })
  selectedRole!: SelectedRole | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ nullable: true })
  lastLoginAt!: Date | null;
}

export function toUserResponse(user: UserAccount): UserResponseDto {
  return {
    id: user.id,
    email: user.email,
    accountType: user.accountType,
    status: user.status,
    emailVerified: user.emailVerified,
    signupCompleted: user.signupCompleted,
    preferredLocale: user.preferredLocale,
    selectedRole: user.selectedRole ?? null,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null,
  };
}
