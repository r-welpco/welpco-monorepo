"use client";

import { useCallback, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CreditCard, Home } from "lucide-react";
import { Skeleton } from "@/components/next/ui";
import { DEFAULT_PAYMENT_METHOD_LABELS } from "@/components/features/payments/add-payment-method-shared";
import { AddCardDialog } from "@/components/next/ui/add-card";
import { usePaymentMethods } from "@/lib/hooks/use-payments";
import { useCustomerProfile } from "@/lib/hooks/use-profile";
import {
  useAddPaymentMethodDialogLabels,
  useBookingReadinessLabels,
  useDashboardSettingsLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useAuthStore } from "@/stores/authStore";
import { AddressDialog } from "./address-dialog";
import { PaymentCardsDialog, cardBrandName } from "./payment-cards-dialog";

type AddressParts = {
  streetAddress?: string | null;
  city?: string | null;
  stateProvince?: string | null;
  zipPostalCode?: string | null;
};

/**
 * The address a new booking is created with: the API copies the customer's
 * profile address onto the booking and refuses the request unless street,
 * city, province and postal code are all filled in. Returns null otherwise.
 */
function serviceAddressLine(address: AddressParts | null | undefined): string | null {
  const street = address?.streetAddress?.trim();
  const city = address?.city?.trim();
  const province = address?.stateProvince?.trim();
  const postalCode = address?.zipPostalCode?.trim();
  if (!street || !city || !province || !postalCode) return null;
  return `${street}, ${city} ${province} ${postalCode.toUpperCase()}`;
}

function Row({
  icon,
  label,
  value,
  ready,
  action,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  ready: boolean;
  action: ReactNode;
}) {
  return (
    <li className="nx-bn-ready-row">
      <span className="nx-bn-ready-icon" data-ready={ready ? "true" : "false"} aria-hidden="true">
        {icon}
      </span>
      <span className="nx-bn-ready-text">
        <span className="nx-bn-ready-label">{label}</span>
        <span className="nx-bn-ready-value" data-ready={ready ? "true" : "false"}>
          {value}
        </span>
      </span>
      {action}
    </li>
  );
}

