import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminPageHeader } from "@/components/admin-page-header";
import { Paging, LoadFailure, listHref, readQuery, pageNumber, type Query } from "@/components/collection";
import { QueueRestore } from "@/components/queue-navigation";
import { listAdminPortfolioPhotos } from "@/lib/services/admin-portfolio-service";
import { PhotoQueue } from "./portfolio-photo-cells";
import s from "@/components/collection.module.css";

export const metadata = { title: "Portfolio moderation" };

export const dynamic = "force-dynamic";
const states = ["pending", "approved", "rejected", "all"] as const;

export default async function PortfolioModerationPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const page = pageNumber(query);
  const photoId = readQuery(query, "photoId") || undefined;
  const status = states.find(value => value === query.status) ?? (photoId ? "all" : "pending");
  const href = (p: number) => listHref("/portfolio", { status, photoId }, p);
  let list, error;
  try { list = await listAdminPortfolioPhotos({ page, limit: 24, status, photoId }); }
  catch (e) { error = e; }
  const pages = list ? Math.max(1, Math.ceil(list.total / list.limit)) : 1;
  if (list && page > pages) redirect(href(pages));
  return <div className={s.page}>
    <QueueRestore />
    <AdminPageHeader title="Portfolio moderation" description="Open a photo to inspect the full frame before deciding what appears on a public profile." />
    <div className={s.spread}>
      <nav aria-label="Photo status" className={s.tabs}>
        {states.map(value => <Link key={value} href={`/portfolio?status=${value}`} aria-current={!photoId && status === value ? "page" : undefined}>
          {value[0].toUpperCase() + value.slice(1)}
        </Link>)}
      </nav>
      {list && <small>{list.total} {list.total === 1 ? "photo" : "photos"} · Oldest first</small>}
    </div>
    {!list ? <LoadFailure error={error} label="portfolio photos" retry={href(page)} /> :
      <PhotoQueue key={href(page)} photos={list.items} status={status} single={!!photoId} />}
    <Paging page={page} pages={pages} href={href} />
  </div>;
}
