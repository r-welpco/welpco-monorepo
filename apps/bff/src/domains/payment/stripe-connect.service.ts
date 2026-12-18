import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WelperProfile } from '../profile-management/entities/welper-profile.entity';
import { PayoutMethodChoice } from '../profile-management/entities/payout-method-choice.enum';
import { UserAccount } from '../user-management/entities/user-account.entity';
import { createStripeClient } from './stripe-client';
import {
  E2E_STRIPE_CONNECT_ACCOUNT_PREFIX,
  signupE2eBypassAllowed,
} from '../../common/signup-e2e-bypass';
import { EmailNotificationService } from '../notification/email-notification.service';
import {
  buildDashboardActionUrl,
  getFrontendBaseUrl,
} from '../notification/notification-locale.helper';
import { appendQuery } from '../../common/url-with-query.util';
import { emailLocaleForUser } from '../user-management/auth/user-locale.helper';

export interface StripeConnectLinkOptions {
  e2eBypass?: boolean;
}

export interface StripeConnectStatus {
  hasAccount: boolean;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  /** Where payouts are deposited; null when unknown or not a bank account. */
  bankAccount: StripeConnectBankAccount | null;
}

export interface StripeConnectBankAccount {
  bankName: string | null;
  last4: string;
}

/** The account's payout bank account: the default one, else the first. */
export function payoutBankAccount(
  externalAccounts: Array<{ object?: string; bank_name?: string | null; last4?: string | null; default_for_currency?: boolean | null }> | undefined,
): StripeConnectBankAccount | null {
  const banks = (externalAccounts ?? []).filter((a) => a.object === 'bank_account' && !!a.last4);
  const bank = banks.find((a) => a.default_for_currency) ?? banks[0];
  return bank ? { bankName: bank.bank_name?.trim() || null, last4: bank.last4 as string } : null;
}

@Injectable()
export class StripeConnectService {
  private readonly logger = new Logger(StripeConnectService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(WelperProfile)
    private readonly welperProfileRepo: Repository<WelperProfile>,
    @InjectRepository(UserAccount)
    private readonly userRepo: Repository<UserAccount>,
    @Optional()
    private readonly emailNotificationService?: EmailNotificationService,
  ) {}

  private stripe() {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    if (!key) {
      throw new BadRequestException('Stripe is not configured');
    }
    return createStripeClient(key);
  }

  private frontendBase(): string {
    return this.config.get<string>('FRONTEND_URL') || 'http://localhost:8081';
  }

  private payoutStepPath(locale: string): string {
    const prefix = locale === 'fr' ? '/fr' : '';
    return `${prefix}/dashboard/profile?tab=payout`;
  }

  private isE2eConnectAccount(accountId: string): boolean {
    return accountId.startsWith(E2E_STRIPE_CONNECT_ACCOUNT_PREFIX);
  }

  private e2eConnectStatus(): StripeConnectStatus {
    return {
      hasAccount: true,
      onboardingComplete: true,
      chargesEnabled: true,
      payoutsEnabled: true,
      detailsSubmitted: true,
      bankAccount: null,
    };
  }

  async getStatus(userId: string): Promise<StripeConnectStatus> {
    const profile = await this.requireWelperProfile(userId);
    if (!profile.stripeConnectAccountId) {
      return {
        hasAccount: false,
        onboardingComplete: false,
        chargesEnabled: false,
        payoutsEnabled: false,
        detailsSubmitted: false,
        bankAccount: null,
      };
    }
    const status = await this.getAccountStatus(profile.stripeConnectAccountId);
    await this.persistPayoutChoiceIfOnboardingComplete(profile, status);
    return status;
  }

  async getAccountStatus(accountId: string): Promise<StripeConnectStatus> {
    return this.isE2eConnectAccount(accountId) ? this.e2eConnectStatus() : this.fetchAccountStatus(accountId);
  }

  async syncAccount(userId: string): Promise<StripeConnectStatus> {
    const profile = await this.requireWelperProfile(userId);
    if (!profile.stripeConnectAccountId) {
      throw new BadRequestException('No Stripe Connect account exists yet');
    }
    const status = await this.fetchAccountStatus(profile.stripeConnectAccountId);
    await this.persistPayoutChoiceIfOnboardingComplete(profile, status);
    return status;
  }

