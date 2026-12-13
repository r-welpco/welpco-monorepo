import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, IsNull } from 'typeorm';
import { randomInt } from 'crypto';
import * as bcrypt from 'bcrypt';
import {
  UserAccount,
  AccountStatus,
  AccountType,
} from '../entities/user-account.entity';
import { EmailVerificationToken } from '../entities/email-verification-token.entity';
import { VerificationStatus } from '../entities/verification-status.entity';
import { EventPublisherService } from '../events/event-publisher.service';
import { EmailService } from '../email/email.service';
import { emailLocaleForUser } from './user-locale.helper';
import { maskEmail } from '../../../common/mask.util';

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);
  private readonly TOKEN_EXPIRATION_HOURS = 24;

  constructor(
    @InjectRepository(EmailVerificationToken)
    private tokenRepository: Repository<EmailVerificationToken>,
    @InjectRepository(UserAccount)
    private userRepository: Repository<UserAccount>,
    @InjectRepository(VerificationStatus)
    private verificationRepository: Repository<VerificationStatus>,
    private eventPublisher: EventPublisherService,
    private emailService: EmailService,
  ) {}

  /**
   * Generate a verification token for the user (e.g. after registration).
   * @param manager - Optional EntityManager to run in an existing transaction so user_id FK is visible.
   */
  /**
   * A six-digit code no live token holds. Codes are unique across the table and
   * sign-up verification looks a code up on its own, so a code still waiting to
   * be used cannot be issued twice. A used or expired row holding it is removed.
   */
  private async freshCode(repo: Repository<EmailVerificationToken>): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = randomInt(100000, 1000000).toString();
      const holder = await repo.findOne({ where: { token: code } });
      if (!holder) return code;
      if (holder.usedAt || holder.expiresAt < new Date()) {
        await repo.delete({ id: holder.id });
        return code;
      }
    }
    throw new Error('Could not create a verification code');
  }

  async generateVerificationToken(userId: string, manager?: EntityManager): Promise<string> {
    const repo = manager ? manager.getRepository(EmailVerificationToken) : this.tokenRepository;

    await repo.delete({
      userId,
      usedAt: IsNull(),
    });

    const token = await this.freshCode(repo);
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + this.TOKEN_EXPIRATION_HOURS);

    const verificationToken = repo.create({
      userId,
      token,
      expiresAt,
    });

    await repo.save(verificationToken);

    const userRepo = manager ? manager.getRepository(UserAccount) : this.userRepository;
    const user = await userRepo.findOne({ where: { id: userId } });
    if (user) {
      try {
        // Send email via EmailService (Resend when RESEND_API_KEY is set, else SMTP/Mailpit)
        await this.emailService.sendVerificationEmail(
          user.email,
          token,
          emailLocaleForUser(user),
        );
      } catch (error) {
        // Log error but don't fail token generation
        console.error('Failed to send verification email:', error);
      }

      // Also publish event for Notification domain (for production/event-driven architecture)
      await this.eventPublisher.publishEmailVerificationRequested({
        userId: user.id,
        email: user.email,
        token,
        expiresAt: expiresAt.toISOString(),
      });
    }

    return token;
  }

  /**
   * Verify a 6-digit email-verification code.
   *
   * The 6-digit code namespace is small (~900K) and codes are minted per-user
   * on registration / resend. To prevent a code collision from being usable
   * against the wrong account (and to defeat an attacker who guesses 6-digit
   * codes blindly hoping to hit ANY active token), the lookup is scoped to
   * the (email, token) pair when an email is supplied. The legacy single-arg
   * call is preserved for the domain-internal call sites (auth.service.spec
   * passes only a token), but the production controller path always supplies
   * the email.
   */
  async verifyEmail(token: string, email?: string): Promise<void> {
    const verificationToken = await this.tokenRepository.findOne({
      where: { token },
      relations: {
        user: true
      },
    });

    if (!verificationToken) {
      throw new NotFoundException('Invalid verification token');
    }

    // Email-bind the token: prevents a 6-digit collision (or guessed code)
    // verifying the WRONG user's email even though the token row exists.
    // We intentionally throw the same NotFoundException as a missing token so
    // the response shape doesn't leak "this code exists, but for someone else."
    if (email && verificationToken.user?.email?.toLowerCase().trim() !== email.toLowerCase().trim()) {
      throw new NotFoundException('Invalid verification token');
    }

    if (verificationToken.isUsed()) {
      throw new BadRequestException('Verification token has already been used');
    }

    if (verificationToken.isExpired()) {
      throw new BadRequestException('Verification token has expired');
    }

    const user = verificationToken.user;

    // Mark token as used
    verificationToken.usedAt = new Date();
    await this.tokenRepository.save(verificationToken);

    // Update user email verification status
    user.emailVerified = true;
    await this.userRepository.save(user);

    // Update verification status
    let verificationStatus = await this.verificationRepository.findOne({
      where: { userId: user.id },
    });

    if (!verificationStatus) {
      verificationStatus = this.verificationRepository.create({
        userId: user.id,
        emailVerified: true,
      });
    } else {
      verificationStatus.emailVerified = true;
    }
    await this.verificationRepository.save(verificationStatus);

    // Auto-activate customer accounts after email verification
    if (
      user.accountType === AccountType.CUSTOMER &&
      user.status === AccountStatus.PENDING
    ) {
      user.status = AccountStatus.ACTIVE;
      await this.userRepository.save(user);
    }

    // Publish email verified event
    await this.eventPublisher.publishEmailVerified({
      userId: user.id,
      email: user.email,
      timestamp: new Date().toISOString(),
    });
  }

  async resendVerificationEmail(userId: string): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.emailVerified) {
      throw new BadRequestException('Email is already verified');
    }

    await this.generateVerificationToken(userId);
  }

  /**
   * First half of an email change. The account keeps its current address, its
   * login and its verified status; the new address is only remembered, and a
   * code is sent to it. `confirmEmailChange` does the swap.
   *
   * The current password is required because a signed-in session alone must
   * not be enough to redirect password resets to another mailbox.
   */
  async requestEmailChange(
    userId: string,
    requestedEmail: string,
    currentPassword: string | undefined,
  ): Promise<UserAccount> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const newEmail = requestedEmail.trim().toLowerCase();
    if (newEmail === user.email.trim().toLowerCase()) {
      return user;
    }

    // 400, not 401: the caller is signed in, and clients treat 401 as an expired session.
    if (!currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }

    const taken = await this.userRepository.findOne({ where: { email: newEmail } });
    if (taken) {
      throw new ForbiddenException('Email already in use');
    }

    user.pendingEmail = newEmail;
    await this.userRepository.save(user);

    await this.tokenRepository.delete({ userId, usedAt: IsNull() });
    const code = await this.freshCode(this.tokenRepository);
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + this.TOKEN_EXPIRATION_HOURS);
    await this.tokenRepository.save(this.tokenRepository.create({ userId, token: code, expiresAt }));

    const locale = emailLocaleForUser(user);
    // Without the code the change cannot be finished, so a failure here is the caller's to see.
    await this.emailService.sendEmailChangeCodeEmail(newEmail, code, locale);
    try {
      await this.emailService.sendEmailChangeNoticeEmail(user.email, maskEmail(newEmail), locale);
    } catch (error) {
      this.logger.warn(`Email change notice not sent for user ${userId}: ${(error as Error).message}`);
    }

    return user;
  }

  /** Second half of an email change: the code proves the new mailbox is the caller's. */
  async confirmEmailChange(userId: string, code: string): Promise<UserAccount> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (!user.pendingEmail) {
      throw new BadRequestException('No email change is waiting for confirmation');
    }

    const token = await this.tokenRepository.findOne({ where: { token: code, userId } });
    if (!token || token.isUsed()) {
      throw new BadRequestException('This code is not valid');
    }
    if (token.isExpired()) {
      throw new BadRequestException('This code has expired. Request the change again');
    }

    const newEmail = user.pendingEmail;
    // The address is not reserved while it waits: someone else may have taken it since.
    const taken = await this.userRepository.findOne({ where: { email: newEmail } });
    if (taken && taken.id !== user.id) {
      user.pendingEmail = null;
      await this.userRepository.save(user);
      throw new ForbiddenException('Email already in use');
    }

    user.email = newEmail;
    user.pendingEmail = null;
    user.emailVerified = true;
    const saved = await this.userRepository.save(user);

    token.usedAt = new Date();
    await this.tokenRepository.save(token);

    return saved;
  }
}
