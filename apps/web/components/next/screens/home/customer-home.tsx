"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { format } from "date-fns";

import {
  Avatar,
  Btn,
  Card,
  Columns,
  ErrorState,
  LinkBtn,
  Skeleton,
  TextLink,
} from "@/components/next/ui";
import { CustomerSetupChecklist } from "@/components/features/dashboard/customer-setup-checklist";
import { useDiscoveryCategories } from "@/lib/hooks/use-service-discovery";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import type { BookingItem } from "@/lib/services/booking-service";
import type { FavoriteWelper } from "@/types";

import {
  BookingRow,
  FocusCard,
  HomeGroup,
  HomeNotifications,
  HomeRows,
  NumbersSection,
  byScheduledAsc,
  formatBookingAddress,
  formatLongDate,
  formatWeekday,
  formatTimeRange,
  isScheduledToday,
  parseScheduledDate,
  relativeFromNow,
  scheduledStart,
  useServiceLabel,
  type HomeBookingsState,
  type HomeNumbers,
} from "./home-parts";
import { NearbyWelpers } from "./nearby-welpers";

const VISIBLE_UPCOMING = 3;
const VISIBLE_FAVORITES = 3;
const VISIBLE_CATEGORIES = 6;

/** Statuses that can still happen; finished or called-off bookings are not "coming up". */
const UPCOMING_STATUSES = new Set(["pending", "accepted", "in_progress"]);

interface CustomerQuickActionLabels {
  title: string;
  findWelper: string;
  viewBookings: string;
  openMessages: string;
}

export function CustomerHome({
  showChecklist,
  hideExtras,
  bookings,
  numbers,
  quickActions,
  favorites,
  nearby,
}: {
  showChecklist: boolean;
  /** Required setup is not done: show only the checklist, as the classic home does. */
  hideExtras: boolean;
  bookings: HomeBookingsState;
  numbers: HomeNumbers;
  quickActions: CustomerQuickActionLabels;
  favorites: { items: FavoriteWelper[]; loading: boolean };
  /** Home postal code from the customer's profile, and whether search is open to them. */
  nearby: { postalCode: string | null | undefined; enabled: boolean };
}) {
  const upcoming = useMemo(() => selectUpcoming(bookings.bookings), [bookings.bookings]);

  if (hideExtras) {
    return showChecklist ? <CustomerSetupChecklist variant="full" /> : null;
  }

  const ready = !bookings.loading && !bookings.error;
  // Something under way or booked for today leads the page.
  const focus = ready
    ? (upcoming.find((booking) => booking.status === "in_progress") ??
      upcoming.find((booking) => booking.status === "accepted" && isScheduledToday(booking)) ??
      null)
    : null;
  const waiting = upcoming.filter((booking) => booking.status === "pending");
  const rest = focus ? upcoming.filter((booking) => booking.id !== focus.id) : upcoming;

  return (
    <>
      {focus ? (
        <CustomerFocus booking={focus} upcoming={upcoming} />
      ) : ready && waiting.length > 0 ? (
        <WaitingFocus waiting={waiting} viewAllLabel={quickActions.viewBookings} />
      ) : null}
      <SearchStart />
      {showChecklist ? <CustomerSetupChecklist variant="full" /> : null}
      <Columns
        main={
          <>
            <ComingUp
              state={bookings}
              upcoming={rest}
              hasFocus={!!focus}
              viewAllLabel={quickActions.viewBookings}
            />
            <NearbyWelpers postalCode={nearby.postalCode} enabled={nearby.enabled} />
            <HomeNotifications />
            <Favorites items={favorites.items} loading={favorites.loading} />
          </>
        }
        side={<NumbersSection {...numbers} />}
      />
    </>
  );
}

/* ---------- focus ---------- */

function useBookingTitle(): (booking: BookingItem) => string {
  const t = useTranslations("next.home.booking");
  const serviceLabel = useServiceLabel();
  return (booking) => {
    const service = serviceLabel(booking.offeringLabel);
    const welper = booking.welperDisplayName?.trim();
    if (service && welper) return t("serviceWith", { service, welper });
    if (service) return service;
    return welper ? t("bookingWith", { welper }) : t("booking");
  };
}

