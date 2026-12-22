"use client";

/**
 * Setup on the home screen of the redesign: a short path with one clear next
 * step, instead of the classic checklist cards. Same data and the same
 * destinations as the classic checklist.
 */

import { errorText } from "@/lib/api/error-text";
import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarDays,
  Camera,
  Check,
  CreditCard,
  Home,
  Mail,
  Map as MapIcon,
  PartyPopper,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { CustomerSetupTaskDto, WelperSetupTaskDto } from "@welpco/types";

import { Btn, Card, ErrorState, LinkBtn, Skeleton, TextLink } from "@/components/next/ui";
import { TurnstileWidget } from "@/components/security/turnstile-widget";
import type { Locale } from "@/i18n/routing";
import { buildCustomerSetupGroupedView } from "@/lib/dashboard/customer-setup-groups";
import { normalizeCustomerSetupChecklist } from "@/lib/dashboard/normalize-customer-setup-checklist";
import { normalizeWelperSetupChecklist } from "@/lib/dashboard/normalize-welper-setup-checklist";
import {
  CUSTOMER_SETUP_TASK_LABEL_KEYS,
  WELPER_SETUP_TASK_LABEL_KEYS,
  customerTaskActionHref,
  welperTaskActionHref,
} from "@/lib/dashboard/setup-checklist-navigation";
import { buildWelperSetupGroupedView } from "@/lib/dashboard/welper-setup-groups";
import { useGuardianConsentStatus } from "@/lib/hooks/use-guardian-consent";
import { useResendVerification } from "@/lib/hooks/use-resend-verification";
import {
  useBackgroundCheckStatus,
  useCustomerSetupChecklist,
  useWelperSetupChecklist,
} from "@/lib/hooks/use-signup";
import { useSyncEmailVerificationSession } from "@/lib/hooks/use-sync-email-verification-session";
import { useDashboardCommonLabels } from "@/lib/i18n/use-dashboard-labels";
import type { BackgroundCheckStatusResponse } from "@/lib/services/background-check-service";

import { HomeGroup } from "./home-parts";
import "./setup.css";

interface PathStep {
  id: string;
  Icon: LucideIcon;
  label: string;
  /** Why the step matters, in a few words. */
  reason: string;
  /** Something already under way, such as "Link sent". */
  status?: string;
  done: boolean;
  href: string;
  cta: string;
}

const WELPER_ICONS: Record<WelperSetupTaskDto["id"], LucideIcon> = {
  emailVerification: Mail,
  optionalProfile: Camera,
  welperServiceArea: MapIcon,
  welperOffering: Tags,
  welperAvailability: CalendarDays,
  welperGuardian: Users,
  welperPayout: Wallet,
  welperBackgroundCheck: ShieldCheck,
};

const CUSTOMER_ICONS: Record<CustomerSetupTaskDto["id"], LucideIcon> = {
  emailVerification: Mail,
  optionalProfile: Home,
  customerPayment: CreditCard,
};

/* ---------- small per-browser flags ---------- */

const FLAG_EVENT = "welpco:setup-flag";

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function subscribeFlags(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(FLAG_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(FLAG_EVENT, onChange);
  };
}

/** A yes/no remembered in this browser; false on the server and while hydrating. */
function useLocalFlag(key: string): [boolean, (on: boolean) => void] {
  const value = useSyncExternalStore(
    subscribeFlags,
    () => readFlag(key),
    () => false,
  );
  const set = useCallback(
    (on: boolean) => {
      try {
        if (on) window.localStorage.setItem(key, "1");
        else window.localStorage.removeItem(key);
      } catch {
        // Private mode: the flag just does not stick.
      }
      window.dispatchEvent(new Event(FLAG_EVENT));
    },
    [key],
  );
  return [value, set];
}

/* ---------- the path card ---------- */

function ProgressRing({ done, total, label }: { done: number; total: number; label: string }) {
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const ratio = total > 0 ? done / total : 0;
  return (
    <span className="nx-setup-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 72 72" aria-hidden>
        <circle className="nx-setup-ring-track" cx="36" cy="36" r={radius} />
        <circle
          className="nx-setup-ring-value"
          cx="36"
          cy="36"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
        />
      </svg>
      <span className="nx-setup-ring-text" aria-hidden>
        {done}/{total}
      </span>
    </span>
  );
}