function RowAction({
  label,
  ariaLabel,
  disabled,
  onClick,
}: {
  label: string;
  ariaLabel: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="nx-link nx-bn-ready-action"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/**
 * "Ready to book": the address and card a booking request will use, with
 * in-place dialogs to add or change them so nothing typed in the form is lost.
 *
 * The rule mirrors what `POST /api/bookings` enforces (and the mobile app's
 * review step): a complete home address and a default card. Keep
 * the request disabled until customers can verify both values.
 */
export function useBookingReadiness({
  enabled,
  disabled = false,
}: {
  /** Only customers have an address and cards to check. */
  enabled: boolean;
  /** Freeze the row actions, e.g. while the request is being sent. */
  disabled?: boolean;
}) {
  const t = useTranslations("next.bookingNew.ready");
  const tCommon = useTranslations("next.shell.common");
  const addressLabels = useBookingReadinessLabels();
  const paymentDialogLabels = useAddPaymentMethodDialogLabels();
  const settingsLabels = useDashboardSettingsLabels();
  const userId = useAuthStore((s) => s.user?.id) ?? "";

  const profileQuery = useCustomerProfile(userId, enabled);
  const cardsQuery = usePaymentMethods(enabled);

  const [addressOpen, setAddressOpen] = useState(false);
  const [addCardOpen, setAddCardOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);

  const addressKnown = enabled && profileQuery.data !== undefined;
  const addressLine = serviceAddressLine(profileQuery.data?.address);
  const hasAnyAddress = !!profileQuery.data?.address?.streetAddress?.trim();

  const cards = cardsQuery.data;
  const cardsKnown = enabled && cards !== undefined;
  const defaultCard = cards?.find((card) => card.isDefault) ?? null;
  const needsDefaultCard = cardsKnown && !defaultCard && (cards?.length ?? 0) > 0;

  const missingAddress = addressKnown && !addressLine;
  const missingCard = cardsKnown && !defaultCard;

  const checkFailed = (!addressKnown && profileQuery.isError) || (!cardsKnown && cardsQuery.isError);
  function requestBlockReason() {
    if (!enabled) return null;
    if (checkFailed) return t("checkFailed");
    if (!addressKnown || !cardsKnown) return t("loading");
    if (missingAddress && missingCard) return t("reasonBoth");
    if (missingAddress) return t("reasonAddress");
    if (needsDefaultCard) return t("reasonDefault");
    return missingCard ? t("reasonCard") : null;
  }

  const openCard = useCallback(() => {
    if ((cardsQuery.data?.length ?? 0) > 0) {
      setCardsOpen(true);
    } else {
      setAddCardOpen(true);
    }
  }, [cardsQuery.data]);

  const cardLine = defaultCard
    ? t("cardValue", {
        brand: cardBrandName(defaultCard.brand, settingsLabels.paymentMethods.cardBrandFallback),
        last4: defaultCard.last4 ?? "",
      })
    : null;

  const retry = (onClick: () => void, ariaLabel: string) => (
    <RowAction label={tCommon("retry")} ariaLabel={ariaLabel} onClick={onClick} />
  );

  const section = !enabled ? null : (
    <div className="nx-bn-ready">
      <h3 id="booking-ready-heading" className="nx-bn-ready-title">
        {t("title")}
      </h3>
      <ul className="nx-bn-ready-list" aria-labelledby="booking-ready-heading">
        {profileQuery.isError && !addressKnown ? (
          <Row
            icon={<Home size={18} />}
            label={t("addressLabel")}
            value={t("loadError")}
            ready={false}
            action={retry(() => void profileQuery.refetch(), t("retryAddressAria"))}
          />
        ) : !addressKnown ? (
          <li role="status" aria-label={t("loading")}>
            <Skeleton height={44} />
          </li>
        ) : (
          <Row
            icon={<Home size={18} />}
            label={t("addressLabel")}
            value={addressLine ?? (hasAnyAddress ? t("addressIncomplete") : t("addressMissing"))}
            ready={!!addressLine}
            action={
              <RowAction
                label={addressLine ? t("change") : hasAnyAddress ? t("complete") : t("add")}
                ariaLabel={addressLine ? t("changeAddressAria") : t("addAddressAria")}
                disabled={disabled}
                onClick={() => setAddressOpen(true)}
              />
            }
          />
        )}

        {cardsQuery.isError && !cardsKnown ? (
          <Row
            icon={<CreditCard size={18} />}
            label={t("cardLabel")}
            value={t("loadError")}
            ready={false}
            action={retry(() => void cardsQuery.refetch(), t("retryCardAria"))}
          />
        ) : !cardsKnown ? (
          <li role="status" aria-label={t("loading")}>
            <Skeleton height={44} />
          </li>
        ) : (
          <Row
            icon={<CreditCard size={18} />}
            label={t("cardLabel")}
            value={cardLine ?? (needsDefaultCard ? t("cardNoDefault") : t("cardMissing"))}
            ready={!!cardLine}
            action={
              <RowAction
                label={cardLine ? t("change") : needsDefaultCard ? t("choose") : t("addCard")}
                ariaLabel={
                  cardLine ? t("changeCardAria") : needsDefaultCard ? t("chooseCardAria") : t("addCardAria")
                }
                disabled={disabled}
                onClick={openCard}
              />
            }
          />
        )}
      </ul>
    </div>
  );

  const dialogs = !enabled ? null : (
    <>
      <AddressDialog
        open={addressOpen}
        onOpenChange={setAddressOpen}
        title={hasAnyAddress ? t("addressDialogTitle") : addressLabels.addressTitle}
        description={t("addressDialogDescription")}
      />
      <AddCardDialog
        open={addCardOpen}
        onOpenChange={setAddCardOpen}
        title={paymentDialogLabels.title}
        description={paymentDialogLabels.description}
        labels={{
          ...DEFAULT_PAYMENT_METHOD_LABELS,
          ...settingsLabels.paymentMethods,
          ...paymentDialogLabels.actions,
        }}
      />
      <PaymentCardsDialog
        open={cardsOpen}
        onOpenChange={setCardsOpen}
        cards={cards ?? []}
        brandFallback={settingsLabels.paymentMethods.cardBrandFallback}
        onAddNew={() => {
          setCardsOpen(false);
          setAddCardOpen(true);
        }}
      />
    </>
  );

  return {
    /** The two rows, for the summary card. Null for non-customers. */
    section,
    /** Dialogs; render once anywhere in the screen. */
    dialogs,
    /** Why the request cannot be sent yet, or null when nothing is known to be missing. */
    blockReason: requestBlockReason(),
    /** One-line address the booking will use, or null. */
    addressLine,
    serviceTimeZone: profileQuery.data?.serviceTimeZone,
    postalCode: profileQuery.data?.address?.zipPostalCode,
    openAddress: () => setAddressOpen(true),
    /** Opens the card picker (saved cards) or the add-card dialog (none saved). */
    openCard,
    hasSavedCards: (cards?.length ?? 0) > 0,
  };
}
