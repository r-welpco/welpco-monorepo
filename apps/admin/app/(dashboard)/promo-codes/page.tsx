import { Badge } from "@welpco/ui";
import { ResultState } from "@/components/result-state";
import { Tickets } from "lucide-react";
import { QueueRecordLink, QueueRestore } from "@/components/queue-navigation";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin-page-header";
import { AdminDateTime } from "@/components/admin-date-time";
import { LoadFailure, Paging, readQuery, listHref, pageNumber, type Query } from "@/components/collection";
import { listAdminPromos } from "@/lib/services/admin-promos-service";
import { PromoEditor } from "./promo-codes-client";
import s from "@/components/collection.module.css";

export const metadata = { title: "Promo codes" };

export const dynamic = "force-dynamic";

export default async function PromoCodesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const page = pageNumber(q);
  const search = readQuery(q, "search");
  const id = readQuery(q, "promoId");
  const status = ["active", "inactive", "expired"].find(value => value === q.status);
  const filters = { search, status, promoId: id };
  const href = (p: number) => listHref("/promo-codes", filters, p);
  let promos, error;
  try { promos = await listAdminPromos(); } catch (e) { error = e; }
  const matching = promos?.filter(p => (!id || p.id === id) && (!status || p.status === status) && p.code.toLowerCase().includes(search.toLowerCase())) ?? [];
  const pages = Math.max(1, Math.ceil(matching.length / 25));
  if (promos && page > pages) redirect(href(pages));

  return <div className={s.page}>
    <QueueRestore />
    <AdminPageHeader title="Promo codes" description="Welpco funds the discount. Welper earnings and the original card hold stay the same."
      actions={promos && <PromoEditor />} />
    <Form action="/promo-codes" key={href(page)} className={s.filters}>
      <label>Search promo codes<input type="search" className="admin-input" name="search" placeholder="Enter a code" defaultValue={search} /></label>
      <label>Status<select className="admin-input" name="status" defaultValue={status ?? ""}>
        <option value="">All statuses</option><option value="active">Active</option>
        <option value="inactive">Inactive</option><option value="expired">Expired</option>
      </select></label>
      <div className={s.actions}><button className={s.primary}>Apply filters</button><Link href="/promo-codes">Reset</Link></div>
    </Form>
    {!promos ? <LoadFailure label="promo codes" error={error} retry={href(page)} /> : <>
      <div className={s.spread}>
        <span role="status">{matching.length} of {promos.length} codes</span>
        <small>{promos.filter(p => p.status === "active").length} active across all codes</small>
      </div>
      {!matching.length ? <ResultState icon={<Tickets />} title={promos.length ? "No matching codes" : "No promo codes yet"}>
        {promos.length ? <Link href="/promo-codes">Show all codes</Link> : <p>Create an inactive code to prepare your first promotion.</p>}
      </ResultState> : <section className={s.list} aria-label="Promo codes">
        {matching.slice((page - 1) * 25, page * 25).map(p =>
          <article key={p.id} className={`${s.entry} ${s.row}`}>
            <div className={s.stack}>
              <div className={s.actions}><h3>{p.code}</h3><Badge highContrast color={p.status === "active" ? "green" : p.status === "expired" ? "amber" : "gray"}>{p.status}</Badge></div>
              <span>{p.percentage}% off · {p.usageType === "reusable" ? "Reusable" : "Once per customer"}</span>
            </div>
            <div className={s.facts}>
              <div><small>Reserved</small><strong>{p.reservedCount}</strong></div>
              <div><small>Redeemed</small><strong>{p.redeemedCount}</strong></div>
              <div><small>Expiry · Toronto</small>{p.expiresAt ? <AdminDateTime value={p.expiresAt} timeZone="America/Toronto" /> : "No expiry"}</div>
            </div>
            <div className={s.actions}><QueueRecordLink href={`/audit-logs?promoId=${p.id}`}>History</QueueRecordLink><PromoEditor promo={p} /></div>
          </article>)}
      </section>}
      <Paging page={page} pages={pages} href={href} />
    </>}
  </div>;
}
