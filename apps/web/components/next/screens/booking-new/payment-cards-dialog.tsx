"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@welpco/ui/button";
import { Callout } from "@welpco/ui/callout";
import { Dialog, DialogContent } from "@welpco/ui/dialog";
import { Flex } from "@welpco/ui/flex";
import { Text } from "@welpco/ui/text";
import {
  PaymentMethodEmailVerificationDialog,
  usePaymentMethodWriteGuard,
} from "@/components/features/payments/add-payment-method-shared";
import { useSetDefaultPaymentMethod } from "@/lib/hooks/use-payments";

const BRAND_NAMES: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  american_express: "American Express",
  discover: "Discover",
  diners: "Diners Club",
  diners_club: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
  interac: "Interac",
  cartes_bancaires: "Cartes Bancaires",
};

/** Stripe brand id ("visa", "amex") → display name; `fallback` when unknown or missing. */
export function cardBrandName(brand: string | null | undefined, fallback: string): string {
  const key = brand?.trim().toLowerCase();
  if (!key || key === "unknown") return fallback;
  return BRAND_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

export interface PaymentCardsDialogCard {
  id: string;
  brand?: string;
  last4?: string;
  isDefault: boolean;
}

/**
 * Pick which saved card a booking uses. Bookings always use the account's
 * default card, so choosing one here sets it as the default (same mutation as
 * Settings → Payment). Adding a card is handed to the shared add-card dialog.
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
      <PaymentMethodEmailVerificationDialog bookable={bookable} />
      <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
        <DialogContent
          size="3"
          style={{ maxWidth: "min(480px, calc(100vw - 24px))" }}
          title={t("cardsTitle")}
          description={t("cardsDescription")}
          closeButtonLabel={tCommon("close")}
        >
          <Flex direction="column" gap="3">
            <Flex direction="column" gap="2" asChild>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {cards.map((card) => {
                  const name = t("cardValue", {
                    brand: cardBrandName(card.brand, brandFallback),
                    last4: card.last4 ?? "",
                  });
                  return (
                    <li key={card.id}>
                      <Flex
                        align="center"
                        justify="between"
                        gap="3"
                        wrap="wrap"
                        p="3"
                        style={{
                          border: "1px solid var(--gray-6)",
                          borderRadius: "var(--radius-3)",
                          minHeight: 56,
                        }}
                      >
                        <Text size="2" weight="medium">
                          {name}
                        </Text>
                        {card.isDefault ? (
                          <Text size="2" color="gray">
                            {t("cardInUse")}
                          </Text>
                        ) : (
                          <Button
                            size="2"
                            variant="soft"
                            aria-label={t("useCardAria", { card: name })}
                            loading={pendingId === card.id}
                            disabled={setDefault.isPending}
                            onClick={() => choose(card.id)}
                          >
                            {t("useCard")}
                          </Button>
                        )}
                      </Flex>
                    </li>
                  );
                })}
              </ul>
            </Flex>
            {failed ? (
              <Callout.Root color="red" variant="surface" role="alert">
                <Callout.Text>{t("cardChangeError")}</Callout.Text>
              </Callout.Root>
            ) : null}
            <Flex gap="2" wrap="wrap">
              <Button size="2" variant="outline" disabled={setDefault.isPending}
                onClick={() => {
                  setFailed(false);
                  onAddNew();
                }}
              >
                {t("addNewCard")}
              </Button>
              <Button
                size="2"
                variant="soft"
                color="gray"
                disabled={setDefault.isPending}
                onClick={close}
              >
                {tCommon("close")}
              </Button>
            </Flex>
          </Flex>
        </DialogContent>
      </Dialog>
    </>
  );
}
