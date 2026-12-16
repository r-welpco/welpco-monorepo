"use client";

import { Button, Flex, Text } from "@welpco/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AdminErrorCallout, AdminSuccessCallout } from "@/components/admin-callout";
import { nativeInputProps } from "@/components/native-form-field";
import { changePayoutBatchDate } from "@/lib/services/admin-payouts-service";
import { formatPayoutDate } from "@/lib/payout-dates";

export function PayoutDateSelection({
  payoutDate, upcomingMonday, recentMonday,
}: { payoutDate: string; upcomingMonday: string; recentMonday: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function select(date: string) {
    startTransition(() => router.push(`/payouts?payoutDate=${encodeURIComponent(date)}`));
  }

  return (
    <Flex direction="column" gap="2">
      <form onSubmit={(event) => {
        event.preventDefault();
        select(String(new FormData(event.currentTarget).get("payoutDate")));
      }}>
        <Flex gap="2" align="end" wrap="wrap">
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor="payout-preview-date" size="2" weight="medium">Payout Monday (Toronto)</Text>
            <input {...nativeInputProps()} id="payout-preview-date" name="payoutDate" type="date"
              required min="1970-01-05" max={upcomingMonday} step={7}
              defaultValue={payoutDate} disabled={pending} />
          </Flex>
          <Button type="submit" variant="soft" disabled={pending}>View payout date</Button>
          {recentMonday !== payoutDate ? (
            <Button type="button" variant="soft" disabled={pending} onClick={() => select(recentMonday)}>
              Missed Monday? View {formatPayoutDate(recentMonday)}
            </Button>
          ) : null}
        </Flex>
      </form>
      <Text size="2" color="gray">
        Select a past Monday to catch up after a holiday or delay. Transfers can run on that date or later.
        If bookings are already in another review batch, open that batch below and change its payout date.
      </Text>
    </Flex>
  );
}

export function PayoutChangeDateAction({
  batchId, payoutDate, upcomingMonday,
}: { batchId: string; payoutDate: string; upcomingMonday: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState(payoutDate);
  const [unknown, setUnknown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const busy = saving || refreshing;

  async function save() {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const batch = await changePayoutBatchDate(batchId, selected);
      setSuccess(`Payout date changed to ${formatPayoutDate(batch.payoutDate)}. Review the batch, then approve the transfer.`);
      startTransition(() => router.refresh());
    } catch (err) {
      setUnknown(true);
      setError((err instanceof Error ? err.message : "Payout date unavailable.") + " Reload the recorded date before trying again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Flex direction="column" gap="2">
      {error ? <AdminErrorCallout message={error} /> : null}
      {success ? <AdminSuccessCallout message={success} /> : null}
      {unknown ? <a href={`/payouts/${batchId}`}>Reload recorded date</a> :
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <Flex gap="2" align="end" wrap="wrap">
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor="payout-change-date" size="2" weight="medium">Payout Monday (Toronto)</Text>
            <input {...nativeInputProps()} id="payout-change-date" type="date" required
              min="1970-01-05" max={upcomingMonday} step={7} value={selected}
              disabled={busy} onChange={(event) => setSelected(event.target.value)} />
          </Flex>
          <Button type="submit" variant="soft" disabled={busy || !selected || selected === payoutDate}>
            {busy ? "Saving…" : "Change payout date"}
          </Button>
        </Flex>
      </form>}
      <Text size="2" color="gray">
        Choose a missed Monday to process this batch now. All bookings must qualify for that date and have completed the 24-hour hold.
        Changing the date keeps the bookings and amounts in this batch. It sends no money.
      </Text>
    </Flex>
  );
}
