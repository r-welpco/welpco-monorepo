"use client";

import { formatClockRange, formatDay, formatMoment } from "@/components/next/lib/clock";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { JobContext } from "@/components/next/ui/job-context";
import { PastDate } from "@/components/next/ui/past-date";
import { format, type Locale } from "date-fns";
import { CalendarDays, MapPin, Repeat } from "lucide-react";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { ApiClientError } from "@/lib/api/client";
import { useAuthStore } from "@/stores/authStore";
import {
  useAcceptBooking,
  useBookings,
  useDeclineBooking,
} from "@/lib/hooks/use-bookings";
import type { BookingItem } from "@/lib/services/booking-service";
import { useWelperBookingsLabels } from "@/lib/i18n/use-dashboard-labels";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { CustomerPreviewDialog } from "@/components/next/ui/customer-preview-dialog";
import {
  Avatar,
  Badge,
  Btn,
  Callout,
  Card,
  Chips,
  EmptyState,
  ErrorState,
  LinkBtn,
  ListSkeleton,
  Page,
  PageHeader,
  Pager,
  TextLink,
} from "@/components/next/ui";
import { bookingStatusTone, useBookingStatusText } from "@/components/next/lib/booking-status";
import "./bookings.css";

const PAGE_SIZE = 10;
/** Three plain groups instead of one filter per backend status; the BFF owns which status is in which. */
const GROUPS = ["upcoming", "past", "cancelled"] as const;
type Group = (typeof GROUPS)[number];

type ConfirmKind = "accept" | "decline";
interface PendingConfirm {
  kind: ConfirmKind;
  bookingId: string;
}

/** Date-only strings get a local midnight so they do not slip a day in western time zones. */
function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const date = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateSafe(value: string | null, locale: Locale): string {
  const date = parseDate(value);
  if (!date) return value ?? "—";
  return formatDay(date, locale);
}

/** "14:00" or "14:00:00" in the reader's clock style; anything else is shown as received. */
function formatAddress(address: Record<string, string> | null | undefined): string | null {
  if (!address) return null;
  return [address.line1, address.city, address.region].filter(Boolean).join(", ") || null;
}

