import {
  Badge,
  Button,
  Card,
  Flex,
  Table,
  TableBody,
  TableCell,
  TableColumnHeaderCell,
  TableHeader,
  TableRow,
  Text,
} from "@welpco/ui";
import Link from "next/link";
import { AdminErrorCallout } from "@/components/admin-callout";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminPageHeader } from "@/components/admin-page-header";
import { ExportCsvButton } from "@/components/export-csv-button";
import { NativeFormField, nativeInputProps, nativeSelectProps } from "@/components/native-form-field";
import {
  listAdminReviews,
  type AdminReviewParty,
  type AdminReviewsResponse,
} from "@/lib/services/admin-reviews-service";
import { DeleteReviewButton } from "./delete-review-button";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

type ReviewSearchParams = {
  page?: string;
  search?: string;
  revieweeId?: string;
  reviewerType?: string;
  minRating?: string;
  maxRating?: string;
};

function Party({ party }: { party: AdminReviewParty }) {
  return (
    <Flex direction="column">
      <Link href={`/users/${party.id}`}>{party.name || party.email || party.id.slice(0, 8)}</Link>
      {party.name && party.email ? (
        <Text size="1" color="gray">
          {party.email}
        </Text>
      ) : null}
    </Flex>
  );
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<ReviewSearchParams> }) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const rating = (value?: string) => {
    const parsed = parseInt(value ?? "", 10);
    return parsed >= 1 && parsed <= 5 ? parsed : undefined;
  };

  let data: AdminReviewsResponse = { items: [], total: 0, page: 1, limit: PAGE_SIZE, totalPages: 0 };
  let err: string | null = null;
  try {
    data = await listAdminReviews({
      page,
      limit: PAGE_SIZE,
      search: sp.search?.trim() || undefined,
      revieweeId: sp.revieweeId?.trim() || undefined,
      reviewerType: sp.reviewerType || undefined,
      minRating: rating(sp.minRating),
      maxRating: rating(sp.maxRating),
    });
  } catch (e) {
    err = e instanceof Error ? e.message : "Failed to load reviews";
  }

  const hrefFor = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      if (value && key !== "page") query.set(key, value);
    }
    if (target > 1) query.set("page", String(target));
    const qs = query.toString();
    return qs ? `/reviews?${qs}` : "/reviews";
  };

  return (
    <Flex direction="column" gap="4">
      <AdminPageHeader title="Reviews" description="Ratings and comments left after bookings. Remove a review only when it breaks the rules." />

      <Card size="2">
        <form method="get">
          {sp.revieweeId ? <input type="hidden" name="revieweeId" value={sp.revieweeId} /> : null}
          <Flex gap="3" align="end" wrap="wrap">
            <NativeFormField label="Search">
              <input
                {...nativeInputProps()}
                type="search"
                name="search"
                placeholder="Comment text or email"
                defaultValue={sp.search ?? ""}
              />
            </NativeFormField>
            <NativeFormField label="Written by">
              <select {...nativeSelectProps()} name="reviewerType" defaultValue={sp.reviewerType ?? ""}>
                <option value="">Anyone</option>
                <option value="customer">Customers</option>
                <option value="welper">Welpers</option>
              </select>
            </NativeFormField>
            <NativeFormField label="Rating">
              <select {...nativeSelectProps()} name="maxRating" defaultValue={sp.maxRating ?? ""}>
                <option value="">Any rating</option>
                <option value="2">2 stars or less</option>
                <option value="3">3 stars or less</option>
                <option value="4">4 stars or less</option>
              </select>
            </NativeFormField>
            <Button type="submit" variant="soft">
              Apply filters
            </Button>
            <ExportCsvButton endpoint="/api/admin/reviews" params={sp} filename="welpco-reviews" />
            <Button asChild variant="ghost">
              <Link href="/reviews">Clear</Link>
            </Button>
          </Flex>
        </form>
      </Card>

      {err ? <AdminErrorCallout message={err} /> : null}
      {sp.revieweeId ? (
        <Text size="2" color="gray">
          Showing reviews about one user. <Link href="/reviews">Show all</Link>
        </Text>
      ) : null}

      <Card size="2" style={{ overflowX: "auto" }}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableColumnHeaderCell>Rating</TableColumnHeaderCell>
              <TableColumnHeaderCell>From</TableColumnHeaderCell>
              <TableColumnHeaderCell>About</TableColumnHeaderCell>
              <TableColumnHeaderCell>Comment</TableColumnHeaderCell>
              <TableColumnHeaderCell>Booking</TableColumnHeaderCell>
              <TableColumnHeaderCell>Date</TableColumnHeaderCell>
              <TableColumnHeaderCell />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Text color="gray">No reviews match.</Text>
                </TableCell>
              </TableRow>
            ) : (
              data.items.map((review) => (
                <TableRow key={review.id}>
                  <TableCell>
                    <Flex direction="column" gap="1">
                      <Badge color={review.rating <= 2 ? "red" : review.rating === 3 ? "amber" : "green"}>
                        <span aria-label={`${review.rating} out of 5`}>{review.rating} ★</span>
                      </Badge>
                      <Text size="1" color="gray">
                        by {review.reviewerType}
                      </Text>
                    </Flex>
                  </TableCell>
                  <TableCell>
                    <Party party={review.reviewer} />
                  </TableCell>
                  <TableCell>
                    <Party party={review.reviewee} />
                  </TableCell>
                  <TableCell style={{ maxWidth: 420, whiteSpace: "pre-wrap" }}>
                    {review.comment || <Text color="gray">No comment</Text>}
                  </TableCell>
                  <TableCell>
                    <Link href={`/bookings/${review.bookingId}`}>{review.bookingId.slice(0, 8)}</Link>
                  </TableCell>
                  <TableCell>
                    <AdminDateTime value={review.createdAt} dateOnly />
                  </TableCell>
                  <TableCell>
                    <DeleteReviewButton reviewId={review.id} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <Flex gap="3" align="center">
        <Text size="2" color="gray">
          {data.total.toLocaleString("en-CA")} reviews
          {data.totalPages > 1 ? ` · page ${data.page} of ${data.totalPages}` : ""}
        </Text>
        {page > 1 ? (
          <Button asChild variant="soft">
            <Link href={hrefFor(page - 1)}>Previous</Link>
          </Button>
        ) : null}
        {page < data.totalPages ? (
          <Button asChild variant="soft">
            <Link href={hrefFor(page + 1)}>Next</Link>
          </Button>
        ) : null}
      </Flex>
    </Flex>
  );
}
