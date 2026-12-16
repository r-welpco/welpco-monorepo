"use client";

import {
  Button,
  Dialog,
  DialogContent,
  Flex,
  Text,
} from "@welpco/ui";
import styles from "./payouts.module.css";
import Link from "next/link";
import { useState } from "react";
import { AdminDateTime } from "@/components/admin-date-time";
import {
  formatAdminMoneyCents,
  formatAdminStatusLabel,
  shortId,
} from "@/lib/admin-format";
import type { PayoutBatchLine, PayoutWelperRollup } from "@/lib/services/admin-payouts-service";

function SummaryRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Flex justify="between" align="start" gap="3" style={{ padding: "0.35rem 0" }}>
      <div>
        <Text size="2">{label}</Text>
        {hint ? (
          <Text size="1" color="gray" style={{ display: "block" }}>
            {hint}
          </Text>
        ) : null}
      </div>
      <Text size="2" weight="medium">
        {value}
      </Text>
    </Flex>
  );
}

export function PayoutComputationDetailsModal({
  welper,
  open,
  onOpenChange,
}: {
  welper: PayoutWelperRollup;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const customerSubtotalCents = welper.lines.reduce((s, l) => s + l.customerSubtotalCents, 0);
  const customerTaxCents = welper.lines.reduce((s, l) => s + l.customerTaxCents, 0);
  const welperGrossCents = welper.lines.reduce((s, l) => s + l.welperGrossCents, 0);
  const welperRefundCents = welper.lines.reduce((s, l) => s + l.welperRefundCents, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Payout computation"
        description={welper.welperEmail ?? welper.welperId}
        className={styles.computation} style={{ maxWidth: 720 }}
      >
        <Text size="2" color="gray">
          Welper earnings use the original service subtotal before promo discounts. Welpco funds discounts. Platform gross is the discounted subtotal minus welper earnings and may be negative. Tax is
          collected from the customer and is not part of the welper transfer. Stripe fees reduce
          platform net only.
        </Text>

        <Flex direction="column" gap="1" className="admin-card" style={{ padding: "1rem" }}>
          <Text size="2" weight="medium" style={{ marginBottom: "0.25rem" }}>
            Welper transfer (Stripe)
          </Text>
          <SummaryRow
            label="Welper net (sum of lines)"
            value={formatAdminMoneyCents(welper.welperNetCents, "CAD")}
            hint="= welper gross − refunds, per booking"
          />
          <SummaryRow
            label="Welper gross (80% of original subtotal)"
            value={formatAdminMoneyCents(welperGrossCents, "CAD")}
          />
          {welperRefundCents > 0 ? (
            <SummaryRow
              label="Welper refunds"
              value={`−${formatAdminMoneyCents(welperRefundCents, "CAD")}`}
            />
          ) : null}
        </Flex>

        <Flex direction="column" gap="1" className="admin-card" style={{ padding: "1rem" }}>
          <Text size="2" weight="medium" style={{ marginBottom: "0.25rem" }}>
            Customer &amp; platform (reference)
          </Text>
          <SummaryRow
            label="Customer subtotal (pre-tax service)"
            value={formatAdminMoneyCents(customerSubtotalCents, "CAD")}
          />
          <SummaryRow
            label="Customer tax"
            value={formatAdminMoneyCents(customerTaxCents, "CAD")}
            hint="Not included in welper transfer"
          />
          <SummaryRow
            label="Customer total captured"
            value={formatAdminMoneyCents(welper.customerCapturedCents, "CAD")}
          />
          <SummaryRow
            label="Platform gross after promotions"
            value={formatAdminMoneyCents(welper.platformGrossCents, "CAD")}
          />
          <SummaryRow
            label="Stripe processing fees"
            value={`−${formatAdminMoneyCents(welper.stripeFeeCents, "CAD")}`}
          />
          <SummaryRow
            label="Platform net"
            value={formatAdminMoneyCents(welper.platformNetCents, "CAD")}
            hint="Platform gross − Stripe fees"
          />
        </Flex>

        <Flex direction="column" gap="2">
          <Text size="2" weight="medium">
            By booking ({welper.bookingCount})
          </Text>
          {welper.lines.map(line => (
            <details key={line.ledgerId} className={styles.details}>
              <summary>Booking {shortId(line.bookingId)} · {formatAdminMoneyCents(line.welperNetCents, "CAD")}</summary>
              <Text size="2">{formatAdminStatusLabel(line.status)} · <AdminDateTime value={line.paymentReleasedAt} /></Text>
              {line.exclusionReason && <p>{formatAdminStatusLabel(line.exclusionReason)}</p>}
              <SummaryRow label="Subtotal" value={formatAdminMoneyCents(line.customerSubtotalCents, "CAD")} />
              <SummaryRow label="Tax" value={formatAdminMoneyCents(line.customerTaxCents, "CAD")} />
              <SummaryRow label="Captured" value={formatAdminMoneyCents(line.customerTotalCents, "CAD")} />
              <SummaryRow label="Welper gross" value={formatAdminMoneyCents(line.welperGrossCents, "CAD")} />
              <SummaryRow label="Refunds" value={formatAdminMoneyCents(line.welperRefundCents, "CAD")} />
              <SummaryRow label="Platform gross" value={formatAdminMoneyCents(line.platformGrossCents, "CAD")} />
              <SummaryRow label="Stripe fee" value={formatAdminMoneyCents(line.stripeFeeCents, "CAD")} />
              <SummaryRow label="Platform net" value={formatAdminMoneyCents(line.platformNetCents, "CAD")} />
              <Link href={`/bookings/${line.bookingId}`}>Open booking</Link>
            </details>
          ))}
        </Flex>

        <Flex justify="end">
          <Button type="button" variant="soft" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </Flex>
      </DialogContent>
    </Dialog>
  );
}

export function PayoutLineDetailsButton({
  line,
  welperLabel,
}: {
  line: PayoutBatchLine;
  welperLabel?: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="soft" size="1" aria-label={`Details for booking ${shortId(line.bookingId)}`} onClick={() => setOpen(true)}>
        Details
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Booking payout computation"
          description={welperLabel ?? undefined}
          className={styles.computation} style={{ maxWidth: 520 }}
        >
          <Text size="2" color="gray">
            Welper transfer uses 80% of the original service subtotal, minus refunds. Promo discounts reduce platform earnings. Stripe fees also reduce platform earnings.
          </Text>

          <Flex direction="column" gap="1" className="admin-card" style={{ padding: "1rem" }}>
            <SummaryRow
              label="Original subtotal (before promo)"
              value={formatAdminMoneyCents(line.originalSubtotalCents ?? line.customerSubtotalCents, "CAD")}
            />
            <SummaryRow
              label="Promo discount funded by Welpco"
              value={`−${formatAdminMoneyCents(line.discountCents ?? 0, "CAD")}`}
            />
            <SummaryRow
              label="Customer subtotal (pre-tax service)"
              value={formatAdminMoneyCents(line.customerSubtotalCents, "CAD")}
            />
            <SummaryRow
              label="Customer tax"
              value={formatAdminMoneyCents(line.customerTaxCents, "CAD")}
              hint="Not part of welper transfer"
            />
            <SummaryRow
              label="Customer total captured"
              value={formatAdminMoneyCents(line.customerTotalCents, "CAD")}
            />
            <SummaryRow
              label="Welper gross (80% of original subtotal)"
              value={formatAdminMoneyCents(line.welperGrossCents, "CAD")}
            />
            {line.welperRefundCents > 0 ? (
              <SummaryRow
                label="Welper refunds"
                value={`−${formatAdminMoneyCents(line.welperRefundCents, "CAD")}`}
              />
            ) : null}
            <SummaryRow
              label="Welper net (transfer share)"
              value={formatAdminMoneyCents(line.welperNetCents, "CAD")}
            />
            <SummaryRow
              label="Platform gross after promotions"
              value={formatAdminMoneyCents(line.platformGrossCents, "CAD")}
            />
            <SummaryRow
              label="Stripe fee"
              value={`−${formatAdminMoneyCents(line.stripeFeeCents, "CAD")}`}
            />
            <SummaryRow
              label="Platform net"
              value={formatAdminMoneyCents(line.platformNetCents, "CAD")}
            />
          </Flex>

          <Text size="2" color="gray">
            Released <AdminDateTime value={line.paymentReleasedAt} /> ·{" "}
            <Link href={`/bookings/${line.bookingId}`}>Booking {shortId(line.bookingId)}</Link>
          </Text>

          <Flex justify="end">
            <Button type="button" variant="soft" onClick={() => setOpen(false)}>
              Close
            </Button>
          </Flex>
        </DialogContent>
      </Dialog>
    </>
  );
}
export function PayoutWelperDetailsButton({ welper }: { welper: PayoutWelperRollup }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="soft" size="1" aria-label={`Details for ${welper.welperEmail ?? welper.welperId}`} onClick={() => setOpen(true)}>
        Details
      </Button>
      <PayoutComputationDetailsModal welper={welper} open={open} onOpenChange={setOpen} />
    </>
  );
}
