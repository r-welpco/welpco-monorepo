"use client";

import { ArrowUp, Clock3, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { adminSection, ADMIN_NAV_GROUPS } from "@/lib/admin-nav";
import { PendingNavigation, QueueNavigation } from "./queue-navigation";
import { TicketDraftProvider } from "./ticket-drafts";
import { AdminBrand } from "./admin-brand";
import { AdminSearch } from "./admin-search";
import { useAdminTimeZone } from "./providers/admin-time-zone-provider";
import { AppearanceMenu } from "./providers/admin-theme-provider";

function subscribeToScroll(notify: () => void) {
  window.addEventListener("scroll", notify, { passive: true });
  return () => window.removeEventListener("scroll", notify);
}

function ReturnToTop({ label }: { label: string }) {
  const scrolled = useSyncExternalStore(subscribeToScroll, () => window.scrollY > 220, () => false);
  if (!scrolled) return null;
  return <button type="button" className="return-top" aria-label={label + " · Back to top"} title="Back to top"
    onClick={() => {
      document.getElementById("content")?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }}><ArrowUp size={16} />{label}</button>;
}

export function AdminShell({
  children,
  sessionEmail,
  signOutAction,
}: {
  children: React.ReactNode;
  sessionEmail?: string | null;
  signOutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const timeZone = useAdminTimeZone();
  const [compact, setCompact] = useState(false);
  const closeMenu = () => drawer.current?.close();
  const section = adminSection(pathname);
  const navigation = (
    <>
      <div className="rail-top">
        <Link prefetch={false} href="/" aria-label="Welpco Admin home" onClick={closeMenu}><AdminBrand /></Link>
        <button type="button" className="admin-icon mobile-only" onClick={closeMenu} aria-label="Close navigation"><X /></button>
      </div>
      <nav aria-label="Admin sections" className="rail-nav">
        {ADMIN_NAV_GROUPS.map((group) => (
          <div className="rail-group" key={group.label}>
            <span className="rail-label">{group.label}</span>
            {group.items.map(({ href, label, Icon }) => (
              <Link prefetch={false} key={href} href={href} className="rail-link" title={label} onClick={closeMenu}
                aria-label={label} aria-current={section?.href === href ? "page" : undefined}>
                <Icon size={18} /><span>{label}</span><PendingNavigation />
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <footer className="rail-footer">
        <span className="staff-avatar" aria-hidden>{sessionEmail?.[0]?.toUpperCase() || "A"}</span>
        <div className="staff-info"><strong>Administrator</strong><span title={sessionEmail ?? undefined}>{sessionEmail}</span></div>
        <form action={signOutAction}>
          <button className="admin-icon" type="submit" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
        </form>
      </footer>
    </>
  );

  return (
    <div className="admin-layout" data-compact={compact}>
      <a href="#content" className="admin-skip">Skip to content</a>
      <aside className="admin-rail">{navigation}</aside>
      <dialog ref={drawer} className="nav-dialog" aria-label="Navigation" onClick={(e) => {
        if (e.target === e.currentTarget) closeMenu();
      }}>
        <div className="admin-rail">{navigation}</div>
      </dialog>
      <div className="admin-work">
        <header className="admin-toolbar">
          <button type="button" aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            className="admin-icon desktop-toggle" onClick={() => setCompact(!compact)}>
            {compact ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>
          <button type="button" aria-label="Open navigation" className="admin-icon mobile-only"
            onClick={() => drawer.current?.showModal()}><Menu size={22} /></button>
          <ReturnToTop label={section?.label ?? "Top"} />
          <Link prefetch={false} href="/" className="mobile-only mobile-brand" aria-label="Welpco Admin home"><AdminBrand /></Link>
          <AdminSearch />
          <span className="toolbar-zone" title="Default time zone. Some reports and deadlines use Toronto time."><Clock3 size={16} />{timeZone?.replaceAll("_", " ") ?? "UTC"}</span>
          <AppearanceMenu />
        </header>
        <main id="content" tabIndex={-1} className="admin-main">
          <QueueNavigation><TicketDraftProvider key={sessionEmail}>{children}</TicketDraftProvider></QueueNavigation>
        </main>
      </div>
    </div>
  );
}
