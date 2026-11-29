import { describe, expect, it } from "vitest";
import {
  ageOnUtc,
  createCredentialsSchema,
  createForgotPasswordSchema,
  createIdentitySchema,
  createLoginSchema,
  createStrongPasswordSchema,
  createVerificationCodeSchema,
  createWelperBioSchema,
  fromE164,
  phoneDialCode,
  scorePassword,
  STRONG_PASSWORD_REGEX,
  toE164,
  toIdentityStepPayload,
  type IdentityMessages,
} from "./auth";
import { fieldErrors, fillTemplate } from "./format";

const identityMessages: IdentityMessages = {
  firstNameRequired: "firstNameRequired",
  firstNameMax: "firstNameMax",
  lastNameRequired: "lastNameRequired",
  lastNameMax: "lastNameMax",
  countryRequired: "countryRequired",
  phoneRequired: "phoneRequired",
  phoneInvalid: "phoneInvalid",
  dobRequired: "dobRequired",
  dobInvalid: "dobInvalid",
  dobMinAge: "dobMinAge",
  welperMinorUnavailable: "welperMinorUnavailable",
  tosRequired: "tosRequired",
  privacyRequired: "privacyRequired",
};

const NOW = new Date("2026-11-06T12:00:00Z");

const validIdentity = {
  firstName: "  Ada ",
  lastName: "Lovelace",
  countryCode: "CA" as const,
  phoneNational: "416 555 0123",
  dateOfBirth: "1990-05-17",
  acceptTos: true,
  acceptPrivacy: true,
};

function messagesFor(result: { success: boolean; error?: { issues: { path: (string | number)[]; message: string }[] } }) {
  if (result.success || !result.error) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
}

describe("ageOnUtc", () => {
  it("counts whole years and handles the birthday boundary", () => {
    expect(ageOnUtc("2008-11-06", NOW)).toBe(18);
    expect(ageOnUtc("2008-11-07", NOW)).toBe(17);
  });

  it("rejects malformed and impossible dates", () => {
    expect(ageOnUtc("06/11/2008", NOW)).toBeNull();
    expect(ageOnUtc("2008-02-30", NOW)).toBeNull();
    expect(ageOnUtc("", NOW)).toBeNull();
  });
});

describe("toE164", () => {
  it("formats valid numbers and rejects invalid ones", () => {
    expect(toE164("(416) 555-0123", "CA")).toBe("+14165550123");
    expect(toE164("06 12 34 56 78", "FR")).toBe("+33612345678");
    expect(toE164("12345", "CA")).toBeNull();
  });
});

describe("createCredentialsSchema", () => {
  const schema = createCredentialsSchema({
    emailInvalid: "emailInvalid",
    passwordMinLength: "passwordMinLength",
    passwordMaxLength: "passwordMaxLength",
  });

  it("normalises the email like the BFF (trim + lowercase)", () => {
    const parsed = schema.parse({ email: "  Ada@Example.COM ", password: "12345678" });
    expect(parsed.email).toBe("ada@example.com");
  });

  it("enforces 8–128 characters", () => {
    expect(messagesFor(schema.safeParse({ email: "a@b.co", password: "1234567" }))).toEqual({
      password: "passwordMinLength",
    });
    expect(messagesFor(schema.safeParse({ email: "a@b.co", password: "x".repeat(129) }))).toEqual({
      password: "passwordMaxLength",
    });
  });

  it("rejects invalid emails", () => {
    expect(messagesFor(schema.safeParse({ email: "nope", password: "12345678" }))).toEqual({
      email: "emailInvalid",
    });
  });
});

