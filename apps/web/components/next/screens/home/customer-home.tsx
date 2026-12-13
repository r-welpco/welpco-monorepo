"use client";

import { CategoryIcon } from "@/components/next/lib/category-icon";
import { useId, useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { format } from "date-fns";

import {
  Badge,
  Avatar,
  Btn,
  Card,
  Columns,
  ErrorState,
  LinkBtn,
  Section,
  Skeleton,
  TextLink,
} from "@/components/next/ui";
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
  UnreadMessagesCard,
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
import { CustomerSetup } from "./setup-path";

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
    return showChecklist ? <CustomerSetup /> : null;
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
      ) : null}
      <SearchStart quiet={!!focus} />
      {showChecklist ? <CustomerSetup /> : null}
      <Columns
        main={
          <>
            <ComingUp
              state={bookings}
              upcoming={rest}
              hasFocus={!!focus}
              waiting={!focus && ready ? waiting : []}
              viewAllLabel={quickActions.viewBookings}
            />
            <NearbyWelpers postalCode={nearby.postalCode} enabled={nearby.enabled} />
            <HomeNotifications />
          </>
        }
        side={
          <>
            <UnreadMessagesCard />
            <YourWelpers
              favorites={favorites.items}
              loading={favorites.loading}
              bookings={bookings.bookings}
            />
            <NumbersSection {...numbers} />
          </>
        }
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
  const dateLocale = useDateFnsLocale();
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
      detail={[formatTimeRange(booking, dateLocale), formatBookingAddress(booking.address)]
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

/* ---------- search ---------- */

function SearchStart({ quiet }: { /** Something is already leading the page in evergreen. */ quiet: boolean }) {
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
    <section className="nx-home-hero" data-quiet={quiet || undefined} aria-labelledby={headingId}>
      <div className="nx-home-search">
      <h2 id={headingId} className="nx-home-hero-title">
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
      <nav aria-label={t("shortcuts")} className="nx-row nx-gap-2 nx-home-shortcuts">
        {categories.map((category) => (
          <Link
            key={category.id}
            href={`/dashboard/search?categoryId=${encodeURIComponent(category.id)}`}
            className="nx-chip nx-home-chip"
          >
            <CategoryIcon name={category.name} />
            {categoryDisplayName(category.name)}
          </Link>
        ))}
        <span className="nx-home-post-link">
          <TextLink href="/dashboard/marketplace/new">
            {categories.length > 0 ? t("orPostJob") : t("postJob")}
          </TextLink>
        </span>
      </nav>
      </div>
      {/* Decorative: the same photograph the public site uses for its community section. */}
      <div className="nx-home-hero-photo" aria-hidden="true">
        <Image
          src="/marketing/about-community.jpg"
          alt=""
          width={680}
          height={453}
          sizes="340px"
          loading="lazy"
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "70% 30%" }}
        />
      </div>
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
  waiting,
  viewAllLabel,
}: {
  state: HomeBookingsState;
  /** Upcoming bookings, without the one the focus card shows. */
  upcoming: BookingItem[];
  hasFocus: boolean;
  /** Requests no Welper has answered yet; the heading says so instead of a banner. */
  waiting: BookingItem[];
  viewAllLabel: string;
}) {
  const t = useTranslations("next.home");
  const tCommon = useTranslations("next.shell.common");
  const dateLocale = useDateFnsLocale();
  const bookingTitle = useBookingTitle();

  const visible = upcoming.slice(0, VISIBLE_UPCOMING);
  const hiddenCount = upcoming.length - visible.length;

  const earliestWaiting = parseScheduledDate(waiting[0]?.scheduledDate ?? null);

  // With today's booking already at the top, an empty list says nothing new.
  if (hasFocus && visible.length === 0) return null;

  return (
    <HomeGroup
      title={t("comingUp.title")}
      badge={waiting.length > 0 ? <Badge tone="amber">{t("focus.waitingEyebrow")}</Badge> : null}
      lead={
        waiting.length > 0
          ? [
              t("focus.waitingTitle", { count: waiting.length }) + ".",
              earliestWaiting
                ? t("focus.waitingDetail", { date: formatLongDate(earliestWaiting, dateLocale) })
                : null,
            ]
              .filter(Boolean)
              .join(" ")
          : null
      }
      right={<TextLink href="/dashboard/bookings">{viewAllLabel}</TextLink>}
    >
      {state.loading ? (
        <Card as="div" className="nx-home-card" aria-busy="true" aria-label={tCommon("loading")}>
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
                  formatTimeRange(booking, dateLocale),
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

/* ---------- your Welpers: favourites and people booked before ---------- */

interface KnownWelper {
  id: string;
  name: string;
  photoUrl?: string | null;
  detail: string | null;
}

function YourWelpers({
  favorites,
  loading,
  bookings,
}: {
  favorites: FavoriteWelper[];
  loading: boolean;
  bookings: BookingItem[];
}) {
  const t = useTranslations("next.home.favorites");
  const tFav = useTranslations("dashboard.profile.customer.favorites");
  const serviceLabel = useServiceLabel();

  const people = useMemo(() => {
    const out: KnownWelper[] = [];
    for (const favorite of favorites) {
      const id = favorite.welper?.id;
      if (!id || out.some((person) => person.id === id)) continue;
      out.push({
        id,
        name: favorite.welper?.displayName?.trim() || tFav("unknownWelper"),
        photoUrl: favorite.welper?.photoUrl,
        detail: favorite.welper?.serviceArea?.centerAddress?.city ?? t("saved"),
      });
    }
    // Then anyone who finished a job for them, most recent first.
    const done = bookings
      .filter((booking) => booking.status === "completed" && booking.welperId)
      .sort((a, b) => -byScheduledAsc(a, b));
    for (const booking of done) {
      if (out.some((person) => person.id === booking.welperId)) continue;
      const service = serviceLabel(booking.offeringLabel);
      out.push({
        id: booking.welperId,
        name: booking.welperDisplayName?.trim() || tFav("unknownWelper"),
        detail: service ? t("lastJob", { service }) : null,
      });
    }
    return out.slice(0, VISIBLE_FAVORITES);
  }, [favorites, bookings, serviceLabel, t, tFav]);

  // Nothing to show until the customer has saved or booked someone.
  if (loading || people.length === 0) return null;

  return (
    <Section
      title={t("yourWelpers")}
      right={
        favorites.length > 0 ? (
          <TextLink href="/dashboard/profile?tab=favorites">{t("all")}</TextLink>
        ) : undefined
      }
    >
      <ul className="nx-home-plain-list nx-home-people">
        {people.map((person) => (
          <li key={person.id} className="nx-home-person">
            <Avatar src={person.photoUrl} name={person.name} size={48} />
            <span className="nx-col nx-home-person-who">
              <span className="nx-strong nx-home-wrap">{person.name}</span>
              {person.detail ? <span className="nx-small">{person.detail}</span> : null}
            </span>
            {/* Same destination the classic Favourites tab uses for a rebook. */}
            <LinkBtn
              href={`/dashboard/booking/new?welperId=${encodeURIComponent(person.id)}`}
              variant="tint"
              size="sm"
              aria-label={t("rebookAria", { name: person.name })}
            >
              {t("bookAgain")}
            </LinkBtn>
          </li>
        ))}
      </ul>
    </Section>
  );
}
