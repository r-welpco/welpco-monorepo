"use client";

import { DEFAULT_PAYMENT_METHOD_LABELS } from "@/components/features/payments/add-payment-method-shared";
import { AddressDialog } from "@/components/next/screens/booking-new/address-dialog";
import { AddCardDialog } from "@/components/next/ui/add-card";
import {
  useBookingReadinessGate,
  type BookingReadinessGateOptions,
} from "@/lib/hooks/use-booking-readiness-gate";
import { useDashboardSettingsLabels } from "@/lib/i18n/use-dashboard-labels";

/**
 * The booking readiness gate (home address, then a saved card) with the v2
 * dialogs. Same flow and return value as the shared hook.
 */
export function useBookingGate(options: Pick<BookingReadinessGateOptions, "enabled"> = {}) {
  const settingsLabels = useDashboardSettingsLabels();
  const gate = useBookingReadinessGate({ ...options, customDialogs: true });
  const { address, payment } = gate.dialogProps;
  const dialogs = (
    <>
      <AddressDialog
        open={address.open}
        onOpenChange={address.onOpenChange}
        onSaved={address.onSuccess}
        title={address.title}
        description={address.description}
      />
      <AddCardDialog
        open={payment.open}
        onOpenChange={payment.onOpenChange}
        onSaved={payment.onSuccess}
        closeOnSaved={false}
        title={payment.title}
        description={payment.description}
        labels={{
          ...DEFAULT_PAYMENT_METHOD_LABELS,
          ...settingsLabels.paymentMethods,
          ...payment.labels,
        }}
      />
    </>
  );
  return { ...gate, dialogs };
}