describe("createLoginSchema / createForgotPasswordSchema", () => {
  it("requires a password but no minimum length on login", () => {
    const schema = createLoginSchema({ emailInvalid: "emailInvalid", passwordRequired: "passwordRequired" });
    expect(schema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(messagesFor(schema.safeParse({ email: "a@b.co", password: "" }))).toEqual({
      password: "passwordRequired",
    });
  });

  it("validates the reset email", () => {
    const schema = createForgotPasswordSchema({ emailInvalid: "emailInvalid" });
    expect(schema.parse({ email: " A@B.co " }).email).toBe("a@b.co");
    expect(schema.safeParse({ email: "a@" }).success).toBe(false);
  });
});

describe("createIdentitySchema", () => {
  const customer = createIdentitySchema(identityMessages, { role: "customer", now: NOW });
  const welper = createIdentitySchema(identityMessages, { role: "welper", now: NOW });

  it("accepts a valid adult and trims names", () => {
    const parsed = customer.parse(validIdentity);
    expect(parsed.firstName).toBe("Ada");
  });

  it("reports each missing field with its own message", () => {
    const result = customer.safeParse({
      firstName: "",
      lastName: "",
      countryCode: "CA",
      phoneNational: "",
      dateOfBirth: "",
      acceptTos: false,
      acceptPrivacy: false,
    });
    expect(messagesFor(result)).toEqual({
      firstName: "firstNameRequired",
      lastName: "lastNameRequired",
      phoneNational: "phoneRequired",
      dateOfBirth: "dobRequired",
      acceptTos: "tosRequired",
      acceptPrivacy: "privacyRequired",
    });
  });

  it("caps names at 80 characters", () => {
    expect(messagesFor(customer.safeParse({ ...validIdentity, lastName: "x".repeat(81) }))).toEqual({
      lastName: "lastNameMax",
    });
  });

  it("validates the phone for the selected country", () => {
    expect(messagesFor(customer.safeParse({ ...validIdentity, phoneNational: "12345" }))).toEqual({
      phoneNational: "phoneInvalid",
    });
    expect(
      messagesFor(customer.safeParse({ ...validIdentity, countryCode: "ZZ" as unknown as "CA" })),
    ).toEqual({ countryCode: "countryRequired" });
  });

  it("uses the role-specific message for under-18s", () => {
    const minor = { ...validIdentity, dateOfBirth: "2010-01-01" };
    expect(messagesFor(customer.safeParse(minor))).toEqual({ dateOfBirth: "dobMinAge" });
    expect(messagesFor(welper.safeParse(minor))).toEqual({ dateOfBirth: "welperMinorUnavailable" });
  });

  it("rejects invalid and future dates of birth", () => {
    expect(messagesFor(customer.safeParse({ ...validIdentity, dateOfBirth: "1990-13-01" }))).toEqual({
      dateOfBirth: "dobInvalid",
    });
    expect(messagesFor(customer.safeParse({ ...validIdentity, dateOfBirth: "2027-01-01" }))).toEqual({
      dateOfBirth: "dobInvalid",
    });
  });
});

describe("toIdentityStepPayload", () => {
  const schema = createIdentitySchema(identityMessages, { role: "customer", now: NOW });

  it("builds the BFF body with E.164 phone and acceptance timestamps", () => {
    const values = schema.parse(validIdentity);
    expect(toIdentityStepPayload(values, {}, NOW)).toEqual({
      firstName: "Ada",
      lastName: "Lovelace",
      phone: "+14165550123",
      dateOfBirth: "1990-05-17",
      tosAcceptedAt: "2026-11-06T12:00:00.000Z",
      privacyAcceptedAt: "2026-11-06T12:00:00.000Z",
    });
  });

  it("keeps earlier acceptance timestamps", () => {
    const values = schema.parse(validIdentity);
    const payload = toIdentityStepPayload(
      values,
      { tosAcceptedAt: "2026-01-01T00:00:00.000Z", privacyAcceptedAt: null },
      NOW,
    );
    expect(payload.tosAcceptedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(payload.privacyAcceptedAt).toBe("2026-11-06T12:00:00.000Z");
  });
});

describe("createWelperBioSchema", () => {
  const schema = createWelperBioSchema({
    bioMin: "Bio must be at least {min} characters",
    bioMax: "Bio must be {max} characters or fewer",
  });

  it("measures the trimmed bio against 20–600", () => {
    expect(messagesFor(schema.safeParse({ bio: `   ${"x".repeat(19)}   ` }))).toEqual({
      bio: "Bio must be at least 20 characters",
    });
    expect(messagesFor(schema.safeParse({ bio: "x".repeat(601) }))).toEqual({
      bio: "Bio must be 600 characters or fewer",
    });
    expect(schema.safeParse({ bio: "x".repeat(20) }).success).toBe(true);
  });
});

describe("createVerificationCodeSchema", () => {
  const schema = createVerificationCodeSchema({ codeFormat: "codeFormat" });

  it("accepts exactly six digits, ignoring surrounding spaces", () => {
    expect(schema.parse({ code: " 123456 " }).code).toBe("123456");
    for (const code of ["12345", "1234567", "12a456", ""]) {
      expect(schema.safeParse({ code }).success).toBe(false);
    }
  });
});

describe("strong password", () => {
  it("matches the BFF rule", () => {
    expect(STRONG_PASSWORD_REGEX.test("Customer123!")).toBe(true);
    expect(STRONG_PASSWORD_REGEX.test("customer123!")).toBe(false);
    expect(STRONG_PASSWORD_REGEX.test("Customer123")).toBe(false);
    const schema = createStrongPasswordSchema({ passwordStrength: "weak", passwordMaxLength: "long" });
    expect(schema.safeParse("Aa1!".repeat(33)).success).toBe(false);
  });
});

describe("fillTemplate", () => {
  it("replaces known placeholders and leaves unknown ones", () => {
    expect(fillTemplate("{count} more to go ({min} min)", { count: 3, min: 20 })).toBe("3 more to go (20 min)");
    expect(fillTemplate("Hi {name}", {})).toBe("Hi {name}");
  });
});

describe("phoneDialCode", () => {
  it("returns the calling code for each supported country", () => {
    expect(phoneDialCode("CA")).toBe("+1");
    expect(phoneDialCode("GB")).toBe("+44");
    expect(phoneDialCode("MX")).toBe("+52");
  });
});

describe("scorePassword", () => {
  it("matches the web meter heuristic", () => {
    expect(scorePassword("")).toBe(0);
    expect(scorePassword("short")).toBe(0);
    expect(scorePassword("abcdefgh")).toBe(1);
    expect(scorePassword("abcdefghijkl")).toBe(2);
    expect(scorePassword("Abcdefghijkl")).toBe(3);
    expect(scorePassword("Abcdefghij1!")).toBe(4);
  });
});

describe("fromE164", () => {
  it("round-trips supported numbers for pre-filling the form", () => {
    const parts = fromE164("+14165550123");
    expect(parts).toEqual({ country: "CA", national: "(416) 555-0123" });
    expect(toE164(parts!.national, parts!.country)).toBe("+14165550123");
  });

  it("returns null for empty, invalid or unsupported numbers", () => {
    expect(fromE164(null)).toBeNull();
    expect(fromE164("nope")).toBeNull();
    expect(fromE164("+81312345678")).toBeNull(); // Japan isn't in the picker
  });
});

describe("fieldErrors", () => {
  it("keeps the first message per field", () => {
    const schema = createCredentialsSchema({
      emailInvalid: "emailInvalid",
      passwordMinLength: "passwordMinLength",
      passwordMaxLength: "passwordMaxLength",
    });
    const result = schema.safeParse({ email: "x", password: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({ email: "emailInvalid", password: "passwordMinLength" });
    }
  });
});
