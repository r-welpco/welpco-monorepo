"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { format } from "date-fns";

import {
  Avatar,
  Badge,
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
import { bookingStatusTone, useBookingStatusText } from "@/components/next/lib/booking-status";
import type { BookingItem } from "@/lib/services/booking-service";
import type { FavoriteWelper } from "@/types";

import {
  HomeGroup,
  HomeNotifications,
  NumbersSection,
  QuickLinks,
  byScheduledAsc,
  formatBookingAddress,
  formatLongDate,
  formatTimeRange,
  parseScheduledDate,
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
  const t = useTranslations("next.home");

  if (hideExtras) {
    return showChecklist ? <CustomerSetupChecklist variant="full" /> : null;
  }

  return (
    <>
      <SearchStart />
      {showChecklist ? <CustomerSetupChecklist variant="full" /> : null}
      <Columns
        main={
          <>
            <ComingUp state={bookings} viewAllLabel={quickActions.viewBookings} />
            <NearbyWelpers postalCode={nearby.postalCode} enabled={nearby.enabled} />
            <HomeNotifications />
            <Favorites items={favorites.items} loading={favorites.loading} />
          </>
        }
        side={
          <>
            <NumbersSection {...numbers} />
            <QuickLinks
              title={quickActions.title}
              links={[
                { href: "/dashboard/search", label: quickActions.findWelper },
                { href: "/dashboard/bookings", label: quickActions.viewBookings },
                { href: "/dashboard/messages", label: quickActions.openMessages },
                { href: "/dashboard/marketplace/new", label: t("links.postJob") },
              ]}
            />
          </>
        }
      />
    </>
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

function ComingUp({ state, viewAllLabel }: { state: HomeBookingsState; viewAllLabel: string }) {
  const t = useTranslations("next.home.comingUp");
  const tCommon = useTranslations("next.shell.common");

  const upcoming = useMemo(() => selectUpcoming(state.bookings), [state.bookings]);

  const visible = upcoming.slice(0, VISIBLE_UPCOMING);
  const hiddenCount = upcoming.length - visible.length;

  return (
    <HomeGroup
      title={t("title")}
      right={<TextLink href="/dashboard/bookings">{viewAllLabel}</TextLink>}
    >
      {state.loading ? (
        <Card as="div" className="nx-home-card" aria-label={tCommon("loading")}>
          <Skeleton width={72} height={72} style={{ borderRadius: 12, flexShrink: 0 }} />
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
            <span className="nx-strong">{t("emptyTitle")}</span>
            <span className="nx-muted">{t("emptyDescription")}</span>
          </span>
          <LinkBtn href="/dashboard/search" variant="tint">
            {t("emptyAction")}
          </LinkBtn>
        </Card>
      ) : (
        <ul className="nx-home-plain-list nx-home-stack">
          {visible.map((booking) => (
            <li key={booking.id}>
              <UpcomingCard booking={booking} />
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 ? (
        <p className="nx-muted" style={{ margin: 0 }}>
          {t("more", { count: hiddenCount })}
        </p>
      ) : null}
    </HomeGroup>
  );
}

function UpcomingCard({ booking }: { booking: BookingItem }) {
  const t = useTranslations("next.home");
  const dateLocale = useDateFnsLocale();
  const statusText = useBookingStatusText();
  const serviceLabel = useServiceLabel();

  const date = parseScheduledDate(booking.scheduledDate);
  const service = serviceLabel(booking.offeringLabel);
  const welper = booking.welperDisplayName?.trim();
  const title =
    service && welper
      ? t("booking.serviceWith", { service, welper })
      : service
        ? service
        : welper
          ? t("booking.bookingWith", { welper })
          : t("booking.booking");
  const details = [
    date ? formatLongDate(date, dateLocale) : null,
    formatTimeRange(booking),
    formatBookingAddress(booking.address),
  ].filter(Boolean);

  return (
    <Card as="article" className="nx-home-card">
      <span className="nx-home-datebox" aria-hidden>
        {date ? (
          <>
            <span className="nx-home-datebox-top">{format(date, "MMM", { locale: dateLocale })}</span>
            <span className="nx-home-datebox-main">{format(date, "d")}</span>
          </>
        ) : (
          <span className="nx-home-datebox-main">–</span>
        )}
      </span>
      <div className="nx-home-card-text">
        <div className="nx-row nx-gap-2">
          <h3 className="nx-h3 nx-home-h3">{title}</h3>
          <Badge tone={bookingStatusTone(booking.status)}>
            {statusText(booking.status, false)}
          </Badge>
        </div>
        {details.length > 0 ? <span className="nx-muted">{details.join(" · ")}</span> : null}
      </div>
      <div className="nx-row nx-gap-2 nx-home-card-actions">
        <LinkBtn
          href={`/dashboard/messages/${booking.id}`}
          variant="secondary"
          aria-label={t("comingUp.messageAria", { title })}
        >
          {t("comingUp.message")}
        </LinkBtn>
        <LinkBtn
          href={`/dashboard/bookings/${booking.id}`}
          aria-label={t("comingUp.viewBookingAria", { title })}
        >
          {t("comingUp.viewBooking")}
        </LinkBtn>
      </div>
    </Card>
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