export function BookingsScreen() {
  const { user } = useAuthStore();
  const t = useTranslations("next.bookings");
  const tCommon = useTranslations("next.shell.common");
  const labels = useWelperBookingsLabels();

  const [group, setGroup] = useState<Group>("upcoming");
  const [page, setPage] = useState(1);
  // The server filters, sorts and counts the groups; this screen only pages.
  const params = useMemo(() => ({ group, page, limit: PAGE_SIZE }), [group, page]);
  const { data, isLoading, isError, error, refetch } = useBookings(params, {
    keepPrevious: true,
  });

  const acceptMutation = useAcceptBooking();
  const declineMutation = useDeclineBooking();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  // Accepting needs a finished payout account; the BFF answers with a stable code.
  const [payoutRequired, setPayoutRequired] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [preview, setPreview] = useState<{
    customerId: string;
    name: string;
    photoUrl: string | null;
  } | null>(null);

  const isWelper = user?.role === "welper";
  const isCustomer = user?.role === "customer";

  const bookings = data?.data ?? [];
  const counts = data?.groupCounts;
  const selectedRequest = bookings.find((item) => item.id === pendingConfirm?.bookingId);
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const currentPage = Math.min(page, totalPages);
  // A booking leaving the group can empty the last page; step back to a real one.
  if (data && !isLoading && page > totalPages) setPage(totalPages);

  const groupOptions = useMemo(
    () =>
      GROUPS.map((value) => ({
        value,
        label: counts
          ? t("groupCount", { label: t(`groups.${value}`), count: counts[value] })
          : t(`groups.${value}`),
      })),
    [counts, t],
  );

  const changeGroup = useCallback((next: Group) => {
    setGroup(next);
    setPage(1);
  }, []);

  const openConfirm = useCallback((kind: ConfirmKind, bookingId: string) => {
    setMutationError(null);
    setPendingConfirm({ kind, bookingId });
  }, []);
  const closeConfirm = useCallback(() => setPendingConfirm(null), []);

  const runAccept = (bookingId: string) => {
    setPayoutRequired(false);
    acceptMutation.mutate(bookingId, {
      onSuccess: () => setPendingConfirm(null),
      onError: (err) => {
        if (err instanceof ApiClientError && err.code === "PAYOUT_ACCOUNT_REQUIRED") {
          setPayoutRequired(true);
        } else {
          setMutationError(err instanceof Error ? err.message : labels.acceptFailed);
        }
        setPendingConfirm(null);
      },
    });
  };

  const runDecline = (bookingId: string, reason?: string) => {
    declineMutation.mutate(
      { bookingId, reason: reason || undefined },
      {
        onSuccess: () => setPendingConfirm(null),
        onError: (err) => {
          setMutationError(err instanceof Error ? err.message : labels.declineFailed);
          setPendingConfirm(null);
        },
      },
    );
  };

  // The panel beside the list on wide screens shows this one; the first by default.
  const selected = bookings.find((booking) => booking.id === selectedId) ?? bookings[0] ?? null;

  if (!user) {
    return (
      <Page>
        <p className="nx-muted" style={{ textAlign: "center", padding: "120px 0" }}>
          {labels.signInRequired}
        </p>
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        title={isWelper ? t("titleWelper") : labels.title}
        subtitle={isCustomer ? labels.subtitleCustomer : labels.subtitle}
        actions={
          isCustomer ? <LinkBtn href="/dashboard/search">{t("findWelper")}</LinkBtn> : undefined
        }
      />

      <div className="nx-bookings-filters">
        <Chips
          label={t("filtersLabel")}
          options={groupOptions}
          value={group}
          onChange={changeGroup}
        />
      </div>

      {payoutRequired ? (
        <Callout
          tone="amber"
          role="alert"
          action={
            <LinkBtn href="/dashboard/profile?tab=payout" size="sm">
              {labels.payoutRequiredCta}
            </LinkBtn>
          }
        >
          {labels.payoutRequired}
        </Callout>
      ) : null}

      {mutationError ? (
        <Callout tone="red" role="alert">
          {mutationError}
        </Callout>
      ) : null}

      {isError ? (
        <ErrorState
          message={
            <>
              <span className="nx-strong">{labels.loadFailed}</span>{" "}
              {error instanceof Error ? error.message : labels.genericError}
            </>
          }
          retryLabel={tCommon("retry")}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <Card as="div" className="nx-card-list">
          <ListSkeleton rows={4} label={tCommon("loading")} />
        </Card>
      ) : bookings.length === 0 ? (
        <Card as="div">
          <EmptyState
            icon={<CalendarDays size={40} />}
            title={labels.emptyTitle}
            action={
              isCustomer ? (
                <LinkBtn href="/dashboard/search">{labels.browseServices}</LinkBtn>
              ) : undefined
            }
          >
            {t(`empty.${group}`)}
          </EmptyState>
        </Card>
      ) : (
        <div className="nx-bookings-split">
          <Card aria-label={isWelper ? t("titleWelper") : t("listLabel")} className="nx-card-list">
            <ul className="nx-bookings-list" data-role={isWelper ? "welper" : "customer"}>
              {bookings.map((booking) => (
                <BookingRow
                  key={booking.id}
                  booking={booking}
                  isWelper={isWelper}
                  isCustomer={isCustomer}
                  labels={labels}
                  selected={booking.id === selected?.id}
                  onSelect={() => setSelectedId(booking.id)}
                  busy={{
                    accept: acceptMutation.isPending,
                    decline: declineMutation.isPending,
                  }}
                  onConfirm={openConfirm}
                  onPreview={(name) =>
                    setPreview({
                      customerId: booking.customerId,
                      name,
                      photoUrl: booking.customerPhotoUrl ?? null,
                    })
                  }
                />
              ))}
            </ul>
          </Card>
          {selected ? (
            <BookingPreview booking={selected} isWelper={isWelper} labels={labels} />
          ) : null}
        </div>
      )}

      {!isError && totalPages > 1 ? (
        <Pager
          page={currentPage}
          totalPages={totalPages}
          onPage={(next) => setPage(Math.min(Math.max(1, next), totalPages))}
          labels={{
            nav: tCommon("pages"),
            previous: tCommon("previous"),
            next: tCommon("next"),
            status: labels.pageOf(currentPage, totalPages),
          }}
        />
      ) : null}

      {isCustomer ? (
        <p className="nx-muted nx-bookings-foot">
          <span>{t("reportsPrompt")}</span>
          <TextLink href="/dashboard/disputes">{t("reportsLink")}</TextLink>
        </p>
      ) : null}
      {isWelper && bookings.length > 0 ? (
        <p className="nx-muted nx-bookings-foot">{t("customerHint")}</p>
      ) : null}

      {pendingConfirm?.kind === "accept" && isWelper ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && !acceptMutation.isPending && closeConfirm()}
          title={labels.confirm.acceptTitle}
          description={
            <>
              <JobContext booking={selectedRequest} welper />
              {labels.confirm.acceptDescription}
            </>
          }
          confirmLabel={labels.confirm.acceptConfirm}
          cancelLabel={labels.confirm.acceptCancel}
          variant="primary"
          pending={acceptMutation.isPending}
          onConfirm={() => runAccept(pendingConfirm.bookingId)}
        />
      ) : null}
      {pendingConfirm?.kind === "decline" && isWelper ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && !declineMutation.isPending && closeConfirm()}
          title={labels.confirm.declineTitle}
          description={
            <>
              <JobContext booking={selectedRequest} welper />
              {labels.confirm.declineDescription}
            </>
          }
          confirmLabel={labels.confirm.declineConfirm}
          cancelLabel={labels.confirm.declineCancel}
          variant="danger"
          pending={declineMutation.isPending}
          reasonField={{
            label: labels.confirm.declineReasonLabel,
            placeholder: labels.confirm.declineReasonPlaceholder,
          }}
          onConfirm={(reason) => runDecline(pendingConfirm.bookingId, reason)}
        />
      ) : null}
      {isWelper ? (
        <CustomerPreviewDialog
          customerId={preview?.customerId ?? null}
          open={preview !== null}
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
          fallbackName={preview?.name}
          fallbackPhotoUrl={preview?.photoUrl}
        />
      ) : null}
    </Page>
  );
}

