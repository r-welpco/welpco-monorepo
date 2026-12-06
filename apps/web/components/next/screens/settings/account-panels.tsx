"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Mail, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Btn, Callout, Field, Input } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { Panel, SaveFoot } from "@/components/next/ui/panel";
import { EmailVerificationRequiredError } from "@/lib/api/client";
import { performClientSignOut } from "@/lib/auth/client-sign-out";
import { useBookableAction } from "@/lib/hooks/use-bookable-action";
import { useChangePassword, useDeleteAccount, useUpdateEmail } from "@/lib/hooks/use-settings";
import {
  useDashboardSettingsFormLabels,
  useDashboardSettingsLabels,
} from "@/lib/i18n/use-dashboard-labels";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 8;

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** The sign-in address: where it stands, and a form to change it. */
export function EmailPanel({ email }: { email: string }) {
  const t = useTranslations("next.settings.account");
  const settingsLabels = useDashboardSettingsLabels();
  const formLabels = useDashboardSettingsFormLabels();
  const { data: session } = useSession();
  const update = useUpdateEmail();
  // Changing the email is gated on a verified address; a refusal opens the
  // verification dialog instead of a bare error.
  const bookable = useBookableAction();

  const [saved, setSaved] = useState(email);
  const [draft, setDraft] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const value = draft ?? saved;
  const dirty = value.trim().toLowerCase() !== saved.trim().toLowerCase();
  // Only the address the session knows about can be called verified.
  const verified =
    session?.user?.emailVerified === true &&
    (session.user.email ?? "").toLowerCase() === saved.toLowerCase();

  async function save() {
    if (update.isPending) return;
    const next = value.trim();
    if (!EMAIL_PATTERN.test(next)) {
      setFieldError(formLabels.emailValidation.emailInvalid);
      return;
    }
    setSaveError(null);
    try {
      await update.mutateAsync({ email: next });
      setSaved(next);
      setDraft(null);
      setJustSaved(true);
    } catch (err) {
      if (err instanceof EmailVerificationRequiredError) {
        bookable.setDialogOpen(true);
        return;
      }
      setSaveError(messageOf(err, settingsLabels.genericError));
    }
  }

  return (
    <Panel
      Icon={Mail}
      title={t("emailTitle")}
      lead={t("emailLead")}
      status={
        verified
          ? { tone: "green", label: t("verified") }
          : { tone: "amber", label: t("notVerified") }
      }
      footer={
        <SaveFoot
          note={dirty ? t("unsaved") : justSaved ? t("emailSaved") : null}
          tone={!dirty && justSaved ? "good" : "muted"}
        >
          <Btn onClick={() => void save()} loading={update.isPending} disabled={!dirty}>
            {formLabels.emailSubmit}
          </Btn>
        </SaveFoot>
      }
    >
      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />

      {saveError ? (
        <Callout tone="red" role="alert">
          {saveError}
        </Callout>
      ) : null}

      {!verified && !dirty ? (
        <Callout
          tone="amber"
          title={t("verifyTitle")}
          action={
            <Btn size="sm" variant="secondary" onClick={() => bookable.setDialogOpen(true)}>
              {t("verifyAction")}
            </Btn>
          }
        >
          {t("verifyBody", { email: saved })}
        </Callout>
      ) : null}

      <Field
        label={formLabels.emailLabel}
        hint={dirty ? formLabels.emailHint : undefined}
        error={fieldError}
      >
        {(ids) => (
          <Input
            id={ids.id}
            aria-describedby={ids.describedBy}
            aria-invalid={ids.invalid}
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={formLabels.emailPlaceholder}
            value={value}
            onChange={(event) => {
              setDraft(event.target.value);
              setFieldError(null);
              setJustSaved(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && dirty) void save();
            }}
          />
        )}
      </Field>
    </Panel>
  );
}

type PasswordField = "current" | "next" | "confirm";

/** 0 empty, 1 too short, 2 fair, 3 strong: same scale as the classic form. */
function strengthOf(password: string): 0 | 1 | 2 | 3 {
  if (password.length === 0) return 0;
  if (password.length < PASSWORD_MIN) return 1;
  if (password.length < 12) return 2;
  return /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) ? 3 : 2;
}

