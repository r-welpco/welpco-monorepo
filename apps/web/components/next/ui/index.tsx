"use client";

/**
 * Building blocks for the redesigned dashboard. Styles live in `../next.css`
 * (`nx-` classes); these components only add structure and accessibility.
 */

import Link from "next/link";
import {
  forwardRef,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ArrowLeft, Loader2 } from "lucide-react";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------- layout ---------- */

/** Width of the shell (header and footer); every page starts at its left edge. */
const SHELL_WIDTH = 1200;

/**
 * A page narrower than the shell keeps its content narrow but starts at the
 * same left edge as the header, so titles don't jump between screens. Short
 * focused pages (a confirmation, a setup step) stay centred.
 */
export function Page({
  children,
  maxWidth = SHELL_WIDTH,
  className,
}: {
  children: ReactNode;
  maxWidth?: number;
  className?: string;
}) {
  const aligned = maxWidth >= 700 && maxWidth < SHELL_WIDTH;
  const style = aligned
    ? ({ maxWidth: SHELL_WIDTH + 48, "--nx-page-content": `${maxWidth}px` } as CSSProperties)
    : { maxWidth: maxWidth + 48 };
  return (
    <div className={cx("nx-page", className)} data-aligned={aligned || undefined} style={style}>
      {children}
    </div>
  );
}

export function PageHeader({
  headingRef,
  title,
  subtitle,
  actions,
}: {
  headingRef?: React.Ref<HTMLHeadingElement>;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="nx-page-head">
      <div className="nx-page-head-text">
        <h1 className="nx-h1" ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h1>
        {subtitle ? <p className="nx-lead">{subtitle}</p> : null}
      </div>
      {actions ? <div className="nx-row nx-gap-2">{actions}</div> : null}
    </div>
  );
}

export function BackLink({
  href,
  onClick,
  children,
}: {
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  const inner = (
    <>
      <ArrowLeft size={16} aria-hidden />
      {children}
    </>
  );
  if (href) {
    return (
      <Link href={href} className="nx-back">
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" className="nx-back" onClick={onClick}>
      {inner}
    </button>
  );
}

export function Columns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="nx-cols">
      <div className="nx-cols-main">{main}</div>
      <aside className="nx-cols-side">{side}</aside>
    </div>
  );
}

export function Card({
  children,
  className,
  style,
  as: Tag = "section",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  as?: "section" | "div" | "article" | "form" | "li";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  id?: string;
}) {
  return (
    <Tag className={cx("nx-card", className)} style={style} {...rest}>
      {children}
    </Tag>
  );
}