function BookingRow({
  booking,
  isWelper,
  isCustomer,
  labels,
  busy,
  selected,
  onSelect,
  onConfirm,
  onPreview,
}: {
  booking: BookingItem;
  isWelper: boolean;
  isCustomer: boolean;
  selected: boolean;
  onSelect: () => void;
  labels: ReturnType<typeof useWelperBookingsLabels>;
  busy: { accept: boolean; decline: boolean };
  onConfirm: (kind: ConfirmKind, bookingId: string) => void;
  onPreview: (customerName: string) => void;
}) {
  const t = useTranslations("next.bookings");
  const dateLocale = useDateFnsLocale();
  const categoryName = useCategoryDisplayName();

  const titleId = `nx-booking-${booking.id}`;
  const date = parseDate(booking.scheduledDate);
  const customerName = booking.customerFirstName?.trim() || labels.customerFallback;
  const welperName = booking.welperDisplayName?.trim() || null;
  const address = formatAddress(booking.address);
  const notes = booking.notes?.trim();
  const actions = booking.availableActions ?? [];
  const canDecline = isWelper && actions.includes("decline");
  const canAccept = isWelper && actions.includes("accept");
  const statusText = useBookingStatusText();

  // The API sends the English taxonomy label ("Care · Babysitter").
  const service =
    booking.offeringLabel
      ?.split(" · ")
      .map((part) => categoryName(part.trim()))
      .join(" · ") || t("serviceFallback");

  const time = formatClockRange(booking.scheduledStartTime, booking.scheduledEndTime, dateLocale);

  const when = [
    time,
    booking.durationMinutes != null && booking.durationMinutes > 0
      ? labels.formatDuration(booking.durationMinutes)
      : null,
  ].filter((part): part is string => Boolean(part));
  // A Welper sees what they take home once the receipt is in; before that, the booking total.
  const earned =
    isWelper && typeof booking.welperEarningsCents === "number" ? booking.welperEarningsCents / 100 : null;
  // Before the receipt: the booked hours at the booked rate, as their share.
  const estimated =
    isWelper && earned == null && typeof booking.welperEstimatedEarningsCents === "number"
      ? booking.welperEstimatedEarningsCents / 100
      : null;
  const amount = earned ?? estimated ?? booking.totalPrice;

  return (
    <li
      className="nx-bookings-row"
      data-selected={selected ? "true" : undefined}
      onClick={onSelect}
      onFocus={onSelect}
    >
      <div className="nx-bookings-date" aria-hidden>
        {date ? (
          <>
            <span className="nx-bookings-date-month">
              {format(date, "LLL", { locale: dateLocale }).replace(/\.$/, "")}
            </span>
            <span className="nx-bookings-date-day">{format(date, "d")}</span>
            {date.getFullYear() !== new Date().getFullYear() ? (
              <span className="nx-bookings-date-year">{format(date, "yyyy")}</span>
            ) : null}
          </>
        ) : (
          <CalendarDays size={22} />
        )}
      </div>

      <div className="nx-bookings-body">
        <div className="nx-bookings-title">
          <h2 className="nx-h2" id={titleId}>
            {service}
            {isCustomer && welperName ? ` ${t("withWelper", { name: welperName })}` : null}
          </h2>
          <Badge tone={bookingStatusTone(booking.status)}>
            {statusText(booking.status, isWelper)}
          </Badge>
          {booking.status === "pending" || booking.status === "accepted" ? (
            <PastDate value={booking.scheduledDate} />
          ) : null}
          {booking.seriesId ? (
            <span className="nx-bookings-repeats">
              <Repeat size={14} aria-hidden="true" />
              {t("repeats")}
            </span>
          ) : null}
        </div>

        {isWelper ? (
          <button
            type="button"
            className="nx-bookings-person"
            aria-label={t("viewCustomer", { name: customerName })}
            onClick={() => onPreview(customerName)}
          >
            <Avatar src={booking.customerPhotoUrl} name={customerName} size={24} tone="cream" />
            <span>{customerName}</span>
          </button>
        ) : null}
      </div>

      <div className="nx-bookings-when">
        <span className="nx-bookings-meta">
          <span className="nx-sr">{date ? formatDateSafe(booking.scheduledDate, dateLocale) : t("dateTbd")}</span>
          {date ? (
            <span className="nx-bookings-nowrap nx-bookings-weekday" aria-hidden>
              {format(date, "EEEE", { locale: dateLocale })}
            </span>
          ) : (
            <span className="nx-bookings-nowrap" aria-hidden>
              {t("dateTbd")}
            </span>
          )}
          {when.map((part) => (
            <span key={part}>
              {" · "}
              <span className="nx-bookings-nowrap">{part}</span>
            </span>
          ))}
        </span>

        {address ? (
          <span className="nx-muted nx-bookings-address">
            <MapPin size={15} aria-hidden />
            <span>{address}</span>
          </span>
        ) : null}

        {notes ? (
          <p className="nx-muted nx-bookings-notes" title={notes}>
            {notes}
          </p>
        ) : null}
      </div>

      {amount != null ? (
        <div className="nx-bookings-amount">
          <span className="nx-bookings-amount-value">{labels.formatCurrency(amount)}</span>
          <span className="nx-small">{earned != null ? t("youEarn") : estimated != null ? t("estEarn") : t("total")}</span>
        </div>
      ) : (
        <span className="nx-bookings-amount" aria-hidden />
      )}

      <div className="nx-bookings-actions">
        <Link
          className="nx-btn nx-btn-secondary nx-btn-sm"
          href={`/dashboard/bookings/${booking.id}`}
          aria-describedby={titleId}
        >
          {labels.viewDetails}
        </Link>
        {canDecline ? (
          <Btn
            size="sm"
            variant="secondary"
            aria-describedby={titleId}
            disabled={busy.decline}
            onClick={() => onConfirm("decline", booking.id)}
          >
            {labels.decline}
          </Btn>
        ) : null}
        {canAccept ? (
          <Btn
            size="sm"
            aria-describedby={titleId}
            disabled={busy.accept}
            onClick={() => onConfirm("accept", booking.id)}
          >
            {labels.accept}
          </Btn>
        ) : null}
      </div>
    </li>
  );
}

