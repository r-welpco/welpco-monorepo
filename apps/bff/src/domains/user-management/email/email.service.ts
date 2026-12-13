import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { maskEmail } from '../../../common/mask.util';
import {
  getBackgroundCheckInviteEmailHtml,
  getBackgroundCheckInviteEmailSubject,
  getBackgroundCheckInviteEmailText,
  getEmailChangeCodeEmailHtml,
  getEmailChangeCodeEmailSubject,
  getEmailChangeNoticeEmailHtml,
  getEmailChangeNoticeEmailSubject,
  getGuardianReviewEmailHtml,
  getGuardianReviewEmailSubject,
  getGuardianReviewEmailText,
  getPasswordResetEmailHtml,
  getPasswordResetEmailSubject,
  getVerificationEmailHtml,
  getVerificationEmailSubject,
  hasResendApiKey,
  sendMail,
  type EmailLocale,
  type SmtpConfig,
} from '@welpco/email';
import {
  localePathPrefix,
  resolvePreferredLocale,
  type UserPreferredLocale,
} from '../../../common/preferred-locale';

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly mailConfig: SmtpConfig;
  private readonly publicAppUrl: string;
  private readonly deliveryMode: 'resend' | 'smtp';

  constructor(private configService: ConfigService) {
    const isProduction = process.env.NODE_ENV === 'production';
    const resendApiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();
    const smtpHost = this.configService.get<string>('SMTP_HOST');
    const smtpPort = this.configService.get<number>('SMTP_PORT');
    const smtpUser = this.configService.get<string>('SMTP_USER') || '';
    const smtpPass =
      this.configService.get<string>('SMTP_PASS') ||
      this.configService.get<string>('SMTP_PASSWORD') ||
      '';

    this.mailConfig = {
      host: smtpHost || 'localhost',
      port: smtpPort || 1025,
      from: this.configService.get<string>('SMTP_FROM') || 'noreply@welpco.com',
      user: smtpUser || undefined,
      pass: smtpPass || undefined,
      resendApiKey: resendApiKey || undefined,
    };

    this.deliveryMode = hasResendApiKey(this.mailConfig) ? 'resend' : 'smtp';

    if (isProduction && this.deliveryMode === 'smtp') {
      if (!smtpHost || smtpHost === 'localhost') {
        throw new Error(
          'Set RESEND_API_KEY (recommended on Vercel) or SMTP_HOST to a real mail server in production',
        );
      }
      if (!smtpPort || smtpPort === 1025) {
        throw new Error('SMTP_PORT must be set to a valid port in production (not 1025)');
      }
    }

    if (isProduction && this.deliveryMode === 'resend' && !this.mailConfig.from) {
      throw new Error('SMTP_FROM must be set when using Resend in production');
    }

    const frontendUrl = this.configService.get<string>('FRONTEND_URL')?.trim();
    if (isProduction) {
      if (!frontendUrl) {
        throw new Error(
          'FRONTEND_URL must be set in production (public web origin for reset/verify email links)',
        );
      }
      if (/localhost|127\.0\.0\.1/i.test(frontendUrl)) {
        throw new Error('FRONTEND_URL must not point at localhost in production');
      }
    }

    this.publicAppUrl =
      this.configService.get<string>('PUBLIC_APP_URL') ||
      frontendUrl ||
      'http://localhost:8081';

    if (this.deliveryMode === 'resend') {
      this.logger.log(
        `Email service configured: Resend HTTP API (${isProduction ? 'production' : 'development'})`,
      );
    } else {
      const { host, port } = this.mailConfig;
      this.logger.log(
        `Email service configured: SMTP ${host}:${port} (secure=${port === 465})`,
      );
    }
  }

  private localizedAuthUrl(path: string, locale: UserPreferredLocale): string {
    const baseUrl =
      this.configService.get<string>('FRONTEND_URL')?.trim() || 'http://localhost:8081';
    return `${baseUrl}${localePathPrefix(locale)}${path}`;
  }

  async sendEmail(options: EmailOptions): Promise<void> {
    try {
      await sendMail(
        {
          to: options.to,
          subject: options.subject,
          html: options.html,
          text: options.text,
          from: this.mailConfig.from,
        },
        undefined,
        this.mailConfig,
      );

      this.logger.log(`Email sent successfully to ${maskEmail(options.to)}`);
    } catch (error) {
      this.logger.error(
        `Failed to send email to ${maskEmail(options.to)}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  async sendVerificationEmail(
    email: string,
    code: string,
    localeInput?: UserPreferredLocale,
    firstName?: string,
  ): Promise<void> {
    const locale = resolvePreferredLocale(localeInput) as EmailLocale;
    const verificationUrl = `${this.localizedAuthUrl('/verification', locale)}?email=${encodeURIComponent(email)}`;

    const html = getVerificationEmailHtml({
      code,
      verificationUrl,
      locale,
      publicAppUrl: this.publicAppUrl,
      firstName,
    });

    await this.sendEmail({
      to: email,
      subject: getVerificationEmailSubject(locale),
      html,
    });
  }

  /** The code that confirms an email change, sent to the new address. */
  async sendEmailChangeCodeEmail(
    newEmail: string,
    code: string,
    localeInput?: UserPreferredLocale,
  ): Promise<void> {
    const locale = resolvePreferredLocale(localeInput) as EmailLocale;
    await this.sendEmail({
      to: newEmail,
      subject: getEmailChangeCodeEmailSubject(locale),
      html: getEmailChangeCodeEmailHtml({ code, locale, publicAppUrl: this.publicAppUrl }),
    });
  }

  /** Tells the current address that a change was requested. */
  async sendEmailChangeNoticeEmail(
    currentEmail: string,
    maskedNewEmail: string,
    localeInput?: UserPreferredLocale,
  ): Promise<void> {
    const locale = resolvePreferredLocale(localeInput) as EmailLocale;
    await this.sendEmail({
      to: currentEmail,
      subject: getEmailChangeNoticeEmailSubject(locale),
      html: getEmailChangeNoticeEmailHtml({ maskedNewEmail, locale, publicAppUrl: this.publicAppUrl }),
    });
  }

  async sendPasswordResetEmail(
    email: string,
    token: string,
    localeInput?: UserPreferredLocale,
    firstName?: string,
  ): Promise<void> {
    const locale = resolvePreferredLocale(localeInput) as EmailLocale;
    const resetUrl = `${this.localizedAuthUrl('/reset-password', locale)}?token=${token}&email=${encodeURIComponent(email)}`;

    const html = getPasswordResetEmailHtml({
      resetUrl,
      locale,
      publicAppUrl: this.publicAppUrl,
      firstName,
    });

    await this.sendEmail({
      to: email,
      subject: getPasswordResetEmailSubject(locale),
      html,
    });
  }

  async sendBackgroundCheckInviteEmail(
    email: string,
    applicantUrl: string,
    options?: { locale?: UserPreferredLocale; firstName?: string },
  ): Promise<void> {
    const locale = resolvePreferredLocale(options?.locale) as EmailLocale;
    const params = {
      applicantUrl,
      locale,
      publicAppUrl: this.publicAppUrl,
      firstName: options?.firstName,
    };

    await this.sendEmail({
      to: email,
      subject: getBackgroundCheckInviteEmailSubject(locale),
      html: getBackgroundCheckInviteEmailHtml(params),
      text: getBackgroundCheckInviteEmailText(params),
    });
  }

  async sendGuardianReviewEmail(
    email: string,
    token: string,
    options: {
      locale?: UserPreferredLocale;
      guardianName: string;
      minorFirstName: string;
      minorLastName?: string;
    },
  ): Promise<void> {
    const locale = resolvePreferredLocale(options.locale) as EmailLocale;
    const reviewUrl = `${this.localizedAuthUrl('/guardian/review', locale)}?token=${encodeURIComponent(token)}`;
    const params = {
      reviewUrl,
      guardianName: options.guardianName,
      minorFirstName: options.minorFirstName,
      minorLastName: options.minorLastName,
      locale,
      publicAppUrl: this.publicAppUrl,
    };

    await this.sendEmail({
      to: email,
      subject: getGuardianReviewEmailSubject(locale),
      html: getGuardianReviewEmailHtml(params),
      text: getGuardianReviewEmailText(params),
    });
  }
}