/** Verify email: go enter the code, or have it sent again. */
function EmailActions({ href, cta }: { href: string; cta: string }) {
  const t = useTranslations("dashboard.setup");
  const common = useDashboardCommonLabels();
  const resend = useResendVerification();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const turnstileEnabled = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const submit = () => {
    setNote(null);
    if (turnstileEnabled && !token) {
      setNote({ text: common.turnstileComplete, error: true });
      return;
    }
    void resend.mutateAsync({ turnstileToken: token ?? undefined }).then(
      (result) => {
        setNote({
          text: result.outcome === "sent" ? t("resendSent") : t("alreadyVerified"),
          error: false,
        });
      },
      (err: unknown) => {
        setResetKey((key) => key + 1);
        setToken(null);
        setNote({ text: errorText(err, t("resendFailed")), error: true });
      },
    );
  };

  return (
    <div className="nx-setup-email">
      <div className="nx-row nx-gap-2">
        <LinkBtn href={href}>{cta}</LinkBtn>
        <Btn variant="secondary" disabled={resend.isPending} onClick={submit}>
          {resend.isPending ? t("resendSending") : t("resendVerification")}
        </Btn>
      </div>
      {turnstileEnabled ? (
        <div className="nx-setup-turnstile">
          <span className="nx-small">{t("turnstileRequiredHint")}</span>
          <TurnstileWidget action="resend_verification" resetKey={resetKey} onToken={setToken} />
        </div>
      ) : null}
      {note ? (
        <p className={note.error ? "nx-setup-note nx-setup-note-error" : "nx-setup-note"} role="status">
          {note.text}
        </p>
      ) : null}
    </div>
  );
}

