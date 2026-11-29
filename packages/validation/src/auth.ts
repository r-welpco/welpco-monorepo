import {
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { z } from "zod";
import { fillTemplate } from "./format";

/**
 * Schema factories for the auth and signup forms. Rules mirror the BFF DTOs
 * (`apps/bff/src/modules/auth/dto/*`); messages come from the caller so each
 * app passes its own translations (keys match `auth.*` in the web messages).
 */

// ─── Shared rules ────────────────────────────────────────────────────────────

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const NAME_MAX = 80;
/** `signup.constants.ts` BIO_MIN_LENGTH / BIO_MAX_LENGTH. */
export const BIO_MIN = 20;
export const BIO_MAX = 600;
export const ADULT_AGE = 18;

/** Countries offered in the phone picker (same list as the web identity step). */
export const SUPPORTED_PHONE_COUNTRIES = ["CA", "US", "GB", "AU", "FR", "DE", "IN", "MX"] as const;
export type SupportedPhoneCountry = (typeof SUPPORTED_PHONE_COUNTRIES)[number];

/** Matches the BFF `IsStrongPassword` validator (required on password reset/change). */
export const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,}$/;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Whole years between an ISO date (YYYY-MM-DD) and `now`, in UTC; null if invalid. */
export function ageOnUtc(dateOfBirth: string, now: Date = new Date()): number | null {
  if (!ISO_DATE.test(dateOfBirth)) return null;
  const dob = new Date(`${dateOfBirth}T00:00:00Z`);
  if (Number.isNaN(dob.getTime()) || dob.toISOString().slice(0, 10) !== dateOfBirth) return null;
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

/** "+1", "+44", … for the country picker. */
export function phoneDialCode(country: SupportedPhoneCountry): string {
  return `+${getCountryCallingCode(country as CountryCode)}`;
}

export type PasswordStrengthScore = 0 | 1 | 2 | 3 | 4;

/**
 * Same heuristic as the web sign-up meter: +1 for ≥8 chars, +1 for ≥12,
 * +1 for mixed case, +1 for digit and symbol. 0 = empty.
 */
export function scorePassword(password: string): PasswordStrengthScore {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(score, 4) as PasswordStrengthScore;
}

/**
 * Splits a stored E.164 number back into picker country + national number
 * (to pre-fill the form). Unsupported or unparsable numbers return null.
 */
export function fromE164(
  phone: string | null | undefined,
): { country: SupportedPhoneCountry; national: string } | null {
  if (!phone) return null;
  const parsed = parsePhoneNumberFromString(phone);
  const country = parsed?.country as SupportedPhoneCountry | undefined;
  if (!parsed || !country || !SUPPORTED_PHONE_COUNTRIES.includes(country)) return null;
  return { country, national: parsed.formatNational() };
}

/** E.164 number when valid for the country, otherwise null. */
export function toE164(national: string, country: SupportedPhoneCountry): string | null {
  const parsed = parsePhoneNumberFromString(national.trim(), country as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

// ─── Sign-up: email + password (`auth.register.begin.validation`) ───────────

export interface CredentialsMessages {
  emailInvalid: string;
  passwordMinLength: string;
  passwordMaxLength: string;
}

export function createCredentialsSchema(m: CredentialsMessages) {
  return z.object({
    email: z.string().trim().toLowerCase().email(m.emailInvalid),
    password: z.string().min(PASSWORD_MIN, m.passwordMinLength).max(PASSWORD_MAX, m.passwordMaxLength),
  });
}

// ─── Sign in ─────────────────────────────────────────────────────────────────

export interface LoginMessages {
  emailInvalid: string;
  passwordRequired: string;
}

export function createLoginSchema(m: LoginMessages) {
  return z.object({
    email: z.string().trim().toLowerCase().email(m.emailInvalid),
    password: z.string().min(1, m.passwordRequired),
  });
}

// ─── Forgot password (`auth.forgotPassword.validation`) ─────────────────────

export function createForgotPasswordSchema(m: { emailInvalid: string }) {
  return z.object({
    email: z.string().trim().toLowerCase().email(m.emailInvalid),
  });
}

// ─── Identity step (`auth.register.steps.identity.validation`) ───────────────

export interface IdentityMessages {
  firstNameRequired: string;
  firstNameMax: string;
  lastNameRequired: string;
  lastNameMax: string;
  countryRequired: string;
  phoneRequired: string;
  phoneInvalid: string;
  dobRequired: string;
  dobInvalid: string;
  /** Customer under 18. */
  dobMinAge: string;
  /** Welper under 18 (the BFF returns MINOR_SIGNUP_UNAVAILABLE). */
  welperMinorUnavailable: string;
  tosRequired: string;
  privacyRequired: string;
}

export interface IdentitySchemaOptions {
  role: "customer" | "welper";
  /** Injectable clock for tests. */
  now?: Date;
}

export function createIdentitySchema(m: IdentityMessages, options: IdentitySchemaOptions) {
  return z
    .object({
      firstName: z.string().trim().min(1, m.firstNameRequired).max(NAME_MAX, m.firstNameMax),
      lastName: z.string().trim().min(1, m.lastNameRequired).max(NAME_MAX, m.lastNameMax),
      countryCode: z.enum(SUPPORTED_PHONE_COUNTRIES, {
        errorMap: () => ({ message: m.countryRequired }),
      }),
      phoneNational: z.string().trim().min(1, m.phoneRequired),
      /** YYYY-MM-DD */
      dateOfBirth: z.string().min(1, m.dobRequired),
      acceptTos: z.boolean().refine((v) => v, { message: m.tosRequired }),
      acceptPrivacy: z.boolean().refine((v) => v, { message: m.privacyRequired }),
    })
    .superRefine((values, ctx) => {
      if (values.phoneNational && !toE164(values.phoneNational, values.countryCode)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["phoneNational"], message: m.phoneInvalid });
      }
      if (!values.dateOfBirth) return;
      const age = ageOnUtc(values.dateOfBirth, options.now);
      if (age === null || age < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dateOfBirth"], message: m.dobInvalid });
      } else if (age < ADULT_AGE) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateOfBirth"],
          message: options.role === "welper" ? m.welperMinorUnavailable : m.dobMinAge,
          params: { reason: "underage" },
        });
      }
    });
}

