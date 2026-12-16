import { Badge } from "@welpco/ui";
import { ResultState } from "@/components/result-state";
import { MessageSquareText } from "lucide-react";
import Link from "next/link";
import Form from "next/form";
import { redirect } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminPageHeader } from "@/components/admin-page-header";
import { ExportCsvButton } from "@/components/export-csv-button";
import { Paging, LoadFailure, listHref, pageNumber, readQuery, type Query } from "@/components/collection";
import { QueueRecordLink, QueueRestore } from "@/components/queue-navigation";
import { shortId } from "@/lib/admin-format";
import { listAdminReviews, type AdminReviewParty } from "@/lib/services/admin-reviews-service";
import { DeleteReviewButton } from "./delete-review-button";
import s from "@/components/collection.module.css";

export const metadata = { title: "Reviews" };

export const dynamic = "force-dynamic";

function Party({ party, label }: { party: AdminReviewParty; label: string }) {
  return <div>
    <small>{label}</small>
    <QueueRecordLink href={`/users/${party.id}`}>{party.name || party.email || shortId(party.id)}</QueueRecordLink>
    {party.email && party.name && <small>{party.email}</small>}
  </div>;
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const page = pageNumber(query);
  const rating = (key: string) => /^[1-5]$/.test(readQuery(query, key)) ? readQuery(query, key) : "";
  const type = readQuery(query, "reviewerType");
  const filters = {
    search: readQuery(query, "search"), revieweeId: readQuery(query, "revieweeId"),
    reviewerType: ["customer", "welper"].includes(type) ? type : "",
    minRating: rating("minRating"), maxRating: rating("maxRating"),
  };
  const filtered = Object.values(filters).some(Boolean);
  const href = (p: number) => listHref("/reviews", filters, p);
  let data, error;
  try {
    data = await listAdminReviews({
      page, limit: 25, search: filters.search || undefined, reviewerType: filters.reviewerType || undefined,
      revieweeId: filters.revieweeId || undefined, minRating: Number(filters.minRating) || undefined,
      maxRating: Number(filters.maxRating) || undefined,
    });
  } catch (e) { error = e; }
  const pages = Math.max(1, data?.totalPages ?? 1);
  if (data && page > pages) redirect(href(pages));

  return <div className={s.page}>
    <QueueRestore />
    <AdminPageHeader title="Reviews"
      actions={!!data?.total && <ExportCsvButton endpoint="/api/admin/reviews" params={filters} filename="welpco-reviews" />} />
    <Form key={href(page)} action="/reviews" className={`${s.filters} ${s.reviewFilters}`}>
      {filters.revieweeId && <input type="hidden" name="revieweeId" value={filters.revieweeId} />}
      <label>Find a review<input className="admin-input" type="search" name="search" placeholder="Comment or email" defaultValue={filters.search} /></label>
      <label>Written by<select className="admin-input" name="reviewerType" defaultValue={filters.reviewerType}>
        <option value="">Anyone</option><option value="customer">Customers</option><option value="welper">Welpers</option>
      </select></label>
      {(["minRating","maxRating"] as const).map(key => <label key={key}>{key === "minRating" ? "At least" : "At most"}
        <select className="admin-input" name={key} defaultValue={filters[key]}>
          <option value="">Any</option>
          {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} ★</option>)}
        </select></label>)}
      <div className={s.actions}><button className={s.primary}>Apply filters</button><Link href="/reviews">Reset</Link></div>
    </Form>
    <div className={s.spread}>
      <div className={s.actions}>
        <Link className={s.soft} href={listHref("/reviews", { ...filters, minRating: "", maxRating: "2" })}>1–2 stars</Link>
        {filters.revieweeId && <Link href={listHref("/reviews", { ...filters, revieweeId: "" })}>About {shortId(filters.revieweeId)} ×</Link>}
      </div>
      {data && <small role="status">{data.total} {data.total === 1 ? "review" : "reviews"} · Newest first</small>}
    </div>
    {!data ? <LoadFailure error={error} label="reviews" retry={href(page)} /> :
      !data.items.length ? <ResultState icon={<MessageSquareText />} title={filtered ? "No matching reviews" : "No reviews yet"}>
        {filtered && <Link href="/reviews">Clear filters</Link>}
      </ResultState> :
      <section className={s.list} aria-label="Reviews">
        {data.items.map(review => <article id={review.id} key={review.id} className={s.entry}>
          <div className={s.stack}>
            <div className={s.spread}>
              <div className={s.actions}>
                <Badge highContrast color={review.rating <= 2 ? "amber" : "green"}>{review.rating} ★ / 5</Badge>
                <strong>By {review.reviewerType}</strong><small><AdminDateTime value={review.createdAt} /></small>
              </div>
              <QueueRecordLink href={`/bookings/${review.bookingId}`}>Booking {shortId(review.bookingId)} ↗</QueueRecordLink>
            </div>
            <p className={s.prose}>{review.comment?.trim() || "Rating only. No comment provided."}</p>
            <div className={s.spread}>
              <div className={`${s.facts} ${s.parties}`}><Party label="From" party={review.reviewer} /><Party label="About" party={review.reviewee} /></div>
              <DeleteReviewButton review={review} />
            </div>
          </div>
        </article>)}
      </section>}
    <Paging page={page} pages={pages} href={href} />
  </div>;
}
