import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { PasswordResetService } from './password-reset.service';
import { UserAccount } from '../entities/user-account.entity';
import { CacheService } from '../cache/cache.service';
import { EventPublisherService } from '../events/event-publisher.service';
import { EmailService } from '../email/email.service';

describe('PasswordResetService', () => {
  let service: PasswordResetService;
  let userRepository: jest.Mocked<Repository<UserAccount>>;
  let cacheService: jest.Mocked<CacheService>;
  let eventPublisher: jest.Mocked<EventPublisherService>;
  let emailService: jest.Mocked<EmailService>;

  const mockUser: UserAccount = {
    id: 'user-1',
    email: 'test@example.com',
    passwordHash: 'old-hash',
    authVersion: 0,
  } as UserAccount;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PasswordResetService,
        {
          provide: getRepositoryToken(UserAccount),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
            update: jest.fn(),
          },
        },
        {
          provide: CacheService,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            increment: jest.fn(),
            del: jest.fn(),
          },
        },
        {
          provide: EventPublisherService,
          useValue: {
            publishPasswordResetRequested: jest.fn(),
            publishPasswordResetCompleted: jest.fn(),
          },
        },
        {
          provide: EmailService,
          useValue: {
            sendPasswordResetEmail: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<PasswordResetService>(PasswordResetService);
    userRepository = module.get(getRepositoryToken(UserAccount));
    cacheService = module.get(CacheService);
    eventPublisher = module.get(EventPublisherService);
    emailService = module.get(EmailService);
  });

  describe('requestPasswordReset', () => {
    /** Lets the un-awaited email dispatch run to completion. */
    const flushBackgroundWork = () => new Promise((resolve) => setImmediate(resolve));

    it('generates a reset token and sends the email for a known email', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      cacheService.get.mockResolvedValue(0);
      cacheService.set.mockResolvedValue();
      cacheService.increment.mockResolvedValue(1);
      emailService.sendPasswordResetEmail.mockResolvedValue();
      eventPublisher.publishPasswordResetRequested.mockResolvedValue();

      await service.requestPasswordReset('  Test@Example.com  ');
      await flushBackgroundWork();

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
      expect(cacheService.set).toHaveBeenCalled();
      expect(cacheService.increment).toHaveBeenCalled();
      expect(emailService.sendPasswordResetEmail).toHaveBeenCalledWith(
        mockUser.email,
        expect.any(String),
        mockUser.preferredLocale,
      );
      expect(eventPublisher.publishPasswordResetRequested).toHaveBeenCalled();
    });

    // The three cases below must look exactly like success to the caller:
    // any difference tells them whether the email has an account.
    it('resolves without sending anything for an unknown email', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.requestPasswordReset('nonexistent@example.com'),
      ).resolves.toBeUndefined();
      await flushBackgroundWork();

      expect(cacheService.set).not.toHaveBeenCalled();
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
      expect(eventPublisher.publishPasswordResetRequested).not.toHaveBeenCalled();
    });

    it('resolves without sending anything after 5 requests in an hour', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      cacheService.increment.mockResolvedValue(6);

      await expect(
        service.requestPasswordReset('test@example.com'),
      ).resolves.toBeUndefined();
      await flushBackgroundWork();

      expect(cacheService.set).not.toHaveBeenCalled();
      expect(emailService.sendPasswordResetEmail).not.toHaveBeenCalled();
      expect(eventPublisher.publishPasswordResetRequested).not.toHaveBeenCalled();
    });

    it('resolves when the email provider fails', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      cacheService.get.mockResolvedValue(0);
      emailService.sendPasswordResetEmail.mockRejectedValue(new Error('provider down'));

      await expect(
        service.requestPasswordReset('test@example.com'),
      ).resolves.toBeUndefined();
      await flushBackgroundWork();

      expect(emailService.sendPasswordResetEmail).toHaveBeenCalled();
    });

    it('does not wait for the email to be sent', async () => {
      userRepository.findOne.mockResolvedValue(mockUser);
      cacheService.get.mockResolvedValue(0);
      // Never settles: the request must still return.
      emailService.sendPasswordResetEmail.mockReturnValue(new Promise<void>(() => {}));

      await expect(
        service.requestPasswordReset('test@example.com'),
      ).resolves.toBeUndefined();
    });
  });

  describe('confirmPasswordReset', () => {
    it('should reset password successfully', async () => {
      const token = 'reset-token';
      cacheService.get.mockResolvedValue({ id: 'user-1', authVersion: 0 });
      userRepository.findOne.mockResolvedValue(mockUser);
      userRepository.update.mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
      cacheService.del.mockResolvedValue();
      eventPublisher.publishPasswordResetCompleted.mockResolvedValue();

      // Mock bcrypt
      jest.mock('bcrypt', () => ({
        hash: jest.fn().mockResolvedValue('new-hash'),
      }));

      await service.confirmPasswordReset(token, 'NewPassword123!');

      expect(cacheService.get).toHaveBeenCalledWith(
        `password-reset:token:${token}`,
      );
      expect(userRepository.update).toHaveBeenCalledWith(
        { id: mockUser.id, authVersion: 0 },
        { passwordHash: expect.any(String), authVersion: 1 },
      );
      expect(cacheService.del).toHaveBeenCalled();
      expect(eventPublisher.publishPasswordResetCompleted).toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid token', async () => {
      cacheService.get.mockResolvedValue(null);

      await expect(
        service.confirmPasswordReset('invalid-token', 'NewPassword123!'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if user not found', async () => {
      cacheService.get.mockResolvedValue({ id: 'user-1', authVersion: 0 });
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.confirmPasswordReset('valid-token', 'NewPassword123!'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