  async isOnboardingComplete(userId: string): Promise<boolean> {
    const status = await this.getStatus(userId);
    return status.onboardingComplete;
  }

  async createAccountLink(
    userId: string,
    locale = 'en',
    options: StripeConnectLinkOptions = {},
  ): Promise<{ url: string }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const profile = await this.requireWelperProfile(userId);
    const base = this.frontendBase();
    const stepPath = this.payoutStepPath(locale);

    if (signupE2eBypassAllowed(options.e2eBypass === true)) {
      profile.stripeConnectAccountId = `${E2E_STRIPE_CONNECT_ACCOUNT_PREFIX}${userId}`;
      await this.welperProfileRepo.save(profile);
      return { url: appendQuery(`${base}${stepPath}`, { connect: 'return' }) };
    }

    const stripe = this.stripe();
    let accountId = profile.stripeConnectAccountId;

    if (!accountId) {
      const account = await stripe.accounts.create({
        type: 'express',
        country: 'CA',
        email: user.email,
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
        metadata: { userId },
      });
      accountId = account.id;
      profile.stripeConnectAccountId = accountId;
      await this.welperProfileRepo.save(profile);
    }

    const link = await stripe.accountLinks.create({
      account: accountId,
      type: 'account_onboarding',
      refresh_url: appendQuery(`${base}${stepPath}`, { connect: 'refresh' }),
      return_url: appendQuery(`${base}${stepPath}`, { connect: 'return' }),
    });

    if (!link.url) {
      throw new BadRequestException('Stripe did not return an account link URL');
    }

    return { url: link.url };
  }

  private async fetchAccountStatus(accountId: string): Promise<StripeConnectStatus> {
    const stripe = this.stripe();
    try {
      const account = await stripe.accounts.retrieve(accountId);
      const detailsSubmitted = account.details_submitted === true;
      const chargesEnabled = account.charges_enabled === true;
      const payoutsEnabled = account.payouts_enabled === true;
      // Stripe can keep the account enabled after a bank rejects a CAD payout.
      const failedBank = account.external_accounts?.data.some(
        (bank) => bank.object === 'bank_account' && bank.currency === 'cad' &&
          bank.default_for_currency && bank.status === 'errored',
      );
      const onboardingComplete =
        detailsSubmitted && (chargesEnabled || payoutsEnabled);
      return {
        hasAccount: true,
        onboardingComplete,
        chargesEnabled,
        payoutsEnabled: payoutsEnabled && !failedBank,
        detailsSubmitted,
        bankAccount: payoutBankAccount(account.external_accounts?.data),
      };
    } catch (err) {
      this.logger.warn(
        `Stripe Connect retrieve failed for ${accountId}: ${(err as Error).message}`,
      );
      throw new BadRequestException('Could not load Stripe Connect account status');
    }
  }

  private async persistPayoutChoiceIfOnboardingComplete(
    profile: WelperProfile,
    status: StripeConnectStatus,
  ): Promise<void> {
    if (
      !status.onboardingComplete ||
      profile.payoutMethodChoice === PayoutMethodChoice.STRIPE
    ) {
      return;
    }
    profile.payoutMethodChoice = PayoutMethodChoice.STRIPE;
    await this.welperProfileRepo.save(profile);
    await this.sendStripeConnectedEmail(profile);
  }

  private async sendStripeConnectedEmail(profile: WelperProfile): Promise<void> {
    if (!this.emailNotificationService?.sendStripeConnectedEmailForUser) {
      return;
    }
    try {
      const user = await this.userRepo.findOne({ where: { id: profile.welperId } });
      const locale = user ? emailLocaleForUser(user) : 'en';
      const accountUrl = buildDashboardActionUrl(
        this.config.get<string>('FRONTEND_URL') || getFrontendBaseUrl(),
        '/dashboard/profile',
        locale,
      );
      await this.emailNotificationService.sendStripeConnectedEmailForUser(
        profile.welperId,
        accountUrl,
        profile.firstName?.trim() || undefined,
      );
    } catch (err) {
      this.logger.warn(
        `Stripe connected email failed for welper ${profile.welperId}: ${(err as Error).message}`,
      );
    }
  }

  private async requireWelperProfile(userId: string): Promise<WelperProfile> {
    const profile = await this.welperProfileRepo.findOne({
      where: { welperId: userId },
    });
    if (!profile) throw new NotFoundException('Welper profile missing');
    return profile;
  }
}
