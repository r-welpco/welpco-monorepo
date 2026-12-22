"use client";

import { errorText } from "@/lib/api/error-text";
import { useState } from "react";
import { MailCheck } from "lucide-react";

import { TurnstileWidget } from "@/components/security/turnstile-widget";
import { Btn, Callout } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import type {
  ResendVerificationHuman,
  ResendVerificationResult,
} from "@/lib/hooks/use-resend-verification";
import {
  useDashboardCommonLabels,
  useEmailVerificationDialogLabels,
} from "@/lib/i18n/use-dashboard-labels";

export interface EmailVerificationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email?: string;
  pending?: boolean;
  onResend: (human?: ResendVerificationHuman) => Promise<ResendVerificationResult>;
}

/**
 * Shown when an action needs a verified email: says where the link went and
 * sends a fresh one. Same contract as the classic dialog.
 */
export function EmailVerificationDialog({
  open,
  onOpenChange,
  email,
  pending,
  onResend,
}: EmailVerificationDialogProps) {
  const labels = useEmailVerificationDialogLabels();
  const common = useDashboardCommonLabels();
  const target = email ?? labels.emailFallback;
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const sent = successMessage !== null;

  function handleOpenChange(next: boolean) {
    if (!next) {
      setTurnstileToken(null);
      setTurnstileError(null);
      setSendError(null);
      setSuccessMessage(null);
      setTurnstileResetKey((key) => key + 1);
    }
    onOpenChange(next);
  }

  async function send() {
    if (turnstileEnabled && !turnstileToken) {
      setTurnstileError(common.turnstileComplete);
      return;
    }
    setTurnstileError(null);
    setSendError(null);
    try {
      const result = await onResend({ turnstileToken: turnstileToken ?? undefined });
      setSuccessMessage(result.outcome === "sent" ? labels.sent : labels.alreadyVerified);
    } catch (err) {
      setTurnstileResetKey((key) => key + 1);
      setTurnstileToken(null);
      setSendError(errorText(err, labels.sendFailed));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={labels.title}
      description={sent ? undefined : labels.description(target)}
      size="sm"
      busy={pending}
      footer={
        sent ? (
          <Btn onClick={() => handleOpenChange(false)}>{labels.close}</Btn>
        ) : (
          <>
            <Btn variant="secondary" disabled={pending} onClick={() => handleOpenChange(false)}>
              {labels.close}
            </Btn>
            <Btn loading={pending} onClick={() => void send()}>
              {labels.resend}
            </Btn>
          </>
        )
      }
    >
      {sent ? (
        <Callout tone="green" role="status">
          <span className="nx-dialog-inline">
            <MailCheck size={18} aria-hidden />
            {successMessage}
          </span>
        </Callout>
      ) : null}
      {sendError ? (
        <Callout tone="red" role="alert">
          {sendError}
        </Callout>
      ) : null}
      {!sent && turnstileEnabled ? (
        <>
          <TurnstileWidget
            action="resend_verification"
            resetKey={turnstileResetKey}
            onToken={setTurnstileToken}
          />
          {turnstileError ? (
            <span className="nx-error" role="alert">
              {turnstileError}
            </span>
          ) : null}
        </>
      ) : null}
    </Dialog>
  );
}
