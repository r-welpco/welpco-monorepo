"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { AlertTriangle, ArrowRight, ArrowUp, ChevronDown, Lightbulb, Mail } from "lucide-react";

import { LinkBtn } from "@/components/next/ui";
import {
  toOverviewNavItems,
  toSectionNavItems,
  type GuideBlock,
  type GuideDocument,
  type GuideSection,
} from "@/lib/guides/types";

/** Clears the sticky header when a section is scrolled to or counted as current. */
const SCROLL_OFFSET_PX = 96;
const SUPPORT_ANCHOR_ID = "support";

/**
 * Guides are written once for the public site and the dashboard. Links with a
 * dashboard equivalent are remapped so a button never sends a signed-in user
 * out of the dashboard.
 */
const IN_APP_HREF: Record<string, string> = {
  "/search": "/dashboard/search",
  "/marketplace": "/dashboard/marketplace",
  "/bookings": "/dashboard/bookings",
  "/messages": "/dashboard/messages",
  "/profile": "/dashboard/profile",
  "/settings": "/dashboard/settings",
};

function toInAppHref(href: string): string {
  const [path, query] = href.split("?");
  const mapped = IN_APP_HREF[path ?? href];
  if (!mapped) return href;
  return query ? `${mapped}?${query}` : mapped;
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function isPlainClick(event: MouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

export interface GuideReaderLabels {
  onThisPage: string;
  contents: string;
  backToTop: string;
}

interface NavItem {
  id: string;
  numeral: string | null;
  label: string;
}

export function GuideReader({ document: guide, labels }: { document: GuideDocument; labels: GuideReaderLabels }) {
  const navItems = useMemo<NavItem[]>(
    () => [...toSectionNavItems(guide), { id: SUPPORT_ANCHOR_ID, numeral: null, label: guide.support.title }],
    [guide],
  );
  const overviewItems = useMemo(() => toOverviewNavItems(guide), [guide]);

  const [activeId, setActiveId] = useState(guide.sections[0]?.id ?? "");
  const contentsRef = useRef<HTMLDetailsElement>(null);

  // Highlight the first section inside the reading band.
  useEffect(() => {
    const ids = navItems.map((item) => item.id);
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const current = ids.find((id) => visible.has(id));
        if (current) setActiveId(current);
      },
      { rootMargin: `-${SCROLL_OFFSET_PX}px 0px -55% 0px`, threshold: 0 },
    );
    for (const id of ids) {
      const el = window.document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [navItems]);

  const jumpTo = (event: MouseEvent, id: string) => {
    if (!isPlainClick(event)) return;
    const el = window.document.getElementById(id);
    if (!el) return;
    event.preventDefault();
    if (contentsRef.current) contentsRef.current.open = false;
    el.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    el.focus({ preventScroll: true });
    window.history.replaceState(null, "", `#${id}`);
    setActiveId(id);
  };

  // The dashboard scrolls inside the page body, so bring the top of the
  // dashboard into view instead of scrolling the window.
  const backToTop = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    event.currentTarget.closest('[data-ui="next"]')?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    window.document.getElementById("nx-main")?.focus({ preventScroll: true });
  };

  const activeItem = navItems.find((item) => item.id === activeId);

  const navLinks = (
    <ol className="nx-guide-nav">
      {navItems.map((item) => {
        const active = item.id === activeId;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              className="nx-guide-nav-link"
              aria-current={active ? "true" : undefined}
              onClick={(event) => jumpTo(event, item.id)}
            >
              <span className="nx-guide-num" aria-hidden={item.numeral ? undefined : true}>
                {item.numeral ?? <Mail size={14} aria-hidden />}
              </span>
              <span>{item.label}</span>
            </a>
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className="nx-guide">
      <nav className="nx-guide-rail" aria-label={labels.onThisPage}>
        <span className="nx-guide-kicker">{labels.onThisPage}</span>
        {navLinks}
      </nav>

      <details ref={contentsRef} className="nx-guide-contents">
        <summary>
          <span className="nx-guide-contents-text">
            <span className="nx-guide-kicker">{labels.contents}</span>
            {activeItem ? <span className="nx-strong">{activeItem.label}</span> : null}
          </span>
          <ChevronDown size={20} aria-hidden />
        </summary>
        <nav aria-label={labels.contents}>{navLinks}</nav>
      </details>

      <article className="nx-guide-main">
        <header className="nx-guide-hero">
          <span className="nx-guide-eyebrow">{guide.hero.eyebrow}</span>
          <h2 className="nx-guide-title">{guide.hero.title}</h2>
          {guide.hero.subtitle ? <p className="nx-guide-subtitle">{guide.hero.subtitle}</p> : null}
          {guide.overview.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </header>

        {overviewItems.length > 0 ? (
          <section className="nx-guide-overview" aria-label={guide.overview.tocLead || labels.contents}>
            {guide.overview.tocLead ? <p className="nx-strong">{guide.overview.tocLead}</p> : null}
            <ul className="nx-guide-jumps">
              {overviewItems.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="nx-guide-jump" onClick={(event) => jumpTo(event, item.id)}>
                    <span className="nx-guide-num">{item.numeral}</span>
                    <span className="nx-guide-jump-label">{item.label}</span>
                    <ArrowRight size={18} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {guide.sections.map((section) => (
          <SectionCard key={section.id} section={section} />
        ))}

        <section id={SUPPORT_ANCHOR_ID} tabIndex={-1} className="nx-guide-section nx-guide-support">
          <div className="nx-guide-section-head">
            <span className="nx-guide-num" data-size="lg" aria-hidden>
              <Mail size={20} />
            </span>
            <h2 className="nx-guide-h">{guide.support.title}</h2>
          </div>
          <p>{guide.support.text}</p>
          <a href={`mailto:${guide.support.email}`} className="nx-btn nx-btn-tint nx-guide-mail">
            <Mail size={18} aria-hidden />
            {guide.support.email}
          </a>
          {guide.support.closing.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p className="nx-strong">{guide.support.signature}</p>
        </section>

        <a href="#top" className="nx-guide-top" onClick={backToTop}>
          <ArrowUp size={16} aria-hidden />
          {labels.backToTop}
        </a>
      </article>
    </div>
  );
}

function SectionCard({ section }: { section: GuideSection }) {
  return (
    <section id={section.id} tabIndex={-1} className="nx-guide-section">
      <div className="nx-guide-section-head">
        <span className="nx-guide-num" data-size="lg">
          {section.numeral}
        </span>
        <h2 className="nx-guide-h">{section.title}</h2>
      </div>
      {section.blocks.map((block, index) => (
        <BlockView key={`${section.id}-${index}`} block={block} />
      ))}
    </section>
  );
}

function BlockView({ block }: { block: GuideBlock }) {
  if (block.type === "paragraph") return <p>{block.text}</p>;

  if (block.type === "list") {
    const ListTag = block.ordered ? "ol" : "ul";
    return (
      <ListTag className="nx-guide-list" data-ordered={block.ordered || undefined}>
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ListTag>
    );
  }

  if (block.type === "callout") {
    // A tip is friendly guidance; "important" is a consequence not to miss.
    const tip = block.variant === "tip";
    return (
      <p className="nx-guide-callout" data-variant={block.variant}>
        {tip ? <Lightbulb size={18} aria-hidden /> : <AlertTriangle size={18} aria-hidden />}
        <span>{block.text}</span>
      </p>
    );
  }

  const href = toInAppHref(block.href);
  if (/^(https?:|mailto:|tel:)/.test(href)) {
    return (
      <a href={href} className="nx-btn nx-btn-primary nx-guide-cta">
        {block.label}
        <ArrowRight size={18} aria-hidden />
      </a>
    );
  }
  return (
    <LinkBtn href={href} className="nx-guide-cta">
      {block.label}
      <ArrowRight size={18} aria-hidden />
    </LinkBtn>
  );
}
