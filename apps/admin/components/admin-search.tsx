"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarDays, Headset, Search, UserRound, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { ADMIN_NAV_GROUPS } from "@/lib/admin-nav";
import { isBookingReference, lists } from "@/lib/record-list";
import { searchAdminBookings } from "@/lib/services/admin-booking-service";
import { listAdminSupportTickets, statuses } from "@/lib/services/admin-support-tickets-service";
import { listAdminUsers } from "@/lib/services/admin-users-service";
import { ApiClientError } from "@/lib/api/client";
import { SignInAgain } from "./sign-in-again";
import { formatAdminStatusLabel } from "@/lib/admin-format";

const noSubscription = () => () => undefined;

const scopes = ["All", "Users", "Bookings", "Tickets", "Pages"] as const;
type Scope = typeof scopes[number];

type Result = { label: string; detail: string; href: string; Icon: LucideIcon };
const destinations = ADMIN_NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, detail: group.label })),
);

export function AdminSearch() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const shortcutLabel = useSyncExternalStore(noSubscription, () => /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K", () => "⌘ K");
  const [scope, setScope] = useState<Scope>("All");
  const [text, setText] = useState("");
  const [settled, setSettled] = useState("");
  const [index, setIndex] = useState(0);
  const term = text.trim();
  const pages = scope === "All" || scope === "Pages";
  const sections = pages ? destinations.filter(({ href, label }) =>
    (href === "/" ? "today dashboard" : label.toLowerCase()).includes(term.toLowerCase()),
  ) : [];
  const reference = term.replace(/^#/, "");
  const validReference = isBookingReference(reference);
  const findBooking = (scope === "All" || scope === "Bookings") && validReference;
  const isLink = /^(?:https?:)?\//i.test(term);
  const findUser = (scope === "Users" || (scope === "All" && !term.startsWith("#")))
    && !isLink && term.length >= 2 && /[\p{L}\p{N}]/u.test(term);
  const findTicket = scope === "Tickets" ? !isLink && term.length >= 3 && term.length <= 255 : scope === "All" && validReference;
  const ready = settled === term;
  const userQuery = findUser && ready ? term : "";
  const bookingQuery = findBooking && ready ? reference : "";
  const users = useQuery({
    queryKey: ["admin-search", userQuery],
    queryFn: ({ signal }) => listAdminUsers({ search: userQuery, limit: 6 }, signal),
    enabled: !!userQuery, retry: false, gcTime: 0,
  });
  const booking = useQuery({
    queryKey: ["booking-search", bookingQuery],
    queryFn: ({ signal }) => searchAdminBookings({ reference: bookingQuery, limit: 6 }, signal),
    enabled: !!bookingQuery, retry: false, gcTime: 0,
  });
  const ticketQuery = findTicket && ready ? term : "";
  const tickets = useQuery({
    queryKey: ["ticket-search", ticketQuery],
    queryFn: ({ signal }) => listAdminSupportTickets({ search: ticketQuery, status: "all", limit: 6, page: 1 }, signal),
    enabled: !!ticketQuery, retry: false, gcTime: 0,
  });
  const busy = (findUser || findBooking || findTicket) && (!ready || users.isFetching || booking.isFetching || tickets.isFetching);
  const failed = [booking, users, tickets].filter(query => query.isError);
  const expired = failed.some(({ error }) => error instanceof ApiClientError && error.statusCode === 401);
  const results: Result[] = [...sections];
  if (!busy && !expired && booking.isSuccess) {
    for (const b of booking.data.data) {
      results.push({
        label: `Booking · ${b.id}`,
        detail: [b.customerFirstName, b.scheduledDate, formatAdminStatusLabel(b.status)].filter(Boolean).join(" · "),
        Icon: CalendarDays, href: "/bookings/" + encodeURIComponent(b.id),
      });
    }
    if (booking.data.total > booking.data.data.length) {
      results.push({ label: "See all matching bookings", detail: reference, href: "/bookings?reference=" + reference, Icon: CalendarDays });
    }
  }
  if (!busy && !expired && tickets.isSuccess) {
    for (const ticket of tickets.data.data) {
      results.push({
        label: ticket.subject, detail: `Ticket #${ticket.id.slice(0, 8)} · ${statuses[ticket.status]}`,
        Icon: Headset, href: "/support-tickets/" + encodeURIComponent(ticket.id),
      });
    }
    if (tickets.data.total > tickets.data.data.length) {
      results.push({ label: "See all matching tickets", detail: term, href: "/support-tickets?status=all&search=" + encodeURIComponent(term), Icon: Headset });
    }
  }
  if (!busy && !expired && users.isSuccess) {
    for (const user of users.data.users) {
      results.push({
        label: user.displayName || user.email,
        detail: [user.displayName && user.email, user.handle && "@" + user.handle, `User · ${user.accountType} · ${user.status}`].filter(Boolean).join(" · "),
        Icon: UserRound, href: "/users/" + encodeURIComponent(user.id),
      });
    }
    if (users.data.total > users.data.users.length) {
      results.push({ label: "See all matching users", detail: term, href: "/users?search=" + encodeURIComponent(term), Icon: UserRound });
    }
  }
  const count = sections.length + (booking.data?.total ?? 0) + (tickets.data?.total ?? 0) + (users.data?.total ?? 0);
  const shown = sections.length + (booking.data?.data.length ?? 0) + (tickets.data?.data.length ?? 0) + (users.data?.users.length ?? 0);
  const summary = shown < count ? `Showing ${shown} of ${count} results` : `${count} ${count === 1 ? "result" : "results"}`;
  const selected = results[index];
  const hint = isLink ? "Paste a user, booking or ticket link from this site." : scope === "Bookings" || (scope === "All" && term.startsWith("#"))
    ? "Enter the first eight characters or the full ID."
    : scope === "Tickets" ? "Enter at least three characters to find tickets."
    : scope === "Pages" ? "No matching pages." : "Enter at least two characters to find users.";

  function selectScope(next: Scope) {
    setScope(next);
    setIndex(0);
    input.current?.focus();
    document.getElementById("search-options")?.scrollTo(0, 0);
  }

  function reset() {
    setScope("All");
    setText("");
    setIndex(0);
    setSettled("");
  }

  function open() {
    reset();
    dialog.current?.showModal();
    input.current?.focus();
    document.getElementById("search-options")?.scrollTo(0, 0);
  }

  function go(item: Result) {
    dialog.current?.close();
    router.push(item.href);
  }

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
    event.preventDefault();
    if (dialog.current?.open) dialog.current.close();
    else if (!document.querySelector('dialog[open], [role="dialog"][data-state="open"]')) open();
  });

  useEffect(() => {
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(term), 250);
    return () => clearTimeout(timer);
  }, [term]);

  return (
    <>
      <button className="search-trigger" type="button" onClick={open} aria-label="Search admin" aria-keyshortcuts="Meta+K Control+K">
        <Search size={18} /><span>Search pages and records</span><kbd>{shortcutLabel}</kbd>
      </button>
      <dialog className="search-modal" aria-label="Search admin" ref={dialog}
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
        onClose={() => { if (!dialog.current?.open) reset(); }}>
        <div className="search-panel">
          <div className="search-field">
            <Search size={20} />
            <input type="text" aria-label="Search pages, users, bookings or tickets" autoComplete="off" spellCheck={false}
              placeholder={{ All: "Name, email, phone, @handle, ID, page or link", Users: lists.users.placeholder, Bookings: "Full ID or first 8 chars", Tickets: "Subject, email or ID", Pages: "Find a page" }[scope]} ref={input} value={text}
              role="combobox" aria-controls="search-options" aria-expanded aria-autocomplete="list"
              aria-activedescendant={selected ? `choice-${index}` : undefined}
              onPaste={event => {
                const raw = event.clipboardData.getData("text").trim();
                if (!raw.startsWith("/") && !raw.startsWith(location.origin + "/")) return;
                const match = raw.slice(raw.startsWith("/") ? 0 : location.origin.length)
                  .match(/^\/(users|bookings|support-tickets)\/([a-f\d-]+)\/?(?:[?#].*)?$/i);
                if (!match || !isBookingReference(match[2]) || match[2].length !== 36) return;
                event.preventDefault();
                const section = match[1].toLowerCase();
                selectScope(section === "users" ? "Users" : section === "bookings" ? "Bookings" : "Tickets");
                setText(match[2]);
              }}
              onChange={(e) => {
                setText(e.target.value);
                setIndex(0);
                document.getElementById("search-options")?.scrollTo(0, 0);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !results.length) return;
                if (e.key === "Enter" && selected) { e.preventDefault(); go(selected); }
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = (index + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
                  setIndex(next);
                  document.getElementById(`choice-${next}`)?.scrollIntoView({ block: "nearest" });
                }
              }} />
            <button type="button" className="admin-icon" aria-label="Close search" onClick={() => dialog.current?.close()}><X size={19} /></button>
          </div>
          <div className="search-scopes" role="group" aria-label="Search in">
            {scopes.map(name => <button key={name} type="button" aria-pressed={scope === name}
              onClick={() => selectScope(name)}>{name}</button>)}
          </div>
          <div className="search-feedback" role="status">
            {busy ? "Searching…" : expired ? <>Session expired. <SignInAgain /></> :
              failed.length ? <>Some records could not be loaded. <button className="search-retry" onClick={() => {
                setIndex(0);
                input.current?.focus();
                for (const query of failed) void query.refetch();
              }}>Retry</button></> :
              !results.length ? findBooking || findUser || findTicket ? "No matches. Check your search." : hint
              : term ? summary : "Jump to a page"}
          </div>
          <div id="search-options" role="listbox" aria-label="Search results">
            {results.map((item, i) => (
              <div key={item.href} role="option" id={`choice-${i}`} aria-selected={i === index}
                onClick={() => go(item)}>
                <item.Icon size={18} />
                <span>{item.label}<small>{item.detail}</small></span>
                <ArrowUpRight size={16} />
              </div>
            ))}
          </div>
          <div className="search-help"><kbd>↑ ↓</kbd> Navigate <kbd>↵</kbd> Open <kbd>Esc</kbd> Close</div>
        </div>
      </dialog>
    </>
  );
}
