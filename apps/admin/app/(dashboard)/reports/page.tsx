import { ArrowUpRight, Banknote, CalendarDays, ChartColumn, Mail, MapPin, Users, type LucideIcon } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { readQuery, type Query } from "@/components/collection";
import { QueueRestore, QueueRecordLink } from "@/components/queue-navigation";
import s from "@/components/collection.module.css";
import { AdminPageHeader } from "@/components/admin-page-header";
import styles from "./reports.module.css";

export const metadata = { title: "Reports" };

export const dynamic = "force-dynamic";

interface ReportLink {
  title: string;
  /** The question the report answers, in one sentence. */
  description: string;
  href: string;
  /** What you get: a table with CSV download, an Excel file, a map, etc. */
  output: string;
}

const SECTIONS: { title: string; description: string; reports: ReportLink[] }[] = [
  {
    title: "Finance",
    description: "Money in, money out, and what accounting asks for.",
    reports: [
      {
        title: "Revenue and tax summary",
        description: "How much customers paid each month, and how it splits into tax, commission, Stripe fees and refunds.",
        href: "/reports/operations/revenue",
        output: "Table + CSV",
      },
      {
        title: "Welper annual records",
        description: "Each welper's recorded earnings and transfers for a calendar year, for your accounting provider.",
        href: "/reports/welper-annual",
        output: "Excel file",
      },
    ],
  },
  {
    title: "Bookings and demand",
    description: "Where requests turn into paid jobs, and where they are lost.",
    reports: [
      {
        title: "Booking funnel and outcomes",
        description: "How many requests are accepted, completed and paid, and how many are declined, cancelled or no-shows.",
        href: "/reports/operations/booking-funnel",
        output: "Table + CSV",
      },
      {
        title: "Supply versus demand",
        description: "Which cities and categories have requests but too few welpers, to show where to recruit.",
        href: "/reports/operations/supply-demand",
        output: "Table + CSV",
      },
    ],
  },
  {
    title: "Welpers",
    description: "Who is joining, who is ready, and who is reliable.",
    reports: [
      {
        title: "Welper onboarding funnel",
        description: "How many new welpers reach each setup step, with the list of who is stuck and on what.",
        href: "/reports/operations/welper-onboarding",
        output: "Table + CSV",
      },
      {
        title: "Welper reliability scorecard",
        description: "Each welper's acceptance rate, response time, cancellations, disputes, rating and earnings.",
        href: "/reports/operations/welper-reliability",
        output: "Table + CSV",
      },
      {
        title: "Welpers by service category",
        description: "Active offerings by category and subcategory, with each group's share of all welpers.",
        href: "/reports/welper-categories",
        output: "Table",
      },
      {
        title: "Welper distribution",
        description: "Where ready and in-progress welpers are, by city and province.",
        href: "/reports/welper-distribution",
        output: "Map + table",
      },
    ],
  },
  {
    title: "Traffic and email",
    description: "Who visits the site and what we send them.",
    reports: [
      {
        title: "Web analytics",
        description: "Visitors, pageviews, top pages, referrers, countries and devices on the marketing site.",
        href: "/reports/web-analytics",
        output: "Charts",
      },
      {
        title: "Sent emails",
        description: "Transactional emails sent through Resend, with delivery status and a preview of each.",
        href: "/reports/emails",
        output: "List",
      },
    ],
  },
];


function iconFor(path: string): LucideIcon {
  if (path.endsWith("emails")) return Mail;
  if (path.endsWith("welper-distribution")) return MapPin;
  if (path.endsWith("welper-annual")) return CalendarDays;
  if (path.endsWith("revenue")) return Banknote;
  return path.includes("welper") ? Users : ChartColumn;
}

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const search = readQuery(await searchParams, "search");
  const terms = search.toLowerCase().split(/\s+/);
  const sections = SECTIONS.map(section => ({
    ...section, reports: section.reports.filter(report => {
      const text = [section.title, report.title, report.description, report.output].join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    }),
  })).filter(section => section.reports.length);
  const total = sections.reduce((sum, section) => sum + section.reports.length, 0);
  const anchor = (title: string) => title.toLowerCase().replaceAll(" ", "-");
  return <div className={s.page}>
    <QueueRestore />
    <AdminPageHeader title="Reports" description="Pick a report by the question you need answered." />
    <Form action="/reports" className={s.filters} key={search}>
      <label>Find a report<input className="admin-input" type="search" name="search" defaultValue={search} placeholder="Try tax, cancellations, city or CSV" /></label>
      <div className={s.actions}><button className={s.primary}>Search reports</button>{search && <Link href="/reports">Clear</Link>}</div>
    </Form>
    <div className={s.spread}>
      <nav className={s.actions} aria-label="Report topics">{sections.map(group => <a key={group.title} href={"#" + anchor(group.title)}>{group.title}</a>)}</nav>
      <small role="status">{total} {total === 1 ? "report" : "reports"}</small>
    </div>
    {!total && <div className={s.empty}><strong>No matching reports</strong><Link href="/reports">Browse all reports</Link></div>}
    {sections.map(group => <section className={styles.group} key={group.title} id={anchor(group.title)} tabIndex={-1}>
      <div><h2>{group.title}</h2><small>{group.description}</small></div>
      <div className={styles.tiles}>{group.reports.map(report => {
        const Icon = iconFor(report.href);
        return <QueueRecordLink className={styles.tile} href={report.href} key={report.href}>
          <Icon aria-hidden />
          <div><b>{report.title}</b><small>{report.description}</small><span>{report.output}</span></div>
          <ArrowUpRight aria-hidden size={18} />
        </QueueRecordLink>;
      })}</div>
    </section>)}
  </div>;
}
