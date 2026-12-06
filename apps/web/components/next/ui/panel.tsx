"use client";

import { useId, type ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";

import { cx } from "@/components/next/ui";

import "./panel.css";

export type PanelTone = "green" | "amber" | "gray" | "red";

export interface PanelStatus {
  tone: PanelTone;
  label: string;
}

/**
 * One Profile section: what it is and why it matters, where it stands, the
 * controls, and (for forms) a save bar.
 */
export function Panel({
  Icon,
  title,
  lead,
  status,
  tone,
  children,
  footer,
  aside,
}: {
  Icon: LucideIcon;
  title: string;
  lead?: ReactNode;
  status?: PanelStatus | null;
  /** "danger" marks a section whose action can’t be undone. */
  tone?: "danger";
  children: ReactNode;
  footer?: ReactNode;
  /** Sits beside the controls on wide screens (a live preview), below them otherwise. */
  aside?: ReactNode;
}) {
  const titleId = useId();
  return (
    <section className="nx-panel" data-tone={tone} aria-labelledby={titleId}>
      <header className="nx-panel-head">
        <span className="nx-panel-icon" aria-hidden>
          <Icon size={24} strokeWidth={1.9} />
        </span>
        <div className="nx-panel-head-text">
          <h3 id={titleId} className="nx-panel-title">
            {title}
          </h3>
          {lead ? <p className="nx-panel-lead">{lead}</p> : null}
        </div>
        {status ? <Pill tone={status.tone}>{status.label}</Pill> : null}
      </header>
      {aside ? (
        <div className="nx-panel-split">
          <div className="nx-panel-body">{children}</div>
          <aside className="nx-panel-aside">
            <div className="nx-panel-aside-inner">{aside}</div>
          </aside>
        </div>
      ) : (
        <div className="nx-panel-body">{children}</div>
      )}
      {footer ? <footer className="nx-panel-foot">{footer}</footer> : null}
    </section>
  );
}

export function Pill({ tone = "gray", children }: { tone?: PanelTone; children: ReactNode }) {
  return <span className={cx("nx-pill", `nx-pill-${tone}`)}>{children}</span>;
}

/** Save bar: what state the form is in on the left, the button on the right. */
export function SaveFoot({
  note,
  tone = "muted",
  children,
}: {
  note?: ReactNode;
  tone?: "muted" | "good" | "bad";
  children: ReactNode;
}) {
  return (
    <>
      <span className="nx-panel-foot-note" data-tone={tone} role="status">
        {note}
      </span>
      <div className="nx-panel-foot-actions">{children}</div>
    </>
  );
}

/** Short list of plain facts, each with a tick. */
export function Facts({ items }: { items: ReadonlyArray<ReactNode> }) {
  return (
    <ul className="nx-panel-facts">
      {items.map((item, index) => (
        <li key={index}>
          <span className="nx-panel-fact-tick" aria-hidden>
            <Check size={14} strokeWidth={3} />
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Numbered steps of a process, with the finished ones ticked. */
export function Steps({
  items,
}: {
  items: ReadonlyArray<{ title: ReactNode; detail?: ReactNode; state: "done" | "current" | "todo"; action?: ReactNode }>;
}) {
  return (
    <ol className="nx-panel-steps">
      {items.map((item, index) => (
        <li key={index} data-state={item.state} aria-current={item.state === "current" ? "step" : undefined}>
          <span className="nx-panel-step-dot" aria-hidden>
            {item.state === "done" ? <Check size={14} strokeWidth={3} /> : index + 1}
          </span>
          <div className="nx-panel-step-text">
            <span className="nx-panel-step-title">{item.title}</span>
            {item.detail ? <span className="nx-muted">{item.detail}</span> : null}
            {item.action}
          </div>
        </li>
      ))}
    </ol>
  );
}