function SetupPathCard({
  eyebrow,
  title,
  subtitle,
  steps,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  steps: PathStep[];
}) {
  const t = useTranslations("next.home.setup");
  const headingId = useId();
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);

  return (
    <section className="nx-setup" aria-labelledby={headingId}>
      <div className="nx-setup-head">
        <ProgressRing
          done={done}
          total={steps.length}
          label={t("progressAria", { done, total: steps.length })}
        />
        <div className="nx-setup-head-text">
          <span className="nx-setup-eyebrow">{eyebrow}</span>
          <h2 id={headingId} className="nx-setup-title">
            {title}
          </h2>
          <p className="nx-setup-subtitle">{subtitle}</p>
        </div>
      </div>

      <div className="nx-setup-body">
        {next ? (
          <div className="nx-setup-next">
            <span className="nx-setup-icon" aria-hidden>
              <next.Icon size={24} strokeWidth={1.75} />
            </span>
            <div className="nx-setup-next-text">
              <span className="nx-setup-next-eyebrow">{t("next")}</span>
              <h3 className="nx-setup-next-title">{next.label}</h3>
              <span className="nx-muted">{next.reason}</span>
              {next.status ? <span className="nx-setup-pill">{next.status}</span> : null}
            </div>
            {next.id === "emailVerification" ? (
              <EmailActions href={next.href} cta={next.cta} />
            ) : (
              <LinkBtn href={next.href} className="nx-setup-next-cta">
                {next.cta}
              </LinkBtn>
            )}
          </div>
        ) : null}

        <ol className="nx-setup-steps" aria-label={t("path")}>
          {steps.map((step, index) => {
            const current = step === next;
            const bubble = (
              <span className="nx-setup-chip-dot" aria-hidden>
                {step.done ? <Check size={14} strokeWidth={3} /> : index + 1}
              </span>
            );
            if (step.done) {
              return (
                <li key={step.id} className="nx-setup-chip nx-setup-chip-done">
                  {bubble}
                  {step.label}
                  <span className="nx-sr-only">{t("done")}</span>
                </li>
              );
            }
            return (
              <li key={step.id}>
                <Link
                  href={step.href}
                  className={current ? "nx-setup-chip nx-setup-chip-current" : "nx-setup-chip"}
                  aria-current={current ? "step" : undefined}
                >
                  {bubble}
                  {step.label}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function SetupSkeleton({ label }: { label: string }) {
  return (
    <Card as="div" className="nx-setup-skeleton" aria-label={label}>
      <Skeleton width={72} height={72} style={{ borderRadius: 999, flexShrink: 0 }} />
      <span className="nx-col nx-gap-2 nx-grow">
        <Skeleton width={90} height={14} />
        <Skeleton width="55%" height={26} />
        <Skeleton width="75%" height={16} />
      </span>
    </Card>
  );
}

/* ---------- Welper ---------- */

function isBackgroundCheckLinkSent(bg: BackgroundCheckStatusResponse | undefined): boolean {
  if (!bg || bg.paymentStatus !== "paid") return false;
  return (
    bg.certnInviteSentViaEmail === true ||
    bg.certnInviteReady === true ||
    bg.certnStatus === "invited" ||
    bg.certnStatus === "in_progress"
  );
}

/**
 * Welper setup on Today: the go-live path until it is done, a one-time
 * "you're live" moment, then payout and the background check as two cards.
 * Renders nothing once everything is finished.
 */
export function WelperSetup() {
  const t = useTranslations("next.home.setup");
  const tSetup = useTranslations("dashboard.setup");
  const tCommon = useTranslations("next.shell.common");
  const locale = useLocale() as Locale;
  const { data: session } = useSession();
  const isWelper = session?.user?.role === "welper";
  const email = session?.user?.email ?? undefined;
  const flagScope = email ?? "me";

  const { data: raw, isPending, isError, refetch } = useWelperSetupChecklist(isWelper);
  useSyncEmailVerificationSession(isWelper);
  const { data: backgroundCheck } = useBackgroundCheckStatus();
  const { data: guardian } = useGuardianConsentStatus(isWelper);

  const emailVerified = session?.user?.emailVerified === true;
  const grouped = useMemo(() => {
    if (!raw) return undefined;
    return buildWelperSetupGroupedView(normalizeWelperSetupChecklist(raw, emailVerified).setupTasks);
  }, [raw, emailVerified]);

  // Remember that this browser saw setup unfinished, so finishing it can be
  // marked once; someone who has been live for months never sees the card.
  const [sawPending, setSawPending] = useLocalFlag(`welpco:setup-pending:${flagScope}`);
  const [badgeHidden, setBadgeHidden] = useLocalFlag(`welpco:setup-badge-later:${flagScope}`);
  const goLivePending = grouped ? !grouped.sectionAComplete : false;
  useEffect(() => {
    if (goLivePending && !sawPending) setSawPending(true);
  }, [goLivePending, sawPending, setSawPending]);

  if (!isWelper) return null;
  if (!grouped) {
    if (isError) {
      return (
        <ErrorState
          message={tSetup("loadError")}
          retryLabel={tCommon("retry")}
          onRetry={() => {
            void refetch();
          }}
        />
      );
    }
    return isPending ? <SetupSkeleton label={tSetup("loading")} /> : null;
  }

  const linkSent = isBackgroundCheckLinkSent(backgroundCheck);
  const toStep = (task: WelperSetupTaskDto): PathStep => ({
    id: task.id,
    Icon: WELPER_ICONS[task.id],
    label: tSetup(WELPER_SETUP_TASK_LABEL_KEYS[task.id]),
    reason: t(`reasons.${task.id}`),
    status:
      task.id === "welperGuardian" && guardian?.status === "pending"
        ? tSetup("statusGuardianPending")
        : task.id === "welperBackgroundCheck" && linkSent
          ? tSetup("statusLinkSent")
          : undefined,
    done: task.completed,
    href: welperTaskActionHref(task, locale, email),
    cta:
      task.id === "welperBackgroundCheck" && linkSent
        ? t("cta.welperBackgroundCheckContinue")
        : t(`cta.${task.id}`),
  });

  const goLive = grouped.goLive.tasks.map(toStep);
  const remaining = goLive.filter((step) => !step.done).length;
  const payout = grouped.payout?.tasks.find((task) => !task.completed);
  const badge = grouped.trust?.tasks.find((task) => !task.completed);
  const showBadge = !!badge && !badgeHidden;

  return (
    <>
      {goLivePending ? (
        <SetupPathCard
          eyebrow={t("welper.eyebrow")}
          title={
            remaining === goLive.length
              ? t("welper.titleAll")
              : t("welper.title", { count: remaining })
          }
          subtitle={t("welper.subtitle")}
          steps={goLive}
        />
      ) : sawPending ? (
        <section className="nx-home-focus nx-setup-live" aria-label={t("live.eyebrow")}>
          <span className="nx-setup-icon nx-setup-icon-live" aria-hidden>
            <PartyPopper size={24} strokeWidth={1.75} />
          </span>
          <div className="nx-home-focus-text">
            <span className="nx-home-focus-eyebrow">{t("live.eyebrow")}</span>
            <h2 className="nx-home-focus-title">{t("live.title")}</h2>
            <p className="nx-home-focus-detail">{t("live.body")}</p>
          </div>
          <div className="nx-home-focus-actions">
            <LinkBtn href="/dashboard/share">{t("live.share")}</LinkBtn>
            <Btn variant="secondary" onClick={() => setSawPending(false)}>
              {t("live.dismiss")}
            </Btn>
          </div>
        </section>
      ) : null}

      {payout || showBadge ? (
        <HomeGroup title={t("boost.title")}>
          <div className="nx-setup-boosts">
            {payout ? (
              <BoostCard
                step={toStep(payout)}
                title={t("boost.payout.title")}
                body={t("boost.payout.body")}
                pill={t("boost.payout.pill")}
                tone="amber"
              />
            ) : null}
            {badge && showBadge ? (
              <BoostCard
                step={toStep(badge)}
                title={t("boost.badge.title")}
                body={t("boost.badge.body")}
                pill={toStep(badge).status ?? t("boost.badge.pill")}
                tone="green"
                onLater={() => setBadgeHidden(true)}
                laterLabel={t("boost.badge.later")}
              />
            ) : null}
          </div>
        </HomeGroup>
      ) : null}

      {goLivePending ? (
        <p className="nx-setup-guide">
          <TextLink href="/dashboard/guides">{t("guide")}</TextLink>
        </p>
      ) : null}
    </>
  );
}

function BoostCard({
  step,
  title,
  body,
  pill,
  tone,
  onLater,
  laterLabel,
}: {
  step: PathStep;
  title: string;
  body: string;
  pill: string;
  tone: "amber" | "green";
  onLater?: () => void;
  laterLabel?: string;
}) {
  return (
    <Card as="article" className="nx-setup-boost">
      <div className="nx-setup-boost-top">
        <span className="nx-setup-icon" aria-hidden>
          <step.Icon size={22} strokeWidth={1.75} />
        </span>
        <span className={`nx-setup-pill nx-setup-pill-${tone}`}>{pill}</span>
      </div>
      <div className="nx-col" style={{ gap: 4 }}>
        <h3 className="nx-setup-boost-title">{title}</h3>
        <p className="nx-muted" style={{ margin: 0 }}>
          {body}
        </p>
      </div>
      <div className="nx-row nx-gap-2 nx-setup-boost-actions">
        <LinkBtn href={step.href} size="sm">
          {step.cta}
        </LinkBtn>
        {onLater && laterLabel ? (
          <Btn variant="secondary" size="sm" onClick={onLater}>
            {laterLabel}
          </Btn>
        ) : null}
      </div>
    </Card>
  );
}

/* ---------- customer ---------- */

/** Customer setup: verify email, home address, payment method, as one path. */
export function CustomerSetup() {
  const t = useTranslations("next.home.setup");
  const tSetup = useTranslations("dashboard.setup");
  const tCommon = useTranslations("next.shell.common");
  const locale = useLocale() as Locale;
  const { data: session } = useSession();
  const isCustomer = session?.user?.role === "customer";
  const email = session?.user?.email ?? undefined;

  const { data: raw, isPending, isError, refetch } = useCustomerSetupChecklist(isCustomer);
  useSyncEmailVerificationSession(isCustomer);

  const emailVerified = session?.user?.emailVerified === true;
  const grouped = useMemo(() => {
    if (!raw) return undefined;
    return buildCustomerSetupGroupedView(
      normalizeCustomerSetupChecklist(raw, emailVerified).setupTasks,
    );
  }, [raw, emailVerified]);

  if (!isCustomer) return null;
  if (!grouped) {
    if (isError) {
      return (
        <ErrorState
          message={tSetup("loadError")}
          retryLabel={tCommon("retry")}
          onRetry={() => {
            void refetch();
          }}
        />
      );
    }
    return isPending ? <SetupSkeleton label={tSetup("loading")} /> : null;
  }
  if (grouped.allComplete) return null;

  const tasks: CustomerSetupTaskDto[] = [
    ...grouped.account.tasks,
    ...(grouped.bookingPayment?.tasks ?? []),
  ];
  const steps = tasks.map<PathStep>((task) => ({
    id: task.id,
    Icon: CUSTOMER_ICONS[task.id],
    label: tSetup(CUSTOMER_SETUP_TASK_LABEL_KEYS[task.id]),
    reason: t(`customerReasons.${task.id}`),
    done: task.completed,
    href: customerTaskActionHref(task, locale, email),
    cta: t(`customerCta.${task.id}`),
  }));
  const remaining = steps.filter((step) => !step.done).length;

  return (
    <SetupPathCard
      eyebrow={t("customer.eyebrow")}
      title={
        remaining === steps.length
          ? t("customer.titleAll")
          : t("customer.title", { count: remaining })
      }
      subtitle={t("customer.subtitle")}
      steps={steps}
    />
  );
}