/** Padded card with an optional heading row. */
export function Section({
  title,
  right,
  children,
  gap = 12,
  className,
  id,
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  gap?: number;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cx("nx-card nx-card-pad", className)} style={{ gap }}>
      {title || right ? (
        <div className="nx-row nx-between nx-gap-3">
          {title ? <h2 className="nx-h2">{title}</h2> : <span />}
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** Card whose body is a stack of `ListRow`s. */
export function ListSection({
  title,
  right,
  children,
  id,
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="nx-card nx-card-list">
      {title || right ? (
        <div className="nx-card-list-head">
          {title ? <h2 className="nx-h2">{title}</h2> : <span />}
          {right}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function ListRow({
  title,
  detail,
  leading,
  right,
  href,
  onClick,
  children,
}: {
  title?: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  right?: ReactNode;
  href?: string;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const body = (
    <>
      {leading}
      <span className="nx-list-row-text">
        {title ? <span className="nx-list-row-title">{title}</span> : null}
        {detail ? <span className="nx-muted">{detail}</span> : null}
        {children}
      </span>
      {right}
    </>
  );
  if (href) {
    return (
      <Link href={href} onNavigate={onClick} className="nx-list-row">
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className="nx-list-row" onClick={onClick}>
        {body}
      </button>
    );
  }
  return <div className="nx-list-row">{body}</div>;
}

export function KeyValue({
  label,
  value,
  big,
}: {
  label: ReactNode;
  value: ReactNode;
  big?: boolean;
}) {
  return (
    <div className={cx("nx-kv", big && "nx-kv-big")}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export function Divider() {
  return <hr className="nx-hr" />;
}

/* ---------- actions ---------- */

export type BtnVariant = "primary" | "secondary" | "tint" | "danger" | "danger-solid";

function btnClass(variant: BtnVariant, size: "md" | "sm", block?: boolean, extra?: string) {
  return cx(
    "nx-btn",
    `nx-btn-${variant}`,
    size === "sm" && "nx-btn-sm",
    block && "nx-btn-block",
    extra,
  );
}

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: "md" | "sm";
  block?: boolean;
  loading?: boolean;
}

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { variant = "primary", size = "md", block, loading, disabled, children, className, type, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      className={btnClass(variant, size, block, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="nx-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});

export function LinkBtn({
  href,
  variant = "primary",
  size = "md",
  block,
  children,
  className,
  external,
  ...rest
}: {
  href: string;
  variant?: BtnVariant;
  size?: "md" | "sm";
  block?: boolean;
  children: ReactNode;
  className?: string;
  /** Open in a new tab with a plain anchor (public site, files). */
  external?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-current"?: "page";
}) {
  const cls = btnClass(variant, size, block, className);
  if (external) {
    return (
      <a href={href} className={cls} target="_blank" rel="noopener noreferrer" {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={cls} {...rest}>
      {children}
    </Link>
  );
}

export function TextLink({
  href,
  onClick,
  children,
}: {
  href?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  if (href) {
    return (
      <Link href={href} className="nx-link">
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className="nx-link" onClick={onClick}>
      {children}
    </button>
  );
}

/* ---------- status ---------- */

export type Tone = "green" | "amber" | "gray" | "red";

export function Badge({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("nx-badge", `nx-badge-${tone}`)}>{children}</span>;
}

export function Callout({
  tone = "cream",
  title,
  children,
  action,
  role,
}: {
  tone?: "cream" | "amber" | "green" | "red" | "gray";
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: "status" | "alert";
}) {
  return (
    <div className={cx("nx-callout", `nx-callout-${tone}`)} role={role}>
      <div className="nx-callout-body">
        {title ? <span className="nx-strong">{title}</span> : null}
        {children ? <span>{children}</span> : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  illustration,
  icon,
  title,
  children,
  action,
}: {
  illustration?: "bookings" | "history" | "search" | "favorites" | "messages" | "notifications" | "earnings" | "jobs" | "requests";
  icon?: ReactNode;
  /** Leave out when the page heading already says it. */
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="nx-empty">
      {illustration ? (
        <span key={illustration} className="nx-scene" data-art={illustration} aria-hidden />
      ) : icon ? (
        <span className="nx-empty-icon" aria-hidden>
          {icon}
        </span>
      ) : null}
      {title ? <h2 className="nx-h2">{title}</h2> : null}
      {children ? <p className="nx-muted" style={{ margin: 0 }}>{children}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({
  message,
  retryLabel,
  onRetry,
}: {
  message: ReactNode;
  retryLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <Callout
      tone="red"
      role="alert"
      action={
        onRetry && retryLabel ? (
          <Btn variant="secondary" size="sm" onClick={onRetry}>
            {retryLabel}
          </Btn>
        ) : undefined
      }
    >
      {message}
    </Callout>
  );
}

export function Skeleton({
  width = "100%",
  height = 20,
  style,
}: {
  width?: number | string;
  height?: number | string;
  style?: CSSProperties;
}) {
  return <span className="nx-skeleton" aria-hidden style={{ display: "block", width, height, ...style }} />;
}

/** Placeholder rows for a list card while data loads. */
export function ListSkeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="nx-list-row" key={i}>
          <span className="nx-list-row-text" style={{ gap: 8 }}>
            <Skeleton width="45%" height={18} />
            <Skeleton width="70%" height={14} />
          </span>
        </div>
      ))}
    </div>
  );
}

/* ---------- people ---------- */

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]![0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]![0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function Avatar({
  src,
  name,
  size = 48,
  tone = "green",
}: {
  src?: string | null;
  name?: string | null;
  size?: number;
  tone?: "green" | "cream";
}) {
  // A photo that fails to load (expired or unreachable URL) falls back to initials.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && failedSrc !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote user photos (S3) at avatar size
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="nx-avatar"
        style={{ width: size, height: size }}
        onError={() => setFailedSrc(src)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cx("nx-avatar", tone === "cream" && "nx-avatar-cream")}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size / 3)) }}
    >
      {initialsOf(name)}
    </span>
  );
}

/* ---------- choice ---------- */

export function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: ReactNode; count?: number }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="nx-chips">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="nx-chip"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {typeof option.count === "number" ? <span aria-hidden>· {option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  idPrefix,
}: {
  label: string;
  tabs: ReadonlyArray<{ value: T; label: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  /** Tab ids are `${idPrefix}-tab-${value}`; panels use `${idPrefix}-panel-${value}`. */
  idPrefix: string;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const active = activeRef.current;
    const strip = active?.parentElement;
    if (!active || !strip) return;
    // Move only the strip, leaving the page's vertical scroll position alone.
    const reveal = () => {
      const tab = active.getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      if (tab.left < bounds.left) strip.scrollLeft += tab.left - bounds.left;
      else if (tab.right > bounds.right) strip.scrollLeft += tab.right - bounds.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    observer.observe(active);
    return () => observer.disconnect();
  }, [value]);

  return (
    <div
      role="tablist"
      aria-label={label}
      className="nx-tabs"
      onKeyDown={(event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        const index = tabs.findIndex((tab) => tab.value === value);
        const next =
          tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
        if (!next) return;
        event.preventDefault();
        onChange(next.value);
        document.getElementById(`${idPrefix}-tab-${next.value}`)?.focus();
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.value}
          id={`${idPrefix}-tab-${tab.value}`}
          type="button"
          role="tab"
          ref={tab.value === value ? activeRef : undefined}
          className="nx-tab"
          aria-selected={tab.value === value}
          aria-controls={`${idPrefix}-panel-${tab.value}`}
          tabIndex={tab.value === value ? 0 : -1}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({
  idPrefix,
  value,
  children,
}: {
  idPrefix: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${value}`}
      aria-labelledby={`${idPrefix}-tab-${value}`}
      className="nx-col nx-gap-6"
    >
      {children}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name; pair with visible text next to the switch. */
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      className="nx-switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

/** A labelled row with a switch on the right. */
export function SwitchRow({
  title,
  detail,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  detail?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="nx-list-row">
      <span className="nx-list-row-text">
        <span className="nx-list-row-title">{title}</span>
        {detail ? <span className="nx-muted">{detail}</span> : null}
      </span>
      <Switch checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}

/* ---------- forms ---------- */

export function Field({
  label,
  hint,
  error,
  children,
  flex,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Render prop receives the ids to wire onto the control. */
  children: (ids: { id: string; describedBy?: string; invalid?: boolean }) => ReactNode;
  flex?: string;
  htmlFor?: string;
}) {
  const auto = useId();
  const id = htmlFor ?? auto;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="nx-field" style={flex ? { flex } : undefined}>
      <label htmlFor={id} className="nx-label">
        {label}
      </label>
      {children({ id, describedBy, invalid: error ? true : undefined })}
      {hint ? (
        <span id={hintId} className="nx-hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="nx-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cx("nx-input", className)} {...rest} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cx("nx-input", className)} {...rest} />;
});

export const NativeSelect = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function NativeSelect({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cx("nx-input", className)} {...rest}>
      {children}
    </select>
  );
});

/** `fit` keeps short values (a rate, a phone number) in short fields instead of stretching them. */
export function FormLine({ children, fit }: { children: ReactNode; fit?: boolean }) {
  return (
    <div className="nx-form-line" data-fit={fit || undefined}>
      {children}
    </div>
  );
}

/* ---------- misc ---------- */

export function StepDot({ n, on = true }: { n: ReactNode; on?: boolean }) {
  return (
    <span className="nx-step-dot" data-on={on} aria-hidden>
      {n}
    </span>
  );
}

export function Pager({
  page,
  totalPages,
  onPage,
  labels,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  labels: { nav: string; previous: string; next: string; status: string };
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={labels.nav} className="nx-pager">
      <Btn variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {labels.previous}
      </Btn>
      <span className="nx-muted" aria-live="polite">
        {labels.status}
      </span>
      <Btn variant="secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        {labels.next}
      </Btn>
    </nav>
  );
}

export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="nx-card nx-stat">
      <span className="nx-muted">{label}</span>
      <span className="nx-stat-value">{value}</span>
      {hint ? <span className="nx-small">{hint}</span> : null}
    </div>
  );
}
