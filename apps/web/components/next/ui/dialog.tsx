"use client";

import { Children, useId, useState, type KeyboardEventHandler, type ReactNode } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import { getPortalRoot } from "@/components/next/lib/portal-root";
import { Btn, cx } from "@/components/next/ui";

import "./dialog.css";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Action row, pinned under the scrolling body. */
  footer?: ReactNode;
  /** sm: a question. md: a short form. lg: reading or a long form. */
  size?: "sm" | "md" | "lg";
  /** While true the dialog can't be dismissed (a request is in flight). */
  busy?: boolean;
  /** A decision the visitor has to make: no close icon, no click-away. */
  alert?: boolean;
  /** Remove the body padding (maps, images, full-bleed lists). */
  flush?: boolean;
  /** Keys pressed anywhere in the dialog (photo viewer arrows). */
  onKeyDown?: KeyboardEventHandler;
  /** Restore focus for dialogs opened by controls outside Dialog.Root. */
  onCloseAutoFocus?: (event: Event) => void;
  className?: string;
}

/**
 * The v2 dialog: a centred card on wide screens, a sheet rising from the
 * bottom edge on phones. Focus is trapped and returned by Radix.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
  busy = false,
  alert = false,
  flush = false,
  onKeyDown,
  onCloseAutoFocus,
  className,
}: DialogProps) {
  const t = useTranslations("next.shell.common");
  const hasBody = Children.toArray(children).length > 0;
  const blockDismiss = (event: Event) => {
    if (busy || alert) event.preventDefault();
  };
  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (busy && !next) return;
        onOpenChange(next);
      }}
    >
      <RadixDialog.Portal container={getPortalRoot()}>
        <RadixDialog.Overlay className="nx-dialog-overlay" />
        <RadixDialog.Content
          className={cx("nx-dialog", className)}
          data-size={size}
          role={alert ? "alertdialog" : "dialog"}
          onCloseAutoFocus={onCloseAutoFocus}
          {...(!description && { "aria-describedby": undefined })}
          onKeyDown={onKeyDown}
          onPointerDownOutside={blockDismiss}
          onInteractOutside={blockDismiss}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
        >
          <header className="nx-dialog-head">
            <div className="nx-dialog-head-text">
              <RadixDialog.Title className="nx-dialog-title">{title}</RadixDialog.Title>
              {description ? (
                <RadixDialog.Description asChild>
                  <div className="nx-dialog-desc">{description}</div>
                </RadixDialog.Description>
              ) : null}
            </div>
            {alert ? null : (
              <RadixDialog.Close asChild>
                <button
                  type="button"
                  className="nx-icon-btn nx-dialog-close"
                  aria-label={t("close")}
                  disabled={busy}
                >
                  <X size={20} aria-hidden />
                </button>
              </RadixDialog.Close>
            )}
          </header>
          {hasBody ? (
            <div className="nx-dialog-body" data-flush={flush || undefined}>
              {children}
            </div>
          ) : null}
          {footer ? <footer className="nx-dialog-foot">{footer}</footer> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A clear yes/no question: "Cancel booking?" */
  title: string;
  /** What happens, and what it costs. */
  description: ReactNode;
  /** Verb-labelled: "Cancel booking", "Delete". */
  confirmLabel: string;
  /** Defaults to "Cancel"; prefer a verb ("Keep booking"). */
  cancelLabel?: string;
  variant?: "primary" | "danger";
  pending?: boolean;
  /** Optional reason box; its trimmed text is handed to onConfirm. */
  reasonField?: { label: string; placeholder?: string; required?: boolean };
  /** The caller closes the dialog (flips `open`) once its work is done. */
  onConfirm: (reason?: string) => void | Promise<void>;
}

/** Confirmation before a destructive or committing action. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = "primary",
  pending = false,
  reasonField,
  onConfirm,
}: ConfirmDialogProps) {
  const t = useTranslations("next.shell.common");
  const reasonId = useId();
  const [reason, setReason] = useState("");
  // Each opening starts with an empty reason.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setReason("");
  }
  const requiredEmpty = Boolean(reasonField?.required && reason.trim().length === 0);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size="sm"
      alert
      busy={pending}
      footer={
        <>
          <Btn variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
            {cancelLabel ?? t("cancel")}
          </Btn>
          <Btn
            variant={variant === "danger" ? "danger-solid" : "primary"}
            loading={pending}
            disabled={pending || requiredEmpty}
            onClick={() => {
              if (pending || requiredEmpty) return;
              const trimmed = reasonField ? reason.trim() : undefined;
              void onConfirm(trimmed || undefined);
            }}
          >
            {confirmLabel}
          </Btn>
        </>
      }
    >
      {reasonField ? (
        <div className="nx-field">
          <label htmlFor={reasonId} className="nx-label">
            {reasonField.label}
            {reasonField.required ? (
              <span className="nx-dialog-required" aria-hidden>
                {" "}
                *
              </span>
            ) : null}
          </label>
          <textarea
            id={reasonId}
            className="nx-input"
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={reasonField.placeholder}
            disabled={pending}
            aria-required={reasonField.required ? true : undefined}
          />
        </div>
      ) : null}
    </Dialog>
  );
}
