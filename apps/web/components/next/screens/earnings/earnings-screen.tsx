"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Banknote } from "lucide-react";
import { cadLocale, formatCadFromCents, parseDateOnly } from "@welpco/domain";

import {
  Badge,
  Btn,
  Callout,
  Columns,
  EmptyState,
  ErrorState,
  LinkBtn,
  ListRow,
  ListSection,
  Page,
  PageHeader,
  Section,
  Skeleton,
  Stat,
} from "@/components/next/ui";
import { useWelperEarnings } from "@/lib/hooks/use-payouts";
import { useStripeConnectStatus } from "@/lib/hooks/use-signup";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";

import { EARNING_TONE, PAYOUT_TONE, earningDate, payoutState } from "./helpers";
import { EarningsWeeks } from "./earnings-weeks";
import "./earnings.css";

const PAYOUT_SETUP_HREF = "/dashboard/setup/payout";

/**
 * Earnings: what is on the way, when it lands, what has been paid, and one
 * line per paid job. Read-only; the payout account lives on the payout setup
 * screen.
 */
export function EarningsScreen() {
  const t = useTranslations("next.earnings");
  const tc = useTranslations("next.shell.common");
  const locale = useLocale();
  const categoryName = useCategoryDisplayName();
  const earnings = useWelperEarnings();
  const payout = useStripeConnectStatus(true);

  const summary = earnings.data?.pages[0]?.summary;
  const items = useMemo(
    () => earnings.data?.pages.flatMap((page) => page.items) ?? [],
    [earnings.data],
  );

  const money = (cents: number) => formatCadFromCents(cents, locale);
  const day = (iso: string, long = false) => {
    const date = parseDateOnly(iso);
    if (!date) return "";
    return new Intl.DateTimeFormat(
      cadLocale(locale),
      long
        ? { weekday: "long", month: "long", day: "numeric" }
        : { month: "short", day: "numeric" },
    ).format(date);
  };

  const state = payout.data ? payoutState(payout.data) : null;
  const bank = payout.data?.bankAccount;
  const bankText = !bank?.last4
    ? t("how.bankUnknown")
    : bank.bankName?.trim()
      ? t("how.bankNamed", { bank: bank.bankName.trim(), last4: bank.last4 })
      : t("how.bankEnding", { last4: bank.last4 });

  const main = !summary ? (
    earnings.isError ? (
      <ErrorState
        message={t("loadError")}
        retryLabel={tc("retry")}
        onRetry={() => void earnings.refetch()}
      />
    ) : (
      <div role="status" aria-label={tc("loading")} className="nx-col nx-gap-4">
        <Skeleton height={150} style={{ borderRadius: 16 }} />
        <Skeleton height={92} style={{ borderRadius: 16 }} />
        <Skeleton height={200} style={{ borderRadius: 16 }} />
      </div>
    )
  ) : (
    <>
      <section className="nx-earnings-hero">
        <h2>{t("nextPayout")}</h2>
        <span className="nx-earnings-hero-amount">{money(summary.nextPayoutDate ? summary.nextPayoutCents : summary.upcomingCents)}</span>
        <span className="nx-earnings-hero-note">
          {summary.nextPayoutDate
            ? t("expectedOn", { date: day(summary.nextPayoutDate, true) })
            : t(summary.upcomingCents > 0 ? "datePending" : "nothingOnTheWay")}
        </span>
        {state ? (
          <span className="nx-earnings-readiness">
            {t("how.account")} · {t(`account.${state}.label`)}
            {state === "inReview" ? <span>{t("account.inReview.message")}</span> : null}
          </span>
        ) : null}
      </section>

      {state === "notConnected" || state === "actionNeeded" ? (
        <Callout
          tone="amber"
          action={
            <LinkBtn href={PAYOUT_SETUP_HREF} variant="secondary" size="sm">
              {t(`account.${state}.cta`)}
            </LinkBtn>
          }
        >
          {state === "notConnected" ? t("notConnected") : t("account.actionNeeded.message")}
        </Callout>
      ) : null}
      <div className="nx-earnings-stats">
        <Stat label={t("paidOut")} value={money(summary.paidCents)} />
        {/* The same amount as the next payout above would only repeat it. */}
        {summary.nextPayoutDate && summary.upcomingCents !== summary.nextPayoutCents ? (
          <Stat label={t("onTheWay")} value={money(summary.upcomingCents)} />
        ) : null}
        <Stat label={t("earnedTotal")} value={money(summary.paidCents + summary.upcomingCents)} />
      </div>

      {summary.onHoldCents > 0 ? (
        <Callout tone="cream">{t("onHoldNote", { amount: money(summary.onHoldCents) })}</Callout>
      ) : null}

      <EarningsWeeks items={items} complete={!earnings.hasNextPage} />

      {items.length === 0 ? (
        <EmptyState icon={<Banknote size={28} />} title={t("emptyTitle")}>
          {t("emptyMessage")}
        </EmptyState>
      ) : (
        <ListSection title={t("historyHeader")}>
          <ul className="nx-earnings-list">
            {items.map((item) => {
              const when = earningDate(item);
              const job = item.scheduledDate
                ? t("jobOn", { date: day(item.scheduledDate) })
                : null;
              const payoutLine = when
                ? t(when.kind === "paid" ? "paidOn" : "expectedShort", { date: day(when.date) })
                : null;
              const detail = [job, payoutLine].filter(Boolean).join(" · ");
              // The API sends the English taxonomy label ("Care · Babysitter").
              const title =
                item.offeringLabel
                  ?.split(" · ")
                  .map((part) => categoryName(part.trim()))
                  .join(" · ") || t("serviceFallback");
              return (
                <li key={item.bookingId}>
                  <ListRow
                    href={`/dashboard/bookings/${item.bookingId}`}
                    title={title}
                    detail={detail || undefined}
                    right={
                      <span className="nx-earnings-right">
                        <Badge tone={EARNING_TONE[item.status]}>{t(`status.${item.status}`)}</Badge>
                        <span className="nx-earnings-amount">{money(item.netCents)}</span>
                      </span>
                    }
                  />
                </li>
              );
            })}
          </ul>
        </ListSection>
      )}

      {earnings.hasNextPage ? (
        <Btn
          variant="secondary"
          loading={earnings.isFetchingNextPage}
          onClick={() => void earnings.fetchNextPage()}
          style={{ alignSelf: "center" }}
        >
          {t("showMore")}
        </Btn>
      ) : null}
      {earnings.isFetchNextPageError ? (
        <ErrorState message={tc("loadError")} />
      ) : null}

      <p className="nx-small" style={{ margin: 0 }}>
        {t("scheduleNote")}
      </p>
    </>
  );

  const side = (
    <Section title={t("how.title")}>
      <dl className="nx-earnings-facts">
        <div>
          <dt>{t("how.schedule")}</dt>
          <dd>{t("how.everyMonday")}</dd>
        </div>
        {state === "connected" ? (
          <div>
            <dt>{t("how.bank")}</dt>
            <dd>{bankText}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t("how.account")}</dt>
          <dd>
            {state ? (
              <span className="nx-col nx-gap-1" style={{ alignItems: "flex-start" }}>
                <Badge tone={PAYOUT_TONE[state]}>{t(`account.${state}.label`)}</Badge>
                <span>{t(`account.${state}.message`)}</span>
              </span>
            ) : payout.isError ? (
              t("how.unavailable")
            ) : (
              <Skeleton width={140} height={20} />
            )}
          </dd>
        </div>
      </dl>
      <LinkBtn href={PAYOUT_SETUP_HREF} variant="secondary">
        {state ? t(`account.${state}.cta`) : t("account.connected.cta")}
      </LinkBtn>
    </Section>
  );

  return (
    <Page>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Columns main={main} side={side} />
    </Page>
  );
}
