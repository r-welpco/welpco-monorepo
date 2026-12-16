"use client";

import { ArrowRight, Eye, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { invalidBookingFilter, listHref, lists, type Filters, type ListKind, type ListState } from "@/lib/record-list";
import { QueueRecordLink } from "./queue-navigation";
import styles from "./records.module.css";

function Sheet({ title, trigger, icon, children, footer, onDismiss }: {
  title: string;
  trigger: string;
  icon: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onDismiss?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.trigger} aria-haspopup="dialog" title={trigger} aria-label={trigger} onClick={() => {
        setOpen(true);
        ref.current?.showModal();
        ref.current?.querySelector("article")?.scrollTo(0, 0);
      }}>{icon}<span>{trigger}</span></button>
      <dialog ref={ref} aria-label={title} className={styles.sheet}
        onClose={() => { setOpen(false); onDismiss?.(); }}
        onClick={(event) => { if (event.target === event.currentTarget) ref.current?.close(); }}>
        <div>
          <header>
            <h2>{title}</h2>
            <button type="button" className="admin-icon" aria-label="Close" onClick={() => ref.current?.close()}><X size={20} /></button>
          </header>
          <article aria-label={title} tabIndex={0}>{open && children}</article>
          {open && footer && <footer>{footer}</footer>}
        </div>
      </dialog>
    </>
  );
}

export function RecordActions({ kind, id, children }: { kind: ListKind; id: string; children: ReactNode }) {
  const noun = kind === "users" ? "user" : "booking";
  const href = "/" + kind + "/" + id;
  return (
    <div className={styles.actions}>
      <Sheet title={kind === "users" ? "User preview" : "Booking preview"} trigger="Preview" icon={<Eye size={16} />}
        footer={<QueueRecordLink className={styles.primary} href={href} preview>Open full {noun} <ArrowRight size={16} /></QueueRecordLink>}>
        {children}
      </Sheet>
      <QueueRecordLink href={href}>View <ArrowRight size={15} /></QueueRecordLink>
    </div>
  );
}

export function RecordTools({ kind, state }: { kind: ListKind; state: ListState }) {
  const { sort, filters } = state;
  const config = lists[kind];
  const { views, fields, key, placeholder } = config;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const search = filters[key] ?? "";
  const selected = views.findIndex(({ params }) => fields.every(({ key }) => filters[key] === params[key]));
  const viewHref = (i: number) => listHref(kind, { ...views[i].params, [key]: search }, sort);
  const active = [{ key, label: kind === "users" ? "Search" : "Booking ID", options: undefined }, ...fields]
    .filter(({ key }) => filters[key]);
  const navigate = (href: string) => start(() => router.push(href));
  return (
    <div className={styles.tools}>
      <div className={styles.searchRow}>
        <form className={styles.search} role="search" onSubmit={(event) => {
          event.preventDefault();
          const input = String(new FormData(event.currentTarget).get(key) ?? "").trim();
          const term = kind === "bookings" ? input.replace(/^#(?=.)/, "") : input;
          navigate(listHref(kind, { ...filters, [key]: term }, sort));
        }}>
          <Search size={19} />
          <input name={key} defaultValue={search} aria-label={placeholder} placeholder={placeholder}
            type="search" spellCheck={false} autoComplete="off" />
          <button className={styles.primary} type="submit" aria-label="Search"><Search size={19} /><span>Search</span></button>
        </form>
        <Sheet title="More filters" onDismiss={() => setError("")} trigger="More filters" icon={<SlidersHorizontal size={16} />}
          footer={<>
            {error && <p role="alert">{error}</p>}
            <button type="button" className={styles.secondary} onClick={(event) => {
              const form = event.currentTarget.closest("dialog")?.querySelector("form");
              form?.querySelectorAll("select,input").forEach((field) => {
                if (field instanceof HTMLSelectElement || field instanceof HTMLInputElement) field.value = "";
              });
              setError("");
            }}>Clear fields</button>
            <button type="submit" className={styles.primary} form="record-filters">Apply filters</button>
          </>}>
          <form id="record-filters" className={styles.fields} onChange={() => setError("")}
            onSubmit={(event) => {
              event.preventDefault();
              const next: Filters = { [key]: search };
              for (const [name, value] of new FormData(event.currentTarget)) next[name] = String(value).trim();
              const issue = kind === "bookings" && invalidBookingFilter({ ...next, reference: "" });
              if (issue) { setError(issue); return; }
              event.currentTarget.closest("dialog")?.close();
              navigate(listHref(kind, next, sort));
            }}>
            {fields.map(({ key, label, options, type, placeholder }) => (
              <label key={key}>{label}
                {options ? (
                  <select name={key} defaultValue={filters[key] ?? ""}>
                    <option value="">Any</option>
                    {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                  </select>
                ) : <input name={key} defaultValue={filters[key] ?? ""} type={type ?? "text"} placeholder={placeholder}
                  autoComplete="off" maxLength={key === "provinceCode" ? 8 : undefined} />}
              </label>
            ))}
            {kind === "users" && <p>Job visibility, province and city apply to welpers only.</p>}
          </form>
        </Sheet>
      </div>

      <div className={styles.options}>
        <nav aria-label="Common views" className={styles.views}>
          {views.slice(0, 4).map(({ label }, i) => (
            <Link prefetch={false} key={label} href={viewHref(i)} aria-current={i === selected ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
        <select aria-label="Choose view" className={styles.viewSelect}
          value={selected < 0 ? "" : selected} onChange={(e) => navigate(viewHref(Number(e.target.value)))}>
          <option disabled value="">Custom filters</option>
          {views.map(({ label }, i) => <option key={label} value={i}>{label}</option>)}
        </select>
        <select aria-label="More views" className={styles.moreViews} value={selected < 4 ? "" : selected}
          onChange={(e) => navigate(viewHref(Number(e.target.value)))}>
          <option disabled value="">More views</option>
          {views.slice(4).map(({ label }, i) => <option key={label} value={i+4}>{label}</option>)}
        </select>
        <select aria-label="Sort records" className={styles.sort} value={sort.sortBy + ":" + sort.sortDir}
          onChange={(e) => {
            const [sortBy, sortDir] = e.target.value.split(":");
            navigate(listHref(kind, filters, { sortBy, sortDir }));
          }}>
          {Object.entries(config.sort).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {active.length > 0 && (
        <div className={styles.chips}>
          {active.map(({ key, label, options }) => {
            const text = key === "paymentIssue" ? "Payment issues" : label + " · " + (options?.[filters[key]] ?? filters[key]);
            return <Link prefetch={false} key={key} aria-label={"Remove " + text} href={listHref(kind, { ...filters, [key]: "" }, sort)}>
              {text}<X size={14} /></Link>;
          })}
          {active.length > 1 && <Link href={listHref(kind, {}, sort)} className={styles.clear}>Clear all</Link>}
        </div>
      )}
      {pending && <span role="status" className={styles.busy}>Updating results…</span>}
    </div>
  );
}
