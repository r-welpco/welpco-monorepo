"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { format, type Locale } from "date-fns";
import { CalendarDays, MapPin } from "lucide-react";
import { ActionConfirmDialog } from "@welpco/ui";
import { ApiClientError } from "@/lib/api/client";
import { useAuthStore } from "@/stores/authStore";
import {
  useAcceptBooking,
  useBookings,
  useCancelBooking,
  useDeclineBooking,
} from "@/lib/hooks/use-bookings";
import type { BookingItem, BookingStatus } from "@/lib/services/booking-service";
import {
  useWelperBookingsLabels,
  welperBookingTabLabel,
} from "@/lib/i18n/use-dashboard-labels";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { CustomerPreviewDialog } from "@/components/features/dashboard/customer-preview-dialog";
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
  type Tone,
} from "@/components/next/ui";
import "./bookings.css";

const PAGE_SIZE = 10;

/** Same eight filters, in the same order, as the classic list. */
const FILTERS = [
  "all",
  "pending",
  "accepted",
  "in_progress",
  "completed",
  "cancelled",
  "declined",
  "disputed",
] as const;
type Filter = (typeof FILTERS)[number];

function filterStatus(filter: Filter): BookingStatus | undefined {
  return filter === "all" ? undefined : filter;
}

const STATUS_TONE: Record<string, Tone> = {
  pending: "amber",
  accepted: "green",
  in_progress: "green",
  payment_released: "green",
  completed: "gray",
  cancelled: "gray",
  declined: "gray",
  disputed: "red",
  no_show: "red",
};

type ConfirmKind = "accept" | "decline" | "cancel" | "modify";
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
  return format(date, "PPP", { locale });
}

/** "14:00" or "14:00:00" in the reader's clock style; anything else is shown as received. */
function formatClock(value: string, locale: Locale): string {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return value;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return value;
  return format(new Date(2000, 0, 1, hours, minutes), "p", { locale });
}

function formatAddress(address: Record<string, string> | null | undefined): string | null {
  if (!address) return null;
  return [address.line1, address.city, address.region].filter(Boolean).join(", ") || null;
}

