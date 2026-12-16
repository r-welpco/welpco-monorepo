import { TicketStatus } from "./ticket-status";
import { ResultState } from "@/components/result-state";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, HelpCircle, ReceiptText, ShieldAlert, UserRound, Inbox, ChevronsUp, Search } from "lucide-react";
import { auth } from "@/auth";
import { AdminPageHeader } from "@/components/admin-page-header";
import { AdminDateTime } from "@/components/admin-date-time";
import { QueueRecordLink, QueueRestore } from "@/components/queue-navigation";
import { listHref, pageNumber, readQuery, LoadFailure, Paging, type Query } from "@/components/collection";
import { listAdminSupportTickets, categories, statuses, priorities, type TicketFilters } from "@/lib/services/admin-support-tickets-service";
import ui from "@/components/collection.module.css";
import s from "./support.module.css";

export const metadata = { title: "Support tickets" };
const path = "/support-tickets";
const icons = { user_report: ShieldAlert, account: UserRound, billing: ReceiptText, other: HelpCircle };
const statusOptions = { active: "Active", ...statuses, all: "All statuses" };
const owners = { mine: "Assigned to me", unassigned: "Unassigned" };

function options(items: Record<string, string>) {
  return Object.entries(items).map(([key, name]) => <option key={key} value={key}>{name}</option>);
}