export type IdentityFormValues = z.infer<ReturnType<typeof createIdentitySchema>>;

/** Body for `POST /api/auth/signup/step/identity`. */
export interface IdentityStepPayload {
  firstName: string;
  lastName: string;
  phone: string;
  dateOfBirth: string;
  tosAcceptedAt: string;
  privacyAcceptedAt: string;
}

/**
 * Converts validated form values to the BFF payload. Keeps earlier acceptance
 * timestamps when the user comes back to the step.
 */
export function toIdentityStepPayload(
  values: IdentityFormValues,
  previous: { tosAcceptedAt?: string | null; privacyAcceptedAt?: string | null } = {},
  now: Date = new Date(),
): IdentityStepPayload {
  const phone = toE164(values.phoneNational, values.countryCode);
  if (!phone) throw new Error("toIdentityStepPayload: validate the form first");
  const stamp = now.toISOString();
  return {
    firstName: values.firstName,
    lastName: values.lastName,
    phone,
    dateOfBirth: values.dateOfBirth,
    tosAcceptedAt: previous.tosAcceptedAt ?? stamp,
    privacyAcceptedAt: previous.privacyAcceptedAt ?? stamp,
  };
}

// ─── Welper bio (`auth.register.steps.welperBio.validation`) ─────────────────

export interface WelperBioMessages {
  /** Template with `{min}`. */
  bioMin: string;
  /** Template with `{max}`. */
  bioMax: string;
}

export function createWelperBioSchema(m: WelperBioMessages) {
  return z.object({
    bio: z
      .string()
      .trim()
      .min(BIO_MIN, fillTemplate(m.bioMin, { min: BIO_MIN }))
      .max(BIO_MAX, fillTemplate(m.bioMax, { max: BIO_MAX })),
  });
}

// ─── Email verification code (`auth.verification.validation`) ───────────────

export function createVerificationCodeSchema(m: { codeFormat: string }) {
  return z.object({
    code: z.string().trim().regex(/^[0-9]{6}$/, m.codeFormat),
  });
}

// ─── Strong password (reset / change) ────────────────────────────────────────

export function createStrongPasswordSchema(m: { passwordStrength: string; passwordMaxLength: string }) {
  return z.string().max(PASSWORD_MAX, m.passwordMaxLength).regex(STRONG_PASSWORD_REGEX, m.passwordStrength);
}