export function BookingsScreen() {
  const { user } = useAuthStore();
  const t = useTranslations("next.bookings");
  const tCommon = useTranslations("next.shell.common");
  const labels = useWelperBookingsLabels();

  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const params = useMemo(
    () => ({ status: filterStatus(filter), page, limit: PAGE_SIZE }),
    [filter, page],
  );
  const { data, isLoading, isError, error, refetch } = useBookings(params);

  const acceptMutation = useAcceptBooking();
  const declineMutation = useDeclineBooking();
  const cancelMutation = useCancelBooking();

  const [mutationError, setMutationError] = useState<string | null>(null);
  // Accepting needs a finished payout account; the BFF answers with a stable code.
  const [payoutRequired, setPayoutRequired] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [preview, setPreview] = useState<{
    customerId: string;
    name: string;
    photoUrl: string | null;
  } | null>(null);

  // Keep the pager in place while the next page loads.
  const [knownTotalPages, setKnownTotalPages] = useState(1);
  if (data && data.totalPages !== knownTotalPages) {
    setKnownTotalPages(data.totalPages);
  }
  const totalPages = data?.totalPages ?? knownTotalPages;

  const isWelper = user?.role === "welper";
  const isCustomer = user?.role === "customer";
  const bookings = data?.data ?? [];

  const filterOptions = useMemo(
    () =>
      FILTERS.map((value) => ({
        value,
        label: welperBookingTabLabel(labels, filterStatus(value)),
      })),
    [labels],
  );

  const changeFilter = useCallback((next: Filter) => {
    setFilter(next);
    setPage(1);
    setKnownTotalPages(1);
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

  const runCancel = (bookingId: string, reason?: string) => {
    cancelMutation.mutate(
      {
        bookingId,
        reason: reason || undefined,
        timezoneOffsetMinutes: -new Date().getTimezoneOffset(),
      },
      {
        onSuccess: () => setPendingConfirm(null),
        onError: (err) => {
          setMutationError(err instanceof Error ? err.message : labels.cancelFailed);
          setPendingConfirm(null);
        },
      },
    );
  };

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
          options={filterOptions}
          value={filter}
          onChange={changeFilter}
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
            {filter === "all" ? labels.emptyAll : labels.emptyFiltered(filter)}
          </EmptyState>
        </Card>
      ) : (
        <Card aria-label={isWelper ? t("titleWelper") : t("listLabel")} className="nx-card-list">
          <ul className="nx-bookings-list">
            {bookings.map((booking) => (
              <BookingRow
                key={booking.id}
                booking={booking}
                isWelper={isWelper}
                isCustomer={isCustomer}
                labels={labels}
                busy={{
                  accept: acceptMutation.isPending,
                  decline: declineMutation.isPending,
                  cancel: cancelMutation.isPending,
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
      )}

      {!isError ? (
        <Pager
          page={page}
          totalPages={totalPages}
          onPage={(next) => setPage(Math.min(Math.max(1, next), totalPages))}
          labels={{
            nav: tCommon("pages"),
            previous: tCommon("previous"),
            next: tCommon("next"),
            status: labels.pageOf(page, totalPages),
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
        <ActionConfirmDialog
          open
          onOpenChange={(open) => !open && !acceptMutation.isPending && closeConfirm()}
          title={labels.confirm.acceptTitle}
          description={labels.confirm.acceptDescription}
          confirmLabel={labels.confirm.acceptConfirm}
          cancelLabel={labels.confirm.acceptCancel}
          variant="primary"
          pending={acceptMutation.isPending}
          onConfirm={() => runAccept(pendingConfirm.bookingId)}
        />
      ) : null}
      {pendingConfirm?.kind === "decline" && isWelper ? (
        <ActionConfirmDialog
          open
          onOpenChange={(open) => !open && !declineMutation.isPending && closeConfirm()}
          title={labels.confirm.declineTitle}
          description={labels.confirm.declineDescription}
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
      {pendingConfirm?.kind === "cancel" ? (
        <ActionConfirmDialog
          open
          onOpenChange={(open) => !open && !cancelMutation.isPending && closeConfirm()}
          title={labels.confirm.cancelTitle}
          description={
            isWelper
              ? labels.confirm.cancelDescription
              : labels.confirm.cancelDescriptionCustomer
          }
          confirmLabel={labels.confirm.cancelConfirm}
          cancelLabel={labels.confirm.cancelCancel}
          variant="danger"
          pending={cancelMutation.isPending}
          reasonField={{
            label: labels.confirm.cancelReasonLabel,
            placeholder: labels.confirm.cancelReasonPlaceholder,
            required: true,
          }}
          onConfirm={(reason) => runCancel(pendingConfirm.bookingId, reason)}
        />
      ) : null}
      {pendingConfirm?.kind === "modify" ? (
        <ActionConfirmDialog
          open
          onOpenChange={(open) => !open && closeConfirm()}
          title={labels.confirm.modifyTitle}
          description={
            isWelper
              ? labels.confirm.modifyDescription
              : labels.confirm.modifyDescriptionCustomer
          }
          confirmLabel={labels.confirm.modifyConfirm}
          cancelLabel={labels.confirm.modifyCancel}
          variant="primary"
          onConfirm={closeConfirm}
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
  onConfirm,
  onPreview,
}: {
  booking: BookingItem;
  isWelper: boolean;
  isCustomer: boolean;
  labels: ReturnType<typeof useWelperBookingsLabels>;
  busy: { accept: boolean; decline: boolean; cancel: boolean };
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
  // A welper who can decline does not also get "Cancel": decline is the right verb while pending.
  const canCancel = actions.includes("cancel") && !canDecline;

  // The API sends the English taxonomy label ("Care · Babysitter").
  const service =
    booking.offeringLabel
      ?.split(" · ")
      .map((part) => categoryName(part.trim()))
      .join(" · ") || t("serviceFallback");

  const time = booking.scheduledStartTime
    ? booking.scheduledEndTime
      ? t("timeRange", {
          start: formatClock(booking.scheduledStartTime, dateLocale),
          end: formatClock(booking.scheduledEndTime, dateLocale),
        })
      : formatClock(booking.scheduledStartTime, dateLocale)
    : null;

  const meta = [
    date ? formatDateSafe(booking.scheduledDate, dateLocale) : t("dateTbd"),
    time,
    booking.durationMinutes != null && booking.durationMinutes > 0
      ? labels.formatDuration(booking.durationMinutes)
      : null,
    booking.totalPrice != null ? labels.formatCurrency(booking.totalPrice) : null,
  ]
    .filter((part): part is string => Boolean(part));

  return (
    <li className="nx-bookings-row">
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
          <CalendarDays size={24} />
        )}
      </div>

      <div className="nx-bookings-body">
        <div className="nx-bookings-title">
          <h2 className="nx-h2" id={titleId}>
            {service}
            {isCustomer && welperName ? ` ${t("withWelper", { name: welperName })}` : null}
          </h2>
          <Badge tone={STATUS_TONE[booking.status] ?? "gray"}>
            {labels.statusLabel(booking.status)}
          </Badge>
        </div>

        {isWelper ? (
          <button
            type="button"
            className="nx-bookings-person"
            aria-label={t("viewCustomer", { name: customerName })}
            onClick={() => onPreview(customerName)}
          >
            <Avatar src={booking.customerPhotoUrl} name={customerName} size={32} tone="cream" />
            <span>{customerName}</span>
          </button>
        ) : null}

        <span className="nx-muted nx-bookings-meta">
          {meta.map((part, index) => (
            <span key={part}>
              {index > 0 ? " · " : null}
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

        {isCustomer && booking.status === "pending" ? (
          <span className="nx-small">{labels.pendingWaitCustomer}</span>
        ) : null}

        {notes ? <p className="nx-muted nx-bookings-notes">{notes}</p> : null}

        <span className="nx-small">
          {t("reference", { ref: booking.id.slice(-8).toUpperCase() })}
          {" · "}
          {labels.created(formatDateSafe(booking.createdAt, dateLocale))}
        </span>
      </div>

      <div className="nx-bookings-actions">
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
        {canDecline ? (
          <Btn
            size="sm"
            variant="danger"
            aria-describedby={titleId}
            disabled={busy.decline}
            onClick={() => onConfirm("decline", booking.id)}
          >
            {labels.decline}
          </Btn>
        ) : null}
        {canCancel ? (
          <>
            <Btn
              size="sm"
              variant="secondary"
              aria-describedby={titleId}
              onClick={() => onConfirm("modify", booking.id)}
            >
              {labels.modifyBooking}
            </Btn>
            <Btn
              size="sm"
              variant="danger"
              aria-describedby={titleId}
              disabled={busy.cancel}
              onClick={() => onConfirm("cancel", booking.id)}
            >
              {labels.cancelBooking}
            </Btn>
          </>
        ) : null}
        <Link
          className="nx-btn nx-btn-secondary nx-btn-sm"
          href={`/dashboard/bookings/${booking.id}`}
          aria-describedby={titleId}
        >
          {labels.viewDetails}
        </Link>
      </div>
    </li>
  );
}