export function PasswordPanel() {
  const t = useTranslations("next.settings.account");
  const settingsLabels = useDashboardSettingsLabels();
  const formLabels = useDashboardSettingsFormLabels();
  const change = useChangePassword();

  const [values, setValues] = useState<Record<PasswordField, string>>({
    current: "",
    next: "",
    confirm: "",
  });
  const [errors, setErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [shown, setShown] = useState(false);

  const started = values.current !== "" || values.next !== "" || values.confirm !== "";
  const strength = strengthOf(values.next);
  const strengthLabel = [
    "",
    formLabels.passwordStrengthWeak,
    formLabels.passwordStrengthMedium,
    formLabels.passwordStrengthStrong,
  ][strength];

  function set(key: PasswordField, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setJustSaved(false);
  }

  async function save() {
    if (change.isPending) return;
    const v = formLabels.passwordValidation;
    const found: Partial<Record<PasswordField, string>> = {};
    if (values.current.length === 0) found.current = v.currentRequired;
    if (values.next.length < PASSWORD_MIN) found.next = v.newMin;
    else if (values.next === values.current) found.next = v.sameAsCurrent;
    if (values.confirm.length === 0) found.confirm = v.confirmMin;
    else if (values.confirm !== values.next) found.confirm = v.mismatch;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaveError(null);
    try {
      await change.mutateAsync({ currentPassword: values.current, newPassword: values.next });
      setValues({ current: "", next: "", confirm: "" });
      setJustSaved(true);
    } catch (err) {
      setSaveError(messageOf(err, settingsLabels.genericError));
    }
  }

  const inputType = shown ? "text" : "password";

  return (
    <Panel
      Icon={KeyRound}
      title={t("passwordTitle")}
      lead={formLabels.passwordDescription}
      footer={
        <SaveFoot
          note={justSaved ? settingsLabels.passwordUpdated : null}
          tone={justSaved ? "good" : "muted"}
        >
          <Btn onClick={() => void save()} loading={change.isPending} disabled={!started}>
            {formLabels.passwordSubmit}
          </Btn>
        </SaveFoot>
      }
    >
      {saveError ? (
        <Callout tone="red" role="alert">
          {saveError}
        </Callout>
      ) : null}

      <form
        className="nx-settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field label={formLabels.passwordCurrent} error={errors.current}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              type={inputType}
              autoComplete="current-password"
              value={values.current}
              onChange={(event) => set("current", event.target.value)}
            />
          )}
        </Field>

        <Field
          label={formLabels.passwordNew}
          hint={
            strength > 0 ? formLabels.passwordStrength(strengthLabel) : t("passwordRule", { min: PASSWORD_MIN })
          }
          error={errors.next}
        >
          {(ids) => (
            <>
              <Input
                id={ids.id}
                aria-describedby={ids.describedBy}
                aria-invalid={ids.invalid}
                type={inputType}
                autoComplete="new-password"
                value={values.next}
                onChange={(event) => set("next", event.target.value)}
              />
              <span className="nx-settings-strength" data-level={strength} aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </>
          )}
        </Field>

        <Field label={formLabels.passwordConfirm} error={errors.confirm}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              type={inputType}
              autoComplete="new-password"
              value={values.confirm}
              onChange={(event) => set("confirm", event.target.value)}
            />
          )}
        </Field>

        <button
          type="button"
          className="nx-settings-link"
          aria-pressed={shown}
          onClick={() => setShown((current) => !current)}
        >
          {shown ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
          {shown ? t("hidePasswords") : t("showPasswords")}
        </button>
        {/* Enter in any field submits. */}
        <button type="submit" hidden />
      </form>
    </Panel>
  );
}

/** Deleting the account: what it means first, then a typed confirmation. */
export function DeleteAccountPanel() {
  const t = useTranslations("next.settings.account");
  const settingsLabels = useDashboardSettingsLabels();
  const formLabels = useDashboardSettingsFormLabels();
  const queryClient = useQueryClient();
  const remove = useDeleteAccount();

  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const confirmed = typed.trim().toLowerCase() === "delete";

  function close() {
    setOpen(false);
    setTyped("");
    setError(null);
  }

  async function confirm() {
    if (!confirmed || remove.isPending) return;
    setError(null);
    try {
      await remove.mutateAsync();
      void performClientSignOut({ callbackUrl: "/", queryClient });
    } catch (err) {
      setError(messageOf(err, settingsLabels.genericError));
    }
  }

  return (
    <Panel Icon={Trash2} tone="danger" title={settingsLabels.deleteAccount} lead={t("deleteLead")}>
      <ul className="nx-dialog-list nx-settings-consequences">
        <li>{formLabels.deleteBulletSignedOut}</li>
        <li>{formLabels.deleteBulletBookings}</li>
        <li>{formLabels.deleteBulletMessages}</li>
        <li>{formLabels.deleteBulletReviews}</li>
      </ul>
      <p className="nx-muted nx-settings-note">{formLabels.deleteSupportNote}</p>
      <div>
        <Btn variant="danger" onClick={() => setOpen(true)}>
          {settingsLabels.deleteButton}
        </Btn>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : close())}
        title={t("deleteDialogTitle")}
        description={formLabels.deleteDescription}
        size="sm"
        busy={remove.isPending}
        footer={
          <>
            <Btn variant="secondary" disabled={remove.isPending} onClick={close}>
              {t("deleteKeep")}
            </Btn>
            <Btn
              variant="danger-solid"
              loading={remove.isPending}
              disabled={!confirmed}
              onClick={() => void confirm()}
            >
              {formLabels.deleteSubmit}
            </Btn>
          </>
        }
      >
        {error ? (
          <Callout tone="red" role="alert">
            {error}
          </Callout>
        ) : null}
        <Field label={formLabels.deleteConfirmLabel}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={formLabels.deleteConfirmPlaceholder}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === "Enter") void confirm();
              }}
            />
          )}
        </Field>
      </Dialog>
    </Panel>
  );
}
