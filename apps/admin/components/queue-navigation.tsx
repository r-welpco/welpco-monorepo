"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

type Position = {
  list: string;
  url: string;
  detail: string;
  entryHref?: string;
  index: number;
  scrollY: number;
  records: string[];
};

const QueueContext = createContext<{
  openRecord: (href: string) => void;
  trail: string[];
  follow: (trail: string[]) => void;
  position: Position | null;
  remember: (position: Position | null) => void;
} | null>(null);

function visibleLinks() {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-queue-record]"))
    .filter((link) => link.getClientRects().length > 0);
}

// Keep search terms in the current tab's mounted shell, out of record URLs and storage.
export function QueueNavigation({ children }: { children: ReactNode }) {
  const [position, remember] = useState<Position | null>(null);
  const [trail, follow] = useState<string[]>([]);
  const pathname = usePathname();
  const destination = useRef<string | null>(null);
  const openRecord = (href: string) => {
    destination.current = new URL(href, location.href).pathname;
  };

  // A partially visible page can retain its scroll offset under the sticky toolbar.
  // Only reset explicit record transitions, leaving history and queue restoration intact.
  useLayoutEffect(() => {
    if (destination.current === pathname && !location.hash) window.scrollTo(0, 0);
    destination.current = null;
  }, [pathname]);

  return <QueueContext.Provider value={{ position, remember, trail, follow, openRecord }}>{children}</QueueContext.Provider>;
}

// Restore only once the list itself mounts. A redirect from an empty final page
// can change the route before any rows have rendered.
export function QueueRestore() {
  const queue = useContext(QueueContext);
  const restore = useEffectEvent(() => {
    const position = queue?.position;
    if (!position || location.pathname !== position.list) return;
    const links = visibleLinks();
    const pageChanged = location.search !== new URL(position.url, location.origin).search;
    const indexed = links[position.index];
    const target = (position.entryHref && indexed?.getAttribute("href") === position.entryHref ? indexed : undefined)
      ?? links.find((link) => link.getAttribute("href") === position.entryHref)
      ?? links.find((link) => link.pathname === position.detail)
      ?? links[pageChanged ? links.length - 1 : Math.min(position.index, links.length - 1)];
    if (target) {
      window.scrollTo(0, position.scrollY);
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    queue.remember(null);
  });

  useEffect(() => {
    const frame = requestAnimationFrame(() => restore());
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}

type LinkProps = { href: string; children: ReactNode };

// Keep the indicator out of link names and grid layout.
export function PendingNavigation() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-navigating /> : null;
}

export function QueueRecordLink({ href, children, preview, className }: LinkProps & { preview?: boolean; className?: string }) {
  const queue = useContext(QueueContext);
  const link = useRef<HTMLAnchorElement>(null);
  return (
    <Link ref={link} className={className} data-queue-record={preview ? undefined : ""} href={href} prefetch={false} onNavigate={() => {
      if (!link.current) return;
      const links = visibleLinks();
      if (preview) link.current.closest("dialog")?.close();
      queue?.openRecord(href);
      queue?.follow([]);
      queue?.remember({
        list: location.pathname,
        url: location.pathname + location.search + location.hash,
        detail: link.current.pathname,
        entryHref: href,
        index: links.indexOf(link.current),
        records: links.map((item) => item.pathname),
        scrollY: window.scrollY,
      });
    }}>
      {children}<PendingNavigation />
    </Link>
  );
}

// Keep a short trail of detail paths in this tab. Never copy list queries or personal data.
export function RelatedLink({ href, children, ...props }: LinkProps & ComponentProps<"a">) {
  const queue = useContext(QueueContext);
  const path = usePathname();
  return <Link {...props} href={href} prefetch={false} onNavigate={() => {
    if (!queue) return;
    queue.openRecord(href);
    const index = queue.trail.indexOf(path);
    const trail = index < 0 ? [path] : queue.trail.slice(0, index + 1);
    const existing = trail.indexOf(href);
    queue.follow(existing < 0 ? [...trail.slice(-4), href] : trail.slice(0, existing + 1));
  }}>{children}<PendingNavigation /></Link>;
}

const recordNames: Record<string, string> = { users: "User", bookings: "Booking", jobs: "Job", disputes: "Dispute", "support-tickets": "Ticket" };

export function RecordTrail() {
  const trail = useContext(QueueContext)?.trail ?? [];
  const current = trail.indexOf(usePathname());
  if (current <= 0) return null;
  return trail.slice(0, current).map((path) => {
    const [, kind, id] = path.split("/");
    return <RelatedLink data-trail key={path} href={path}>← {recordNames[kind]} #{id.slice(0, 8)}</RelatedLink>;
  });
}

export function QueueBackLink({ href, children, ...props }: LinkProps & ComponentProps<"a">) {
  const pathname = usePathname();
  const position = useContext(QueueContext)?.position;
  const origin = position?.detail === pathname ? position.url : null;
  if (origin && position && position.list !== href) {
    const name = position.list.slice(1).replaceAll("-", " ").replaceAll("/", " / ");
    return <Link {...props} href={origin} replace scroll={false}>← {name.charAt(0).toUpperCase() + name.slice(1)}</Link>;
  }
  return <Link {...props} href={origin ?? href} replace={!!origin} scroll={!origin}>{children}<PendingNavigation /></Link>;
}

/** Follow the order the operator saw, even if another case leaves the queue. */
export function QueueNextLink({ list, children }: { list: string; children: ReactNode }) {
  const queue = useContext(QueueContext);
  const pathname = usePathname();
  const position = queue?.position;
  if (position?.detail !== pathname || position.list !== list) return null;
  // Related people and bookings also remember the queue, but aren't cases.
  const index = position.records.findIndex((path, i) => i > position.index && path.startsWith(list + "/"));
  const next = position.records[index];
  if (!next) return <span>End of this page</span>;
  return (
    <Link href={next} prefetch={false} replace onNavigate={() => {
      queue?.openRecord(next);
      queue?.remember({ ...position, detail: next, entryHref: undefined, index });
    }}>
      {children}<PendingNavigation />
    </Link>
  );
}