function CustomerFocus({ booking, upcoming }: { booking: BookingItem; upcoming: BookingItem[] }) {
  const t = useTranslations("next.home");
  const locale = useLocale();
  const bookingTitle = useBookingTitle();
  const title = bookingTitle(booking);
  const live = booking.status === "in_progress";
  const time = booking.scheduledStartTime;
  const soon = live ? null : relativeFromNow(scheduledStart(booking), locale);
  const othersToday = upcoming.filter(
    (other) =>
      other.id !== booking.id &&
      (other.status === "in_progress" ||
        (other.status === "accepted" && isScheduledToday(other))),
  ).length;

  return (
    <FocusCard
      tone="solid"
      live={live}
      eyebrow={
        live
          ? t("focus.live")
          : [time ? t("focus.todayAt", { time }) : t("focus.today"), soon]
              .filter(Boolean)
              .join(" · ")
      }
      title={title}
      detail={[formatTimeRange(booking), formatBookingAddress(booking.address)]
        .filter(Boolean)
        .join(" · ")}
      also={othersToday > 0 ? [t("focus.alsoBookingsToday", { count: othersToday })] : undefined}
      actions={[
        {
          href: `/dashboard/bookings/${booking.id}`,
          label: t("focus.viewBooking"),
          ariaLabel: t("comingUp.viewBookingAria", { title }),
        },
        {
          href: `/dashboard/messages/${booking.id}`,
          label: t("focus.message"),
          ariaLabel: t("comingUp.messageAria", { title }),
        },
      ]}
    />
  );
}

/** Nothing today, but requests are out with Welpers who have not answered yet. */
function WaitingFocus({
  waiting,
  viewAllLabel,
}: {
  waiting: BookingItem[];
  viewAllLabel: string;
}) {
  const t = useTranslations("next.home.focus");
  const dateLocale = useDateFnsLocale();
  const earliest = parseScheduledDate(waiting[0]?.scheduledDate ?? null);
  const only = waiting.length === 1 ? waiting[0] : null;
  return (
    <FocusCard
      tone="amber"
      slim
      eyebrow={t("waitingEyebrow")}
      title={t("waitingTitle", { count: waiting.length })}
      detail={
        earliest ? t("waitingDetail", { date: formatLongDate(earliest, dateLocale) }) : null
      }
      actions={[
        {
          href: only ? `/dashboard/bookings/${only.id}` : "/dashboard/bookings",
          label: only ? t("viewBooking") : viewAllLabel,
        },
      ]}
    />
  );
}

/* ---------- search ---------- */

