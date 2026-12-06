"use client";

import { useState } from "react";
import { CreditCard, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { usePaymentMethodWriteGuard } from "@/components/features/payments/add-payment-method-shared";
import { cardBrandName } from "@/components/next/lib/card-brand";
import { Btn, Callout } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";
import { EmailVerificationDialog } from "@/components/next/ui/email-verification-dialog";
import { Pill } from "@/components/next/ui/panel";
import { useSetDefaultPaymentMethod } from "@/lib/hooks/use-payments";

export { cardBrandName };

export interface PaymentCardsDialogCard {
  id: string;
  brand?: string;
  last4?: string;
  isDefault: boolean;
}

/**
 * Pick which saved card a booking uses. Bookings always use the account's
 * default card, so choosing one here sets it as the default (same mutation as
 * Settings → Payment). Adding a card is handed to the add-card dialog.
 */
export function PaymentCardsDialog({
  open,
  onOpenChange,
  cards,
  brandFallback,
  onAddNew,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cards: readonly PaymentCardsDialogCard[];
  brandFallback: string;
  onAddNew: () => void;
}) {
  const t = useTranslations("next.bookingNew.ready");
  const tCommon = useTranslations("next.shell.common");
  const setDefault = useSetDefaultPaymentMethod();
  const { bookable, guardWrites } = usePaymentMethodWriteGuard();
  const [failed, setFailed] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const close = () => {
    setFailed(false);
    onOpenChange(false);
  };

  const choose = (id: string) => {
    setFailed(false);
    setPendingId(id);
    setDefault.mutate(id, {
      onSuccess: close,
      onError: (err) => {
        if (!guardWrites(err)) setFailed(true);
      },
      onSettled: () => setPendingId(null),
    });
  };

  return (
    <>
      <EmailVerificationDialog
        open={bookable.dialogOpen}
        onOpenChange={bookable.setDialogOpen}
        email={bookable.email}
        pending={bookable.resendPending}
        onResend={bookable.resend}
      />
      <Dialog
        open={open}
        onOpenChange={(next) => (next ? onOpenChange(true) : close())}
        title={t("cardsTitle")}
        description={t("cardsDescription")}
        busy={setDefault.isPending}
        footer={
          <>
            <Btn variant="secondary" disabled={setDefault.isPending} onClick={close}>
              {tCommon("close")}
            </Btn>
            <Btn
              variant="tint"
              disabled={setDefault.isPending}
              onClick={() => {
                setFailed(false);
                onAddNew();
              }}
            >
              <Plus size={18} aria-hidden />
              {t("addNewCard")}
            </Btn>
          </>
        }
      >
        <ul className="nx-cards">
          {cards.map((card) => {
            const name = t("cardValue", {
              brand: cardBrandName(card.brand, brandFallback),
              last4: card.last4 ?? "",
            });
            return (
              <li key={card.id} className="nx-card-row" data-default={card.isDefault}>
                <span className="nx-card-row-icon" aria-hidden>
                  <CreditCard size={20} />
                </span>
                <span className="nx-card-row-name">{name}</span>
                {card.isDefault ? (
                  <Pill tone="green">{t("cardInUse")}</Pill>
                ) : (
                  <Btn
                    size="sm"
                    variant="secondary"
                    aria-label={t("useCardAria", { card: name })}
                    loading={pendingId === card.id}
                    disabled={setDefault.isPending}
                    onClick={() => choose(card.id)}
                  >
                    {t("useCard")}
                  </Btn>
                )}
              </li>
            );
          })}
        </ul>
        {failed ? (
          <Callout tone="red" role="alert">
            {t("cardChangeError")}
          </Callout>
        ) : null}
      </Dialog>
    </>
  );
}
