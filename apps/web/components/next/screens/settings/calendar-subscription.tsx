"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, ShieldCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import "@/lib/api/client";
import { calendarSubscription, calendarProviders, type CalendarProvider, type CalendarSubscription } from "@welpco/api-client/services/calendar-service";
import { formatMoment } from "@/components/next/lib/clock";
import { BackLink, Btn, Callout, Chips, Input, Page, PageHeader, Section } from "@/components/next/ui";

const origin = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

export default function CalendarSubscription() {
  const t = useTranslations("next.settings.subscription");
  const [data, setData] = useState<CalendarSubscription>();
  const link = data?.link;
  const [provider, setProvider] = useState<CalendarProvider>("google");
  const lastRequest = formatMoment(data?.lastRequestedAt, useLocale());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"confirm" | "copied" | "copyFailed" | "revoked" | "failed" | null>(null);

  useEffect(() => {
    let active = true;
    calendarSubscription(origin).then(value => { if (active) setData(value); }, () => { if (active) setNotice("failed"); });
    return () => { active = false; };
  }, []);

  async function update(action: "get" | "enable" | "revoke") {
    setBusy(true);
    try {
      setData(await calendarSubscription(origin, action));
      setNotice(action === "revoke" ? "revoked" : null);
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setNotice("copied");
    } catch {
      setNotice("copyFailed");
    }
  }

  return (
    <Page maxWidth={700}>
      <BackLink href="/dashboard/settings">{t("back")}</BackLink>
      <PageHeader title={t("title")} subtitle={t("intro")} />
      <Section gap={18}>
        {notice === "failed" ? (
          <Callout tone="red" role="alert" action={<Btn size="sm" loading={busy} onClick={() => void update("get")}>{t("retry")}</Btn>}>
            {t("failed")}
          </Callout>
        ) : !data ? <span role="status">{t("loading")}</span> : (
          <>
            {link && notice !== "confirm" && (
              <>
                <h2 className="nx-h2">{t("choose")}</h2>
                <Chips<CalendarProvider> label={t("choose")} options={calendarProviders} value={provider} onChange={setProvider} />
                <span aria-live="polite">{t(provider)}</span>
                <span className="nx-small nx-muted">{t("reconnect")}</span>
              </>
            )}
            <div className="nx-subscription-privacy">
              <ShieldCheck size={22} aria-hidden />
              <span>{t("privacy")}</span>
            </div>
            {notice === "revoked" && <span role="status">{t("revoked")}</span>}
            {notice === "copyFailed" && (
              <>
                <span role="alert">{t("copyFailed")}</span>
                <Input aria-label={t("copy")} readOnly value={link ?? ""} onFocus={e => e.target.select()} />
              </>
            )}
            {notice === "confirm" && <Callout tone="amber" role="alert">{t("confirm")}</Callout>}
            <div className="nx-row nx-gap-2">
              {!link ? (
                <Btn loading={busy} onClick={() => void update("enable")}><Link2 size={18} aria-hidden />{t("create")}</Btn>
              ) : notice === "confirm" ? (
                <>
                  <Btn variant="secondary" disabled={busy} onClick={() => setNotice(null)}>{t("cancel")}</Btn>
                  <Btn variant="danger-solid" loading={busy} onClick={() => void update("revoke")}>{t("stop")}</Btn>
                </>
              ) : (
                <>
                  <Btn disabled={busy} onClick={() => void copy()}>
                    {notice === "copied" ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
                    <span aria-live="polite">{t(notice === "copied" ? "copied" : "copy")}</span>
                  </Btn>
                  <Btn variant="secondary" disabled={busy} onClick={() => setNotice("confirm")}>{t("stop")}</Btn>
                </>
              )}
            </div>
            {link && notice !== "confirm" && (
              <Callout
                tone={lastRequest ? "green" : "gray"}
                role="status"
                title={lastRequest ? t("last", { time: lastRequest }) : t("waiting")}
                action={<Btn variant="secondary" size="sm" loading={busy} onClick={() => void update("get")}>{t("check")}</Btn>}
              >
                {lastRequest ? t("requestedHelp") : t("waitingHelp")}
              </Callout>
            )}
          </>
        )}
      </Section>
    </Page>
  );
}
