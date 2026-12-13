"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Card } from "@welpco/ui/card";
import { Button } from "@welpco/ui/button";
import { TextField } from "@welpco/ui/text-field";
import { Spinner } from "@welpco/ui/spinner";
import { Box } from "@welpco/ui/box";
import { Flex } from "@welpco/ui/flex";
import { Heading } from "@welpco/ui/heading";
import { Text } from "@welpco/ui/text";
import { Callout } from "@welpco/ui/callout";
import { FORM_SPACING, SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

export type EmailUpdateFormLabels = {
  title: string;
  description: string;
  emailLabel: string;
  emailPlaceholder: string;
  hint: string;
  submit: string;
  submitting?: string;
  /** Current password, asked for before the change is requested. */
  passwordLabel: string;
  /** Second step: the code sent to the new address. */
  codeHint: (email: string) => string;
  codeLabel: string;
  codeSubmit: string;
  codeCancel: string;
  validation: {
    emailInvalid: string;
    passwordRequired: string;
    codeInvalid: string;
  };
};

export interface EmailUpdateFormProps {
  defaultEmail?: string;
  loading?: boolean;
  error?: string;
  successMessage?: string;
  /** First step: asks for the change. The address is not swapped yet. */
  onSubmit?: (values: EmailUpdateValues) => void | Promise<void>;
  /** The new address while its code is awaited; shows the second step. */
  pendingEmail?: string | null;
  /** Second step: confirms the change with the code. */
  onConfirm?: (code: string) => void | Promise<void>;
  onCancelPending?: () => void;
  labels?: EmailUpdateFormLabels;
}

function createSchema(messages: EmailUpdateFormLabels["validation"]) {
  return z.object({
    email: z.string().email(messages.emailInvalid),
    currentPassword: z.string().min(1, messages.passwordRequired),
  });
}

export type EmailUpdateValues = z.infer<ReturnType<typeof createSchema>>;

const DEFAULT_LABELS: EmailUpdateFormLabels = {
  title: "Update email",
  description:
    "Change the email you sign in with. We'll send a code to the new address to confirm it's yours.",
  emailLabel: "Email Address",
  emailPlaceholder: "your@email.com",
  hint: "Your sign-in email changes only after you enter the code we send to the new address.",
  submit: "Update email",
  submitting: "Updating...",
  passwordLabel: "Current password",
  codeHint: (email) => `Enter the 6-digit code we sent to ${email}. Your sign-in email stays the same until you do.`,
  codeLabel: "Confirmation code",
  codeSubmit: "Confirm new email",
  codeCancel: "Use a different address",
  validation: {
    emailInvalid: "Enter a valid email",
    passwordRequired: "Current password is required",
    codeInvalid: "Enter the 6-digit code",
  },
};

export function EmailUpdateForm({
  defaultEmail = "",
  loading,
  error,
  successMessage,
  onSubmit,
  pendingEmail,
  onConfirm,
  onCancelPending,
  labels: labelsProp,
}: EmailUpdateFormProps) {
  const labels = labelsProp ?? DEFAULT_LABELS;
  const schema = useMemo(() => createSchema(labels.validation), [labels.validation]);

  const form = useForm<EmailUpdateValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: defaultEmail,
      currentPassword: "",
    },
  });
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  const handleSubmit = form.handleSubmit(async (values) => {
    await onSubmit?.(values);
    form.resetField("currentPassword");
    setCode("");
    setCodeError(null);
  });

  const handleConfirm = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setCodeError(labels.validation.codeInvalid);
      return;
    }
    await onConfirm?.(code);
  };

  return (
    <Card
      size="4"
      variant="surface"
      style={{ width: "100%", maxWidth: "100%", minWidth: 0 }}
    >
      <Flex direction="column" gap="5" style={{ minWidth: 0 }}>
        <Box>
          <Heading size="6" trim="start" mb={FORM_SPACING.titleGap}>
            {labels.title}
          </Heading>
          <Text size="2" color="gray">
            {labels.description}
          </Text>
        </Box>

        {error && (
          <Callout.Root color={SEMANTIC_COLOR.danger} variant="surface">
            <Callout.Text>{error}</Callout.Text>
          </Callout.Root>
        )}

        {successMessage && (
          <Callout.Root color={SEMANTIC_COLOR.success} variant="surface">
            <Callout.Text>{successMessage}</Callout.Text>
          </Callout.Root>
        )}

        {pendingEmail ? (
        <form onSubmit={handleConfirm}>
          <Box mb={FORM_SPACING.fieldGap}>
            <Text as="p" size="2" mb={FORM_SPACING.fieldGap}>
              {labels.codeHint(pendingEmail)}
            </Text>
            <Text as="label" size="2" weight="medium" htmlFor="email-update-code" mb={FORM_SPACING.labelGap}>
              {labels.codeLabel}
              <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
            </Text>
            <TextField.Root
              id="email-update-code"
              size="2"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              disabled={loading}
              required
              aria-required="true"
              aria-invalid={codeError ? true : undefined}
              aria-describedby={codeError ? "email-update-code-error" : undefined}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ""));
                setCodeError(null);
              }}
            />
            {codeError && (
              <Text id="email-update-code-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>
                {codeError}
              </Text>
            )}
          </Box>

          <Flex gap="3" wrap="wrap" mt={FORM_SPACING.submitGap}>
            <Button type="submit" size="2" color={SEMANTIC_COLOR.primary} disabled={loading}>
              {loading ? <Spinner /> : labels.codeSubmit}
            </Button>
            <Button type="button" size="2" variant="soft" color="gray" disabled={loading} onClick={onCancelPending}>
              {labels.codeCancel}
            </Button>
          </Flex>
        </form>
        ) : (
        <form onSubmit={handleSubmit}>
          <Box mb={FORM_SPACING.fieldGap}>
            <Text as="label" size="2" weight="medium" htmlFor="email-update" mb={FORM_SPACING.labelGap}>
              {labels.emailLabel}
              <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
            </Text>
            <TextField.Root
              id="email-update"
              placeholder={labels.emailPlaceholder}
              size="2"
              disabled={loading}
              required
              aria-required="true"
              aria-invalid={form.formState.errors.email ? true : undefined}
              aria-describedby={
                form.formState.errors.email ? "email-update-error" : undefined
              }
              {...form.register("email")}
            />
            {form.formState.errors.email && (
              <Text id="email-update-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>
                {form.formState.errors.email.message}
              </Text>
            )}
            <Text size="1" color="gray" mt={FORM_SPACING.helperGap}>
              {labels.hint}
            </Text>
          </Box>

          <Box mb={FORM_SPACING.fieldGap}>
            <Text as="label" size="2" weight="medium" htmlFor="email-update-password" mb={FORM_SPACING.labelGap}>
              {labels.passwordLabel}
              <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
            </Text>
            <TextField.Root
              id="email-update-password"
              type="password"
              autoComplete="current-password"
              size="2"
              disabled={loading}
              required
              aria-required="true"
              aria-invalid={form.formState.errors.currentPassword ? true : undefined}
              aria-describedby={
                form.formState.errors.currentPassword ? "email-update-password-error" : undefined
              }
              {...form.register("currentPassword")}
            />
            {form.formState.errors.currentPassword && (
              <Text id="email-update-password-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>
                {form.formState.errors.currentPassword.message}
              </Text>
            )}
          </Box>

          <Button type="submit" size="2" color={SEMANTIC_COLOR.primary} disabled={loading} mt={FORM_SPACING.submitGap}>
            {loading ? <Spinner /> : labels.submit}
          </Button>
        </form>
        )}
      </Flex>
    </Card>
  );
}
