import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { UserAccount } from '../entities/user-account.entity';
import {
  normalizePreferredLocale,
  type UserPreferredLocale,
} from '../../../common/preferred-locale';
import { applyPreferredLocaleIfProvided } from './user-locale.helper';
import { CacheService } from '../cache/cache.service';
import { EventPublisherService } from '../events/event-publisher.service';
import { EmailService } from '../email/email.service';

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly TOKEN_EXPIRATION_SECONDS = 15 * 60; // 15 minutes
  private readonly MAX_REQUESTS_PER_HOUR = 5;

  constructor(
    @InjectRepository(UserAccount)
    private userRepository: Repository<UserAccount>,
    private cacheService: CacheService,
    private eventPublisher: EventPublisherService,
    private emailService: EmailService,
  ) {}

  /**
   * Password reset request.
   *
   * Returns the same way whether or not the email belongs to an account, so
   * the endpoint can't be used to find out who is registered. An unknown
   * email, an account over its hourly limit and a failed send all return
   * normally and are only logged. Request volume is capped by the rate limit
   * on the route, which counts every email, registered or not.
   */
  async requestPasswordReset(
    email: string,
    options?: { preferredLocale?: UserPreferredLocale },
  ): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.userRepository.findOne({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return;
    }

    const localeFromRequest = normalizePreferredLocale(options?.preferredLocale);
    if (localeFromRequest) {
      applyPreferredLocaleIfProvided(user, localeFromRequest);
      await this.userRepository.save(user);
    }

    const rateLimitKey = `password-reset:rate-limit:${normalizedEmail}`;
    // Counted in one step, so parallel requests cannot all pass a read made before any was counted.
    const requestCount = await this.cacheService.increment(rateLimitKey, 3600); // 1 hour TTL
    if (requestCount > this.MAX_REQUESTS_PER_HOUR) {
      this.logger.warn(
        `Password reset limit reached for user ${user.id}; no email sent`,
      );
      return;
    }

    // Generate reset token + persist
    const token = randomUUID();
    const tokenKey = `password-reset:token:${token}`;
    await this.cacheService.set(tokenKey, { id: user.id, authVersion: user.authVersion }, this.TOKEN_EXPIRATION_SECONDS);

    // Not awaited: sending takes far longer than the lookup above, so waiting
    // for it would make the response slower for real accounts and give them
    // away. A failed send is logged, never returned, for the same reason.
    void this.dispatchResetEmail(user, token).catch((error: unknown) => {
      this.logger.error(
        `Password reset email failed for user ${user.id}: ${(error as Error).message}`,
        (error as Error).stack,
      );
    });
  }

  private async dispatchResetEmail(user: UserAccount, token: string): Promise<void> {
    await this.emailService.sendPasswordResetEmail(
      user.email,
      token,
      user.preferredLocale,
    );

    try {
      await this.eventPublisher.publishPasswordResetRequested({
        userId: user.id,
        email: user.email,
        token,
        expiresAt: new Date(
          Date.now() + this.TOKEN_EXPIRATION_SECONDS * 1000,
        ).toISOString(),
      });
    } catch (error) {
      this.logger.warn(
        `Password reset event publish failed for user ${user.id}: ${(error as Error).message}`,
      );
    }
  }

  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    const tokenKey = `password-reset:token:${token}`;
    const grant = await this.cacheService.get<{ id: string; authVersion: number }>(tokenKey);

    if (!grant) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    // Get user
    const user = await this.userRepository.findOne({
      where: { id: grant.id, authVersion: grant.authVersion },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    // Hash new password
    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.hash(newPassword, 12);

    // Only one confirmation can win, even when two workers read the same grant.
    const result = await this.userRepository.update(
      { id: grant.id, authVersion: grant.authVersion },
      { passwordHash, authVersion: grant.authVersion + 1 },
    );
    if (result.affected !== 1) {
      throw new BadRequestException('Invalid or expired password reset token');
    }

    // Delete token (invalidate after use)
    await this.cacheService.del(tokenKey);

    // Publish event
    await this.eventPublisher.publishPasswordResetCompleted({
      userId: user.id,
      email: user.email,
      timestamp: new Date().toISOString(),
    });
  }
}