function SearchStart() {
  const t = useTranslations("next.home.search");
  const router = useRouter();
  const headingId = useId();
  const serviceId = useId();
  const postalId = useId();
  const [service, setService] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const categoryDisplayName = useCategoryDisplayName();
  const { data: categoriesData } = useDiscoveryCategories(false);

  // Top-level categories, in the order the search page's own shortcuts use.
  const categories = useMemo(() => {
    if (!Array.isArray(categoriesData)) return [];
    return categoriesData.filter((category) => !category.parentId).slice(0, VISIBLE_CATEGORIES);
  }, [categoriesData]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // `q` and `postalCode` are the params the search page reads.
    const params = new URLSearchParams();
    const q = service.trim();
    const postal = postalCode.trim();
    if (q) params.set("q", q);
    if (postal) params.set("postalCode", postal);
    const query = params.toString();
    router.push(query ? `/dashboard/search?${query}` : "/dashboard/search");
  };

  return (
    <section className="nx-home-search" aria-labelledby={headingId}>
      <h2 id={headingId} className="nx-h2 nx-home-h2">
        {t("title")}
      </h2>
      <form role="search" className="nx-card nx-home-search-form" onSubmit={onSubmit}>
        <div className="nx-home-search-field nx-home-search-field-wide">
          <label htmlFor={serviceId}>{t("service")}</label>
          <input
            id={serviceId}
            type="text"
            name="q"
            value={service}
            onChange={(event) => setService(event.target.value)}
            placeholder={t("servicePlaceholder")}
            autoComplete="off"
            enterKeyHint="search"
          />
        </div>
        <div className="nx-home-search-field nx-home-search-field-sep">
          <label htmlFor={postalId}>{t("postalCode")}</label>
          <input
            id={postalId}
            type="text"
            name="postalCode"
            value={postalCode}
            onChange={(event) => setPostalCode(event.target.value)}
            placeholder={t("postalPlaceholder")}
            autoComplete="postal-code"
            autoCapitalize="characters"
            maxLength={10}
            enterKeyHint="search"
          />
        </div>
        <Btn type="submit" className="nx-home-search-submit">
          {t("submit")}
        </Btn>
      </form>
      <nav aria-label={t("shortcuts")} className="nx-row nx-gap-2">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/dashboard/search?categoryId=${encodeURIComponent(category.id)}`}
            className="nx-chip nx-home-chip"
          >
            {categoryDisplayName(category.name)}
          </Link>
        ))}
        <span className="nx-home-post-link">
          <TextLink href="/dashboard/marketplace/new">
            {categories.length > 0 ? t("orPostJob") : t("postJob")}
          </TextLink>
        </span>
      </nav>
    </section>
  );
}

/* ---------- coming up ---------- */

function selectUpcoming(bookings: BookingItem[]): BookingItem[] {
  const now = Date.now();
  return bookings
    .filter((booking) => {
      if (!UPCOMING_STATUSES.has(booking.status)) return false;
      if (booking.status === "in_progress") return true;
      const date = parseScheduledDate(booking.scheduledDate);
      if (!date) return false;
      // Date-only values count through the end of that day, as the classic count does.
      const end =
        booking.scheduledDate?.length === 10
          ? new Date(`${booking.scheduledDate}T23:59:59`).getTime()
          : date.getTime();
      return end >= now;
    })
    .sort(byScheduledAsc);
}

function ComingUp({
  state,
  upcoming,
  hasFocus,
  viewAllLabel,
}: {
  state: HomeBookingsState;
  /** Upcoming bookings, without the one the focus card shows. */
  upcoming: BookingItem[];
  hasFocus: boolean;
  viewAllLabel: string;
}) {
  const t = useTranslations("next.home");
  const tCommon = useTranslations("next.shell.common");
  const dateLocale = useDateFnsLocale();
  const bookingTitle = useBookingTitle();

  const visible = upcoming.slice(0, VISIBLE_UPCOMING);
  const hiddenCount = upcoming.length - visible.length;

  // With today's booking already at the top, an empty list says nothing new.
  if (hasFocus && visible.length === 0) return null;

  return (
    <HomeGroup
      title={t("comingUp.title")}
      right={<TextLink href="/dashboard/bookings">{viewAllLabel}</TextLink>}
    >
      {state.loading ? (
        <Card as="div" className="nx-home-card" aria-label={tCommon("loading")}>
          <Skeleton width={56} height={56} style={{ borderRadius: 12, flexShrink: 0 }} />
          <span className="nx-home-card-text">
            <Skeleton width="55%" height={20} />
            <Skeleton width="80%" height={16} />
          </span>
        </Card>
      ) : state.error ? (
        <ErrorState
          message={tCommon("loadError")}
          retryLabel={tCommon("retry")}
          onRetry={state.retry}
        />
      ) : visible.length === 0 ? (
        <Card as="div" className="nx-home-card">
          <span className="nx-home-card-text">
            <span className="nx-strong">{t("comingUp.emptyTitle")}</span>
            <span className="nx-muted">{t("comingUp.emptyDescription")}</span>
          </span>
          <LinkBtn href="/dashboard/search" variant="tint">
            {t("comingUp.emptyAction")}
          </LinkBtn>
        </Card>
      ) : (
        <HomeRows>
          {visible.map((booking) => {
            const title = bookingTitle(booking);
            const date = parseScheduledDate(booking.scheduledDate);
            return (
              <BookingRow
                key={booking.id}
                booking={booking}
                title={title}
                forWelper={false}
                box={
                  date
                    ? { top: format(date, "MMM", { locale: dateLocale }), main: format(date, "d") }
                    : { main: "–" }
                }
                details={[
                  date ? formatWeekday(date, dateLocale) : null,
                  formatTimeRange(booking),
                  formatBookingAddress(booking.address),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                messageLabel={t("comingUp.message")}
                messageAria={t("comingUp.messageAria", { title })}
                openLabel={t("comingUp.viewBooking")}
                openAria={t("comingUp.viewBookingAria", { title })}
              />
            );
          })}
        </HomeRows>
      )}
      {hiddenCount > 0 ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("comingUp.more", { count: hiddenCount })}
        </p>
      ) : null}
    </HomeGroup>
  );
}

/* ---------- favourites ---------- */

function Favorites({ items, loading }: { items: FavoriteWelper[]; loading: boolean }) {
  const t = useTranslations("next.home.favorites");
  const tFav = useTranslations("dashboard.profile.customer.favorites");

  // Nothing to show until the customer has saved someone.
  if (loading || items.length === 0) return null;

  const visible = items.slice(0, VISIBLE_FAVORITES);

  return (
    <HomeGroup
      title={t("title")}
      right={<TextLink href="/dashboard/profile?tab=favorites">{t("all")}</TextLink>}
    >
      <ul className="nx-home-plain-list nx-grid">
        {visible.map((favorite) => {
          const name = favorite.welper?.displayName?.trim() || tFav("unknownWelper");
          const city = favorite.welper?.serviceArea?.centerAddress?.city;
          return (
            <li key={favorite.id}>
              <Card as="div" className="nx-card-pad nx-home-fav">
                <div className="nx-home-fav-who">
                  <Avatar src={favorite.welper?.photoUrl} name={name} size={48} />
                  <span className="nx-col" style={{ gap: 2 }}>
                    <span className="nx-strong nx-home-wrap">{name}</span>
                    {city ? <span className="nx-muted">{city}</span> : null}
                  </span>
                </div>
                {favorite.welper?.id ? (
                  // Same destination the classic Favourites tab uses for a rebook.
                  <LinkBtn
                    href={`/dashboard/booking/new?welperId=${encodeURIComponent(favorite.welper.id)}`}
                    variant="tint"
                    block
                    aria-label={t("rebookAria", { name })}
                  >
                    {tFav("quickRebook")}
                  </LinkBtn>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>
    </HomeGroup>
  );
}
