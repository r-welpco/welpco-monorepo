"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { GuideReader } from "@/components/features/guides/guide-reader";
import { Chips, Page, PageHeader } from "@/components/next/ui";
import type { Locale } from "@/i18n/routing";
import { getGuideDocument } from "@/lib/guides/get-guide-document";
import type { GuideKind } from "@/lib/guides/types";
import { useAuthStore } from "@/stores/authStore";
import "./guides.css";

function isLocale(value: string): value is Locale {
  return value === "en" || value === "fr";
}

/**
 * The reader's "Back to top" link scrolls the window, but the dashboard scrolls
 * inside the page body, so the link would do nothing. Bring the top of the
 * page into view instead, whichever element is the scroller.
 */
function handleBackToTop(event: MouseEvent<HTMLDivElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element) || !event.target.closest('a[href="#top"]')) return;
  event.preventDefault();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  event.currentTarget
    .closest('[data-ui="next"]')
    ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  document.getElementById("nx-main")?.focus({ preventScroll: true });
}

export function GuidesScreen() {
  const t = useTranslations("dashboard.guides");
  const rawLocale = useLocale();
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en";

  const { user } = useAuthStore();
  // Welpers land on the welper guide, everyone else on the customer guide.
  // Both stay readable by either role; the chips override the default.
  const defaultKind: GuideKind = user?.role === "welper" ? "welper" : "customer";
  const [selectedKind, setSelectedKind] = useState<GuideKind | null>(null);
  const activeKind = selectedKind ?? defaultKind;

  const guide = useMemo(() => getGuideDocument(activeKind, locale), [activeKind, locale]);

  // The reader writes `#section` into the address bar as you move around.
  // Honour such a link on arrival: the browser's own anchor jump does not
  // reach the section because the dashboard scrolls inside the page body.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <Page maxWidth={1120}>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <Chips<GuideKind>
        label={t("audienceAria")}
        value={activeKind}
        onChange={setSelectedKind}
        options={[
          { value: "customer", label: t("audience.customer") },
          { value: "welper", label: t("audience.welper") },
        ]}
      />

      {/* The reader is shared with the classic dashboard; the wrapper only
          tones its contents links and makes "Back to top" work in this shell. */}
      <div className="nx-guides-reader" onClick={handleBackToTop}>
        <GuideReader
          key={`${activeKind}-${locale}`}
          document={guide}
          labels={{
            onThisPage: t("onThisPage"),
            contents: t("contents"),
            backToTop: t("backToTop"),
          }}
        />
      </div>
    </Page>
  );
}
