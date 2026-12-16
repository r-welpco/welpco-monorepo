import { ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { LoadFailure } from "./collection";
import type { ReactNode } from "react";
import { QueueBackLink, RecordTrail, RelatedLink } from "./queue-navigation";
import styles from "./detail.module.css";

export function RecordBack({ list, support }: { list: "Users" | "Bookings" | "Jobs"; support?: string }) {
  return <nav className={styles.back} aria-label="Return to records">
    <RecordTrail /><QueueBackLink href={"/" + list.toLowerCase()}>← {list}</QueueBackLink>
    {support && <Link prefetch={false} href={support}>Support tickets ↗</Link>}
  </nav>;
}

export function RecordError({ error, list }: { error: unknown; list: "Users" | "Bookings" | "Jobs" }) {
  return <div className={styles.page}>
    <RecordBack list={list} />
    <LoadFailure error={error} retry="" label="this record" />
  </div>;
}

export function Connection({ href, title, caption, icon: Icon, children }: {
  href: string; title: string; caption: string; icon: LucideIcon; children?: ReactNode;
}) {
  return <RelatedLink className={styles.connection} href={href}>
    <span className={styles.icon}><Icon size={18} /></span>
    <span><small>{caption}</small><strong>{title}</strong>{children}</span>
    <ArrowUpRight size={16} />
  </RelatedLink>;
}
