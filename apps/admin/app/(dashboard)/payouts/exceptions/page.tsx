import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, Card, Flex, Text } from "@welpco/ui";
import { AdminDateTime } from "@/components/admin-date-time";
import { LoadFailure } from "@/components/collection";
import { AdminPageHeader } from "@/components/admin-page-header";
import { listPayoutExceptions } from "@/lib/services/admin-payouts-service";
import styles from "../payouts.module.css";

export const metadata = { title: "Payout exceptions" };

export default async function ExceptionsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const requested = Number((await searchParams).page);
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  let list;
  try {
    list = await listPayoutExceptions(page);
  } catch (error) {
    return <Flex direction="column" gap="3">
      <LoadFailure label="payout exceptions" error={error} retry={`/payouts/exceptions?page=${page}`} />
      <Link href="/payouts">View payouts</Link>
    </Flex>;
  }
  if (page > Math.max(1, list.totalPages)) redirect(`/payouts/exceptions?page=${Math.max(1, list.totalPages)}`);
  return (
    <Flex direction="column" gap="3">
      <Link href="/">← Today</Link>
      <AdminPageHeader title="Payout exceptions"
        description="Failed transfers and payouts waiting for Stripe fees or tax. Least recently updated first."
        actions={<Button asChild><Link href="/payouts">View payouts</Link></Button>} />
      <Text size="2">{list.total} {list.total === 1 ? "exception" : "exceptions"} · Page {page} of {list.totalPages}</Text>
      {list.total === 0 && <Text>No payout exceptions.</Text>}
      {list.data.map((item) => (
        <Card key={item.id} size="2">
          <Flex direction="column" gap="2" className={styles.exception}>
            <Text weight="bold">{item.status === "failed" ? "Transfer failed" :
              item.exclusionReason === "stripe_fee_pending" ? "Waiting for Stripe fee" : "Waiting for Stripe tax"}</Text>
            <Text size="2" color="gray">Updated <AdminDateTime value={item.updatedAt} /></Text>
            <Link href={`/bookings/${item.bookingId}`}>Booking {item.bookingId}</Link>
            {item.payoutBatchId && <Link href={`/payouts/${item.payoutBatchId}`}>Open payout batch</Link>}
          </Flex>
        </Card>
      ))}
      <Flex gap="4">
        {page > 1 && <Link href={`/payouts/exceptions?page=${page - 1}`}>Previous</Link>}
        {page < list.totalPages && <Link href={`/payouts/exceptions?page=${page + 1}`}>Next</Link>}
      </Flex>
    </Flex>
  );
}
