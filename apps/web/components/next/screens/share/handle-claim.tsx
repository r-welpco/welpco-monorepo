"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";

import { Btn } from "@/components/next/ui";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { useAppOrigin } from "@/lib/hooks/use-app-origin";
import { useClaimHandle } from "@/lib/hooks/use-share-hub";
import { handleIssue, suggestHandles } from "@welpco/domain";
import { handleClaimIssue } from "@/lib/services/share-service";

/**
 * Claim the short link. A handle is set once and can't be renamed, so the
 * warning sits under the field and a confirmation repeats the exact handle.
 */
export function HandleClaim({ name, service }: { name: string; service?: string }) {
  const suggestions = suggestHandles(name, service);
  const input = useRef<HTMLInputElement>(null);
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
    const issue = handleIssue(handle);
    return issue ? t(`errors.${issue}`) : null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setError(found);
    if (found) input.current?.focus();
    else setConfirmOpen(true);
  }

  function confirm() {
    setConfirmOpen(false);
    claim.mutate(handle, {
      onError: (err) => {
        const issue = handleClaimIssue(err);
        setError(t(`errors.${issue}`, { handle }));
      },
    });
  }

  return (
    <form className="nx-field" onSubmit={submit} noValidate>
      <p className="nx-muted" style={{ margin: 0 }}>{t("privacy")}</p>
      {suggestions.length > 0 && (
        <div className="nx-share-ideas" role="group" aria-label={t("ideas")}>
          {suggestions.map((idea) => (
            <Btn key={idea} type="button" size="sm" variant={idea === handle ? "tint" : "secondary"}
              disabled={pending} onClick={() => {
                setValue(idea);
                setError(null);
                input.current?.focus();
              }}>
              {idea}
            </Btn>
          ))}
        </div>
      )}
      <label htmlFor={inputId} className="nx-label">
        {t("label")}
      </label>
      <div className="nx-share-handle-row">
        <span className="nx-share-handle" data-invalid={error ? true : undefined}>
          <span className="nx-share-handle-prefix" aria-hidden>/w/</span>
          <input
            ref={input}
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
          {t("review")}
        </Btn>
      </div>
      {handle && !validate() && <strong className="nx-share-address">{host}/w/{handle}</strong>}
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
