"use client";

import { Button, Text } from "@welpco/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_NAV_GROUPS } from "@/lib/admin-nav";
import { AdminTimeZoneLabel } from "@/components/admin-date-time";

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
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

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Link href="/" className="admin-brand">
          Welpco Admin
        </Link>
        <nav aria-label="Admin sections" className="admin-side-nav">
          {ADMIN_NAV_GROUPS.map((group) => (
            <div key={group.label} className="admin-side-group">
              <span className="admin-side-label">{group.label}</span>
              {group.items.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="admin-side-link"
                    aria-current={active ? "page" : undefined}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="admin-side-footer">
          {sessionEmail ? (
            <Text size="1" color="gray" truncate title={sessionEmail}>
              {sessionEmail}
            </Text>
          ) : null}
          <AdminTimeZoneLabel />
          <form action={signOutAction}>
            <Button type="submit" size="1" variant="soft" color="gray">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
