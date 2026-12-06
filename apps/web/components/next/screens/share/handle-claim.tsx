"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import { Btn } from "@/components/next/ui";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { useAppOrigin } from "@/lib/hooks/use-app-origin";
import { useClaimHandle } from "@/lib/hooks/use-share-hub";
import { ClaimHandleError } from "@/lib/services/share-service";

// Same rule the server enforces.
const HANDLE_PATTERN = /^[a-z0-9][a-z0-9-]{2,29}$/;

/**
 * Claim the short link. A handle is set once and can't be renamed, so the
 * warning sits under the field and a confirmation repeats the exact handle.
 */
export function HandleClaim() {
  const t = useTranslations("dashboard.share.handle");
  const { host } = useAppOrigin();
  const inputId = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const claim = useClaimHandle();
  const pending = claim.isPending;
  const handle = value.trim().toLowerCase();

  function validate(): string | null {
    if (!handle) return t("errors.required");
    if (handle.length < 3 || handle.length > 30) return t("errors.length");
    if (!HANDLE_PATTERN.test(handle)) return t("errors.format");
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setError(found);
    if (!found) setConfirmOpen(true);
  }

  function confirm() {
    setConfirmOpen(false);
    claim.mutate(handle, {
      onError: (err) => {
        const code = err instanceof ClaimHandleError ? err.claimCode : null;
        setError(
          code === "HANDLE_TAKEN"
            ? t("errors.taken", { handle })
            : code === "HANDLE_RESERVED"
              ? t("errors.reserved", { handle })
              : code === "HANDLE_ALREADY_SET"
                ? t("errors.alreadySet")
                : code === "INVALID_HANDLE"
                  ? t("errors.format")
                  : t("errors.generic"),
        );
      },
    });
  }

  return (
    <form className="nx-field" onSubmit={submit} noValidate>
      <label htmlFor={inputId} className="nx-label">
        {t("label")}
      </label>
      <div className="nx-share-handle-row">
        <span className="nx-share-handle" data-invalid={error ? true : undefined}>
          <span className="nx-share-handle-prefix" aria-hidden>{`${host}/w/`}</span>
          <input
            id={inputId}
            value={value}
            placeholder={t("placeholder")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
            disabled={pending}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${inputId}-note`}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
            onBlur={() => setError(value.trim() ? validate() : null)}
          />
        </span>
        <Btn type="submit" loading={pending}>
          {t("submit")}
        </Btn>
      </div>
      {error ? (
        <span id={`${inputId}-note`} className="nx-error" role="alert">
          {error}
        </span>
      ) : (
        <span id={`${inputId}-note`} className="nx-hint">
          {t("helper")}
        </span>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("confirm.title", { handle })}
        description={t("confirm.description", { handle, host })}
        confirmLabel={t("confirm.claim")}
        cancelLabel={t("confirm.cancel")}
        onConfirm={confirm}
      />
    </form>
  );
}