/** Wide screens only: the chosen booking in full, beside the list. */
function BookingPreview({
  booking,
  isWelper,
  labels,
}: {
  booking: BookingItem;
  isWelper: boolean;
  labels: ReturnType<typeof useWelperBookingsLabels>;
}) {
  const t = useTranslations("next.bookings");
  const dateLocale = useDateFnsLocale();
  const categoryName = useCategoryDisplayName();
  const statusText = useBookingStatusText();

  const service =
    booking.offeringLabel
      ?.split(" · ")
      .map((part) => categoryName(part.trim()))
      .join(" · ") || t("serviceFallback");
  const person = isWelper
    ? booking.customerFirstName?.trim() || labels.customerFallback
    : booking.welperDisplayName?.trim() || null;
  const photo = isWelper ? booking.customerPhotoUrl : null;
  const date = parseDate(booking.scheduledDate);
  const time = formatClockRange(booking.scheduledStartTime, booking.scheduledEndTime, dateLocale);
  const address = formatAddress(booking.address);
  const notes = booking.notes?.trim();
  const earned =
    isWelper && typeof booking.welperEarningsCents === "number" ? booking.welperEarningsCents / 100 : null;
  const estimated =
    isWelper && earned == null && typeof booking.welperEstimatedEarningsCents === "number"
      ? booking.welperEstimatedEarningsCents / 100
      : null;
  const amount = earned ?? estimated ?? booking.totalPrice;
  const seenAt =
    !isWelper && booking.status === "pending" ? formatMoment(booking.welperSeenAt, dateLocale) : null;

  return (
    <aside className="nx-card nx-bookings-preview" aria-label={t("preview.label")}>
      <div className="nx-bookings-preview-head">
        <Badge tone={bookingStatusTone(booking.status)}>{statusText(booking.status, isWelper)}</Badge>
        <h2 className="nx-h2">{service}</h2>
        {booking.seriesId ? (
          <span className="nx-bookings-repeats">
            <Repeat size={14} aria-hidden="true" />
            {t("repeats")}
          </span>
        ) : null}
        {seenAt ? <span className="nx-small nx-bookings-preview-seen">{t("preview.seen", { when: seenAt })}</span> : null}
        {person ? (
          <span className="nx-bookings-preview-person">
            <Avatar src={photo} name={person} size={32} tone="cream" />
            <span>{person}</span>
          </span>
        ) : null}
      </div>

      <dl className="nx-bookings-preview-facts">
        <div>
          <dt>{t("preview.when")}</dt>
          <dd>
            {date ? formatDateSafe(booking.scheduledDate, dateLocale) : t("dateTbd")}
            {time ? <span className="nx-muted"> · {time}</span> : null}
            {booking.durationMinutes != null && booking.durationMinutes > 0 ? (
              <span className="nx-muted"> · {labels.formatDuration(booking.durationMinutes)}</span>
            ) : null}
          </dd>
        </div>
        {address ? (
          <div>
            <dt>{t("preview.where")}</dt>
            <dd>{address}</dd>
          </div>
        ) : null}
        {notes ? (
          <div>
            <dt>{t("preview.notes")}</dt>
            <dd className="nx-bookings-preview-notes">{notes}</dd>
          </div>
        ) : null}
        {amount != null ? (
          <div>
            <dt>{earned != null ? t("youEarn") : estimated != null ? t("estEarn") : t("total")}</dt>
            <dd className="nx-bookings-preview-amount">{labels.formatCurrency(amount)}</dd>
          </div>
        ) : null}
      </dl>

      <LinkBtn href={`/dashboard/bookings/${booking.id}`} block>
        {t("preview.open")}
      </LinkBtn>
    </aside>
  );
}