export default async function SupportTicketsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const page = pageNumber(q);
  function choice(key: string, values: object) {
    const value = readQuery(q, key);
    return Object.hasOwn(values, value) ? value : undefined;
  }
  const userId = readQuery(q, "userId") || undefined;
  const bookingId = readQuery(q, "bookingId") || undefined;
  const status = choice("status", statusOptions) ?? (userId || bookingId ? "all" : "active");
  const owner = choice("owner", owners);
  const priority = choice("priority", priorities);
  const category = choice("category", categories);
  const search = readQuery(q, "search") || undefined;
  const filters = { status, owner, priority, category, search, userId, bookingId };
  const href = (p: number) => listHref(path, filters, p);
  const queue = (params: TicketFilters) => listHref(path, { search, userId, bookingId, ...params });
  const views = [
    ["Active", { status: "active" }], ["Unassigned", { status: "active", owner: "unassigned" }],
    ["My tickets", { status: "active", owner: "mine" }], ["High priority", { status: "active", priority: "high" }],
    ["User reports", { status: "active", category: "user_report" }], ["All tickets", { status: "all" }],
  ] as const;
  const [result, session] = await Promise.allSettled([listAdminSupportTickets({ ...filters, page, limit: 25 }), auth()]);
  const list = result.status === "fulfilled" ? result.value : null;
  const viewer = session.status === "fulfilled" ? session.value?.user?.id : undefined;
  if (list && page > Math.max(list.totalPages, 1)) redirect(href(Math.max(1, list.totalPages)));
  const allTickets = status === "all" && !search && !owner && !priority && !category && !userId && !bookingId;
  const active = ["active", "open", "in_progress"].includes(status);

  return <div className={ui.page}>
    <QueueRestore />
    <AdminPageHeader title="Support tickets" description="Review requests, assign an owner and follow up with the requester." />
    {(userId || bookingId) && <div className={ui.actions}>
      {userId && <Link href={`/users/${encodeURIComponent(userId)}`}>← Account #{userId.slice(0, 8)}</Link>}
      {bookingId && <Link href={`/bookings/${encodeURIComponent(bookingId)}`}>← Booking #{bookingId.slice(0, 8)}</Link>}
      <Link href={path}>Clear record filter</Link>
    </div>}
    <section className={s.inbox} aria-label="Ticket inbox">
      <nav className={s.views} aria-label="Support queues">
        {views.map(([label, view]) => <Link key={label} prefetch={false} href={queue(view)}
          aria-current={status === view.status && owner === ("owner" in view ? view.owner : undefined)
            && priority === ("priority" in view ? view.priority : undefined)
            && category === ("category" in view ? view.category : undefined) ? "page" : undefined}>{label}</Link>)}
      </nav>
      <Form action={path} key={href(page)} className={s.filters}>
        {userId && <input type="hidden" name="userId" value={userId} />}
        {bookingId && <input type="hidden" name="bookingId" value={bookingId} />}
        <div className={s.search}>
          <Search size={17} aria-hidden />
          <input className="admin-input" type="search" aria-label="Find a ticket" name="search" defaultValue={search}
            placeholder="Subject, email or ID" title="Search by subject, requester email, ticket ID or booking ID" maxLength={255} />
          <button className={ui.primary}>Search</button>
        </div>
        <details className={s.controls}>
          <summary>Filters</summary>
          <div>
            <label>Status<select name="status" className="admin-input" defaultValue={status}>{options(statusOptions)}</select></label>
            <label>Priority<select name="priority" className="admin-input" defaultValue={priority ?? ""}><option value="">All priorities</option>{options(priorities)}</select></label>
            <label>Owner<select name="owner" className="admin-input" defaultValue={owner ?? ""}><option value="">Anyone</option>{options(owners)}</select></label>
            <label>Category<select name="category" className="admin-input" defaultValue={category ?? ""}><option value="">All categories</option>{options(categories)}</select></label>
            <button type="submit" className={ui.primary}>Apply filters</button>
          </div>
        </details>
      </Form>
      {list && <div className={s.count}>
        <strong role="status">{list.total} {list.total === 1 ? "ticket" : "tickets"}</strong>
        <span>{[statusOptions[status as keyof typeof statusOptions], owner && owners[owner as keyof typeof owners],
          category && categories[category as keyof typeof categories], priority && priorities[priority as keyof typeof priorities] + " priority"].filter(Boolean).join(" · ")}</span>
        <span>{active ? "High priority first · Oldest first within priority" : "Recently updated first"}</span>
        {(search || priority || owner || category || status !== "active") && <Link href={listHref(path, { bookingId, userId })}>Reset</Link>}
      </div>}
      {result.status === "rejected" ? <LoadFailure error={result.reason} label="support tickets" retry={href(page)} /> :
        !result.value.data.length ? <ResultState embedded icon={<Inbox />} title={allTickets ? "No tickets yet" : !search && !owner && !priority && !category && active && !userId && !bookingId ? "No tickets waiting here" : "No matching tickets"}>
          {!allTickets && <Link href={path + "?status=all"}>View all tickets</Link>}
        </ResultState> :
        result.value.data.map(ticket => {
          const Icon = icons[ticket.category] ?? HelpCircle;
          return <QueueRecordLink key={ticket.id} href={path + "/" + ticket.id} className={s.ticket}>
            <span className={s.icon} data-report={ticket.category === "user_report"}><Icon size={20} /></span>
            <span className={s.identity}>
              <small>{categories[ticket.category] ?? ticket.category} · #{ticket.id.slice(0, 8)}</small>
              <strong>{ticket.subject}</strong>
              <small>{ticket.requesterEmail ?? "Account #" + ticket.userId.slice(0, 8)}</small>
            </span>
            <span className={s.tags}>
              <TicketStatus status={ticket.status} />
              <span data-priority={ticket.priority}>{ticket.priority === "high" && <ChevronsUp size={15} />}{priorities[ticket.priority]}</span>
            </span>
            <span className={s.owner}>
              <span>{!ticket.assignedToUserId ? "Unassigned" : ticket.assignedToUserId === viewer ? "Assigned to you" : ticket.assigneeEmail ?? "#" + ticket.assignedToUserId.slice(0, 8)}</span>
              <small>{active ? "Filed" : "Updated"} <AdminDateTime value={active ? ticket.createdAt : ticket.updatedAt} /></small>
            </span>
            <ArrowUpRight size={17} />
          </QueueRecordLink>;
        })}
    </section>
    {list && <Paging page={page} pages={list.totalPages} href={href} />}
  </div>;
}
