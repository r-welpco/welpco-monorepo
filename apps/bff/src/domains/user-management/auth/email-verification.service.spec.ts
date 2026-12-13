import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { EmailVerificationService } from './email-verification.service';
import { EmailVerificationToken } from '../entities/email-verification-token.entity';
import { UserAccount, AccountType, AccountStatus } from '../entities/user-account.entity';
import { VerificationStatus } from '../entities/verification-status.entity';
import { EventPublisherService } from '../events/event-publisher.service';
import { EmailService } from '../email/email.service';

describe('EmailVerificationService', () => {
  let service: EmailVerificationService;
  let tokenRepository: jest.Mocked<Repository<EmailVerificationToken>>;
  let userRepository: jest.Mocked<Repository<UserAccount>>;
  let verificationRepository: jest.Mocked<Repository<VerificationStatus>>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let emailService: jest.Mocked<EmailService>;

  const mockUser: UserAccount = {
    id: 'user-1',
    email: 'test@example.com',
    passwordHash: 'hash',
    accountType: AccountType.CUSTOMER,
    status: AccountStatus.PENDING,
    emailVerified: false,
  } as UserAccount;

  const mockToken: EmailVerificationToken = {
    id: 'token-1',
    userId: 'user-1',
    token: 'test-token',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    usedAt: null,
    user: mockUser,
    isExpired: () => false,
    isUsed: () => false,
  } as EmailVerificationToken;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailVerificationService,
        {
          provide: getRepositoryToken(EmailVerificationToken),
          useValue: {
            delete: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(UserAccount),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(VerificationStatus),
          useValue: {
            findOne: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: EventPublisherService,
          useValue: {
            publishEmailVerificationRequested: jest.fn(),
            publishEmailVerified: jest.fn(),
          },
        },
        {
          provide: EmailService,
          useValue: {
            sendVerificationEmail: jest.fn(),
            sendEmailChangeCodeEmail: jest.fn(),
            sendEmailChangeNoticeEmail: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<EmailVerificationService>(EmailVerificationService);
    tokenRepository = module.get(getRepositoryToken(EmailVerificationToken));
    userRepository = module.get(getRepositoryToken(UserAccount));
    verificationRepository = module.get(getRepositoryToken(VerificationStatus));
    eventPublisher = module.get(EventPublisherService);
    emailService = module.get(EmailService);
  });

  describe('generateVerificationToken', () => {
    it('skips a code a live token already holds', async () => {
      tokenRepository.delete.mockResolvedValue({} as any);
      tokenRepository.create.mockImplementation((value) => value as EmailVerificationToken);
      tokenRepository.save.mockImplementation(async (value) => value as EmailVerificationToken);
      userRepository.findOne.mockResolvedValue(null);
      tokenRepository.findOne
        .mockResolvedValueOnce({ id: 'live', usedAt: null, expiresAt: new Date(Date.now() + 60_000) } as any)
        .mockResolvedValueOnce(null);

      const token = await service.generateVerificationToken('user-1');

      expect(tokenRepository.findOne).toHaveBeenCalledTimes(2);
      expect(tokenRepository.findOne.mock.calls[1][0]).toEqual({ where: { token } });
      expect(tokenRepository.delete).not.toHaveBeenCalledWith({ id: 'live' });
    });

    it('reuses a code whose old token was used, and removes that row', async () => {
      tokenRepository.delete.mockResolvedValue({} as any);
      tokenRepository.create.mockImplementation((value) => value as EmailVerificationToken);
      tokenRepository.save.mockImplementation(async (value) => value as EmailVerificationToken);
      userRepository.findOne.mockResolvedValue(null);
      tokenRepository.findOne.mockResolvedValueOnce({
        id: 'old',
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      } as any);

      const token = await service.generateVerificationToken('user-1');

      expect(token).toMatch(/^\d{6}$/);
      expect(tokenRepository.findOne).toHaveBeenCalledTimes(1);
      expect(tokenRepository.delete).toHaveBeenCalledWith({ id: 'old' });
    });

    it('should generate and save verification token', async () => {
      tokenRepository.delete.mockResolvedValue({} as any);
      tokenRepository.create.mockReturnValue(mockToken);
      tokenRepository.save.mockResolvedValue(mockToken);
      userRepository.findOne.mockResolvedValue(mockUser);
      eventPublisher.publishEmailVerificationRequested.mockResolvedValue();

      const token = await service.generateVerificationToken('user-1');

      expect(tokenRepository.delete).toHaveBeenCalledWith({
        userId: 'user-1',
        usedAt: IsNull(),
      });
      expect(tokenRepository.create).toHaveBeenCalled();
      expect(tokenRepository.save).toHaveBeenCalled();
      expect(eventPublisher.publishEmailVerificationRequested).toHaveBeenCalled();
      expect(token).toBeDefined();
    });
  });

  describe('verifyEmail', () => {
    it('should verify email successfully', async () => {
      tokenRepository.findOne.mockResolvedValue(mockToken);
      userRepository.save.mockResolvedValue({ ...mockUser, emailVerified: true });
      verificationRepository.findOne.mockResolvedValue(null);
      verificationRepository.create.mockReturnValue({
        userId: 'user-1',
        emailVerified: true,
      } as VerificationStatus);
      verificationRepository.save.mockResolvedValue({} as VerificationStatus);
      eventPublisher.publishEmailVerified.mockResolvedValue();

      await service.verifyEmail('test-token');

      expect(tokenRepository.findOne).toHaveBeenCalledWith({
        where: { token: 'test-token' },
        relations: { user: true },
      });
      expect(userRepository.save).toHaveBeenCalled();
      expect(eventPublisher.publishEmailVerified).toHaveBeenCalled();
    });

    it('should throw NotFoundException for invalid token', async () => {
      tokenRepository.findOne.mockResolvedValue(null);

      await expect(service.verifyEmail('invalid-token')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException for used token', async () => {
      const usedToken = { ...mockToken, usedAt: new Date(), isUsed: () => true };
      tokenRepository.findOne.mockResolvedValue(usedToken as any);

      await expect(service.verifyEmail('test-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for expired token', async () => {
      const expiredToken = {
        ...mockToken,
        expiresAt: new Date(Date.now() - 1000),
        isExpired: () => true,
      };
      tokenRepository.findOne.mockResolvedValue(expiredToken as any);

      await expect(service.verifyEmail('test-token')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should auto-activate customer account after verification', async () => {
      const customerUser = { ...mockUser, accountType: AccountType.CUSTOMER };
      const customerToken = { ...mockToken, user: customerUser };
      tokenRepository.findOne.mockResolvedValue(customerToken as any);
      userRepository.save.mockResolvedValue({
        ...customerUser,
        emailVerified: true,
        status: AccountStatus.ACTIVE,
      });
      verificationRepository.findOne.mockResolvedValue(null);
      verificationRepository.create.mockReturnValue({} as VerificationStatus);
      verificationRepository.save.mockResolvedValue({} as VerificationStatus);
      eventPublisher.publishEmailVerified.mockResolvedValue();

      await service.verifyEmail('test-token');

      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AccountStatus.ACTIVE,
          emailVerified: true,
        }),
      );
    });

    // Day 9 — Auth functional audit: cross-account collision defense
    it('should reject when email arg does not match the token owner', async () => {
      // The token row is for `mockUser` (test@example.com). Caller passes a
      // DIFFERENT email — simulating either a 6-digit code collision or a
      // brute-force hit against another user's active code. We must NOT
      // verify any account in this case, and the response must be
      // indistinguishable from a missing-token (NotFoundException, not a
      // BadRequest leaking "this code exists for a different user").
      tokenRepository.findOne.mockResolvedValue(mockToken);

      await expect(
        service.verifyEmail('test-token', 'attacker@example.com'),
      ).rejects.toThrow(NotFoundException);
      expect(userRepository.save).not.toHaveBeenCalled();
      expect(eventPublisher.publishEmailVerified).not.toHaveBeenCalled();
    });

    it('should accept when email arg matches the token owner (case + whitespace insensitive)', async () => {
      tokenRepository.findOne.mockResolvedValue(mockToken);
      userRepository.save.mockResolvedValue({ ...mockUser, emailVerified: true });
      verificationRepository.findOne.mockResolvedValue(null);
      verificationRepository.create.mockReturnValue({
        userId: 'user-1',
        emailVerified: true,
      } as VerificationStatus);
      verificationRepository.save.mockResolvedValue({} as VerificationStatus);
      eventPublisher.publishEmailVerified.mockResolvedValue();

      // Whitespace + case-folded match should succeed (defends against
      // legitimate casing differences, e.g. iOS auto-capitalised email).
      await service.verifyEmail('test-token', '  TEST@example.com ');

      expect(userRepository.save).toHaveBeenCalled();
      expect(eventPublisher.publishEmailVerified).toHaveBeenCalled();
    });
  });

  describe('resendVerificationEmail', () => {
    it('should resend verification email', async () => {
      const unverifiedUser = { ...mockUser, emailVerified: false };
      userRepository.findOne.mockResolvedValue(unverifiedUser);
      tokenRepository.delete.mockResolvedValue({} as any);
      tokenRepository.create.mockReturnValue(mockToken);
      tokenRepository.save.mockResolvedValue(mockToken);
      eventPublisher.publishEmailVerificationRequested.mockResolvedValue();

      await service.resendVerificationEmail('user-1');

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
      });
      expect(tokenRepository.delete).toHaveBeenCalled();
    });

    it('should throw NotFoundException if user not found', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.resendVerificationEmail('user-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if email already verified', async () => {
      const verifiedUser = { ...mockUser, emailVerified: true };
      userRepository.findOne.mockResolvedValue(verifiedUser);

      await expect(service.resendVerificationEmail('user-1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('email change', () => {
    // `bcrypt` is replaced by a stand-in in the unit-test setup; these tests decide what it answers.
    const password = 'Correct-Horse-1';
    const passwordHash = 'stored-hash';

    beforeEach(() => {
      (bcrypt.compare as jest.Mock).mockImplementation(
        async (given: string, hash: string) => given === password && hash === passwordHash,
      );
    });

    afterEach(() => {
      (bcrypt.compare as jest.Mock).mockReset().mockResolvedValue(true);
    });

    function verifiedUser(overrides: Partial<UserAccount> = {}): UserAccount {
      return {
        ...mockUser,
        email: 'old@example.com',
        emailVerified: true,
        passwordHash,
        pendingEmail: null,
        ...overrides,
      } as UserAccount;
    }

    /** `findOne` by id returns the account; by email returns whoever holds that address. */
    function mockUsers(user: UserAccount, holders: Record<string, Partial<UserAccount>> = {}) {
      userRepository.findOne.mockImplementation(async (options) => {
        const where = (options as { where: { id?: string; email?: string } }).where;
        if (where.id) return where.id === user.id ? user : null;
        return (holders[where.email ?? ''] as UserAccount | undefined) ?? null;
      });
      userRepository.save.mockImplementation(async (value) => value as UserAccount);
    }

    describe('requestEmailChange', () => {
      beforeEach(() => {
        tokenRepository.create.mockImplementation((value) => value as EmailVerificationToken);
      });

      it('keeps the current address and sends a code to the new one and a notice to the old one', async () => {
        const user = verifiedUser();
        mockUsers(user);

        const result = await service.requestEmailChange(user.id, '  New@Example.com ', password);

        expect(result.email).toBe('old@example.com');
        expect(result.emailVerified).toBe(true);
        expect(result.pendingEmail).toBe('new@example.com');
        expect(tokenRepository.delete).toHaveBeenCalledWith({ userId: user.id, usedAt: IsNull() });
        const saved = tokenRepository.save.mock.calls[0][0] as EmailVerificationToken;
        expect(saved.token).toMatch(/^\d{6}$/);
        expect(emailService.sendEmailChangeCodeEmail).toHaveBeenCalledWith('new@example.com', saved.token, expect.anything());
        expect(emailService.sendEmailChangeNoticeEmail).toHaveBeenCalledWith('old@example.com', 'n•••@example.com', expect.anything());
        expect(emailService.sendVerificationEmail).not.toHaveBeenCalled();
      });

      it.each([['a wrong', 'not-the-password'], ['no', undefined]])('refuses with %s password and changes nothing', async (_label, given) => {
        const user = verifiedUser();
        mockUsers(user);

        await expect(service.requestEmailChange(user.id, 'new@example.com', given)).rejects.toThrow(
          new BadRequestException('Current password is incorrect'),
        );

        expect(userRepository.save).not.toHaveBeenCalled();
        expect(tokenRepository.save).not.toHaveBeenCalled();
        expect(emailService.sendEmailChangeCodeEmail).not.toHaveBeenCalled();
        expect(emailService.sendEmailChangeNoticeEmail).not.toHaveBeenCalled();
      });

      it('refuses an address another account uses', async () => {
        const user = verifiedUser();
        mockUsers(user, { 'taken@example.com': { id: 'someone-else' } });

        await expect(service.requestEmailChange(user.id, 'taken@example.com', password)).rejects.toThrow(ForbiddenException);

        expect(userRepository.save).not.toHaveBeenCalled();
        expect(emailService.sendEmailChangeCodeEmail).not.toHaveBeenCalled();
      });

      it('does nothing when the address is the current one, even without a password', async () => {
        const user = verifiedUser();
        mockUsers(user);

        await expect(service.requestEmailChange(user.id, 'OLD@example.com', undefined)).resolves.toBe(user);

        expect(userRepository.save).not.toHaveBeenCalled();
        expect(emailService.sendEmailChangeCodeEmail).not.toHaveBeenCalled();
      });

      it('still succeeds when the notice to the old address cannot be sent', async () => {
        const user = verifiedUser();
        mockUsers(user);
        emailService.sendEmailChangeNoticeEmail.mockRejectedValue(new Error('provider down'));

        await expect(service.requestEmailChange(user.id, 'new@example.com', password)).resolves.toMatchObject({
          pendingEmail: 'new@example.com',
        });
      });

      it('fails when the code cannot be sent to the new address', async () => {
        const user = verifiedUser();
        mockUsers(user);
        emailService.sendEmailChangeCodeEmail.mockRejectedValue(new Error('provider down'));

        await expect(service.requestEmailChange(user.id, 'new@example.com', password)).rejects.toThrow('provider down');
        expect(user.email).toBe('old@example.com');
      });
    });

    describe('confirmEmailChange', () => {
      function codeFor(user: UserAccount, overrides: Partial<EmailVerificationToken> = {}): EmailVerificationToken {
        return { ...mockToken, userId: user.id, token: '123456', usedAt: null, ...overrides } as EmailVerificationToken;
      }

      it('swaps the address on a valid code and uses the code up', async () => {
        const user = verifiedUser({ pendingEmail: 'new@example.com' });
        mockUsers(user);
        const token = codeFor(user);
        tokenRepository.findOne.mockResolvedValue(token);

        const result = await service.confirmEmailChange(user.id, '123456');

        expect(tokenRepository.findOne).toHaveBeenCalledWith({ where: { token: '123456', userId: user.id } });
        expect(result).toMatchObject({ email: 'new@example.com', pendingEmail: null, emailVerified: true });
        expect(token.usedAt).toBeInstanceOf(Date);
        expect(tokenRepository.save).toHaveBeenCalledWith(token);
      });

      it.each([
        ['an unknown code', null],
        ['a used code', { isUsed: () => true }],
        ['an expired code', { isExpired: () => true }],
      ])('refuses %s and keeps the current address', async (_label, tokenOverrides) => {
        const user = verifiedUser({ pendingEmail: 'new@example.com' });
        mockUsers(user);
        tokenRepository.findOne.mockResolvedValue(tokenOverrides ? codeFor(user, tokenOverrides) : null);

        await expect(service.confirmEmailChange(user.id, '123456')).rejects.toThrow(BadRequestException);

        expect(user.email).toBe('old@example.com');
        expect(userRepository.save).not.toHaveBeenCalled();
      });

      it('refuses when no change is pending', async () => {
        const user = verifiedUser();
        mockUsers(user);

        await expect(service.confirmEmailChange(user.id, '123456')).rejects.toThrow(BadRequestException);
        expect(tokenRepository.findOne).not.toHaveBeenCalled();
      });

      it('refuses and drops the pending address when someone else took it meanwhile', async () => {
        const user = verifiedUser({ pendingEmail: 'new@example.com' });
        mockUsers(user, { 'new@example.com': { id: 'someone-else' } });
        tokenRepository.findOne.mockResolvedValue(codeFor(user));

        await expect(service.confirmEmailChange(user.id, '123456')).rejects.toThrow(ForbiddenException);

        expect(user.email).toBe('old@example.com');
        expect(user.pendingEmail).toBeNull();
      });
    });
  });
});
