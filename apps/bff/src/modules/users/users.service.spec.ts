import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersService as DomainUsersService } from '../../domains/user-management/users/users.service';
import { AccountDeletionService } from '../../domains/user-management/users/account-deletion.service';
import { EmailVerificationService } from '../../domains/user-management/auth/email-verification.service';
import {
  SENSITIVE_USER_FIELDS,
  buildUserAccountWithSecrets,
} from '../../test/fixtures/user-account.fixture';

describe('UsersService', () => {
  let service: UsersService;
  let domainUsersService: jest.Mocked<
    Pick<DomainUsersService, 'findById'>
  >;
  const accountDeletionService = { requestDeletion: jest.fn() };
  let emailVerificationService: jest.Mocked<
    Pick<EmailVerificationService, 'requestEmailChange' | 'confirmEmailChange'>
  >;

  beforeEach(async () => {
    const mockDomainUsersService = {
      findById: jest.fn(),
    };
    const mockEmailVerificationService = {
      requestEmailChange: jest.fn(),
      confirmEmailChange: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: DomainUsersService, useValue: mockDomainUsersService },
        { provide: EmailVerificationService, useValue: mockEmailVerificationService },
        { provide: AccountDeletionService, useValue: accountDeletionService },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    domainUsersService = module.get(DomainUsersService);
    emailVerificationService = module.get(EmailVerificationService);
  });

  describe('findById', () => {
    it('should delegate to domain UsersService.findById and return the public view', async () => {
      domainUsersService.findById.mockResolvedValue(
        buildUserAccountWithSecrets(),
      );

      const result = await service.findById('user-1');

      expect(domainUsersService.findById).toHaveBeenCalledWith('user-1');
      expect(result).toMatchObject({
        id: 'user-1',
        email: 'test@example.com',
        accountType: 'Customer',
        emailVerified: true,
        signupCompleted: true,
      });
      for (const field of SENSITIVE_USER_FIELDS) {
        expect(result).not.toHaveProperty(field);
      }
    });

    it('should propagate errors from domainUsersService', async () => {
      domainUsersService.findById.mockRejectedValue(
        new HttpException('Unauthorized', 401),
      );

      await expect(service.findById('missing')).rejects.toThrow(HttpException);
    });
  });

  describe('updateAccount', () => {
    it('asks for an email change with the password and returns the public view', async () => {
      emailVerificationService.requestEmailChange.mockResolvedValue(
        buildUserAccountWithSecrets({ pendingEmail: 'new@example.com' }),
      );

      const result = await service.updateAccount('user-1', {
        email: 'new@example.com',
        currentPassword: 'secret',
      });

      expect(emailVerificationService.requestEmailChange).toHaveBeenCalledWith(
        'user-1',
        'new@example.com',
        'secret',
      );
      // The address is not swapped by the request.
      expect(result.email).toBe('test@example.com');
      expect(result).not.toHaveProperty('pendingEmail');
      for (const field of SENSITIVE_USER_FIELDS) {
        expect(result).not.toHaveProperty(field);
      }
    });

    it('returns the account untouched when no email is given', async () => {
      domainUsersService.findById.mockResolvedValue(buildUserAccountWithSecrets());

      const result = await service.updateAccount('user-1', {});

      expect(emailVerificationService.requestEmailChange).not.toHaveBeenCalled();
      expect(result.email).toBe('test@example.com');
    });
  });

  describe('confirmEmailChange', () => {
    it('confirms with the code and returns the public view', async () => {
      emailVerificationService.confirmEmailChange.mockResolvedValue(
        buildUserAccountWithSecrets({ email: 'new@example.com' }),
      );

      const result = await service.confirmEmailChange('user-1', '123456');

      expect(emailVerificationService.confirmEmailChange).toHaveBeenCalledWith('user-1', '123456');
      expect(result.email).toBe('new@example.com');
      for (const field of SENSITIVE_USER_FIELDS) {
        expect(result).not.toHaveProperty(field);
      }
    });
  });

  describe('deleteAccount', () => {
    it('asks for the deletion and returns the erase date', async () => {
      const eraseAfter = new Date('2027-01-12T00:00:00Z');
      accountDeletionService.requestDeletion.mockResolvedValue(eraseAfter);

      await expect(service.deleteAccount('user-1')).resolves.toBe(eraseAfter);

      expect(accountDeletionService.requestDeletion).toHaveBeenCalledWith('user-1');
    });
  });
});
