"use client";

import { useState } from "react";
import { CreditCard, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DEFAULT_PAYMENT_METHOD_LABELS,
  stripePromise,
  usePaymentMethodWriteGuard,
  type CustomerPaymentMethodActionLabels,
} from "@/components/features/payments/add-payment-method-shared";
import { cardBrandName, cardExpiry } from "@/components/next/lib/card-brand";
import { Btn, Callout, Skeleton } from "@/components/next/ui";
import { AddCardForm } from "@/components/next/ui/add-card";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { Panel, Pill } from "@/components/next/ui/panel";
import {
  useDetachPaymentMethod,
  usePaymentMethods,
  useSetDefaultPaymentMethod,
} from "@/lib/hooks/use-payments";
import { useDashboardSettingsLabels } from "@/lib/i18n/use-dashboard-labels";

/** Saved cards: which one bookings charge, and adding or removing one. */
export function PaymentPanel() {
  const t = useTranslations("next.settings.payment");
  const settingsLabels = useDashboardSettingsLabels();
  const labels: CustomerPaymentMethodActionLabels = {
    ...DEFAULT_PAYMENT_METHOD_LABELS,
    ...settingsLabels.paymentMethods,
  };

  const { data: cards, isLoading, isError, refetch } = usePaymentMethods(true);
  const setDefault = useSetDefaultPaymentMethod();
  const detach = useDetachPaymentMethod();
  const { bookable, guardWrites } = usePaymentMethodWriteGuard();

  const [adding, setAdding] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const busy = setDefault.isPending || detach.isPending;
  const hasDefault = (cards ?? []).some((card) => card.isDefault);
  const removing = (cards ?? []).find((card) => card.id === removeId);

  const nameOf = (card: { brand?: string; last4?: string }) =>
    t("cardName", {
      brand: cardBrandName(card.brand, labels.cardBrandFallback),
      last4: card.last4 ?? "",
    });

  function makeDefault(id: string) {
    setFailed(null);
    setNote(null);
    setPendingId(id);
    setDefault.mutate(id, {
      onSuccess: () => setNote(t("defaultChanged")),
      onError: (err) => {
        if (!guardWrites(err)) setFailed(t("changeFailed"));
      },
      onSettled: () => setPendingId(null),
    });
  }

  function remove(id: string) {
    setFailed(null);
    setNote(null);
    detach.mutate(id, {
      onSuccess: () => setNote(t("removed")),
      onError: (err) => {
        if (!guardWrites(err)) setFailed(t("changeFailed"));
      },
      onSettled: () => setRemoveId(null),
    });
  }

  const status = isLoading || isError
    ? null
    : hasDefault
      ? ({ tone: "green", label: t("ready") } as const)
      : ({ tone: "amber", label: t("missing") } as const);

  return (
    <Panel
      Icon={CreditCard}
      title={settingsLabels.paymentTitle}
      lead={hasDefault ? t("savedHint") : settingsLabels.paymentDescription}
      status={status}
      footer={
        adding || !stripePromise ? undefined : (
          <>
            <span className="nx-panel-foot-note" data-tone="good" role="status">
              {note}
            </span>
            <div className="nx-panel-foot-actions">
              <Btn
                variant={cards && cards.length > 0 ? "secondary" : "primary"}
                onClick={() => {
                  setNote(null);
                  setFailed(null);
                  setAdding(true);
                }}
              >
                <Plus size={18} aria-hidden />
                {t("add")}
              </Btn>
            </div>
          </>
        )
      }
    >
      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />

      {!stripePromise ? <Callout tone="amber">{labels.stripeNotConfigured}</Callout> : null}

      {failed ? (
        <Callout tone="red" role="alert">
          {failed}
        </Callout>
      ) : null}

      {isLoading ? (
        <div role="status" aria-label={t("loading")}>
          <Skeleton height={68} style={{ borderRadius: 16 }} />
        </div>
      ) : isError ? (
        <Callout
          tone="red"
          role="alert"
          action={
            <Btn size="sm" variant="secondary" onClick={() => void refetch()}>
              {t("retry")}
            </Btn>
          }
        >
          {t("loadError")}
        </Callout>
      ) : cards && cards.length > 0 ? (
        <ul className="nx-cards">
          {cards.map((card) => {
            const name = nameOf(card);
            const expiry = cardExpiry(card.expMonth, card.expYear);
            return (
              <li key={card.id} className="nx-card-row" data-default={card.isDefault}>
                <span className="nx-card-row-icon" aria-hidden>
                  <CreditCard size={20} />
                </span>
                <span className="nx-card-row-name">
                  {name}
                  {expiry ? <small>{t("expires", { date: expiry })}</small> : null}
                </span>
                <span className="nx-card-row-actions">
                  {card.isDefault ? (
                    <Pill tone="green">{t("default")}</Pill>
                  ) : (
                    <Btn
                      size="sm"
                      variant="secondary"
                      aria-label={t("makeDefaultAria", { card: name })}
                      loading={pendingId === card.id}
                      disabled={busy}
                      onClick={() => makeDefault(card.id)}
                    >
                      {t("makeDefault")}
                    </Btn>
                  )}
                  <button
                    type="button"
                    className="nx-icon-btn"
                    aria-label={t("removeAria", { card: name })}
                    disabled={busy}
                    onClick={() => setRemoveId(card.id)}
                  >
                    <Trash2 size={18} aria-hidden />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : adding ? null : (
        <p className="nx-muted nx-settings-note">{t("empty")}</p>
      )}

      {adding ? (
        <div className="nx-card-add">
          <h4 className="nx-panel-sub">{t("addTitle")}</h4>
          <AddCardForm
            labels={labels}
            onCancel={() => setAdding(false)}
            onSaved={() => {
              setAdding(false);
              setNote(t("added"));
              void refetch();
            }}
          />
        </div>
      ) : null}

      <ConfirmDialog
        open={removing !== undefined}
        onOpenChange={(open) => {
          if (!open) setRemoveId(null);
        }}
        title={t("removeTitle")}
        description={
          removing
            ? removing.isDefault
              ? t("removeBodyDefault", { card: nameOf(removing) })
              : t("removeBody", { card: nameOf(removing) })
            : ""
        }
        confirmLabel={t("removeConfirm")}
        cancelLabel={t("removeKeep")}
        variant="danger"
        pending={detach.isPending}
        onConfirm={() => {
          if (removing) remove(removing.id);
        }}
      />
    </Panel>
  );
}
