"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";

import { Page } from "@/components/next/ui";
import { normalizeCustomerSetupChecklist } from "@/lib/dashboard/normalize-customer-setup-checklist";
import { normalizeWelperSetupChecklist } from "@/lib/dashboard/normalize-welper-setup-checklist";
import { buildCustomerSetupGroupedView } from "@/lib/dashboard/customer-setup-groups";
import { buildWelperSetupGroupedView } from "@/lib/dashboard/welper-setup-groups";
import {
  computeCustomerStatsFromBookings,
  computeWelperStatsFromBookings,
  countPendingForWelper,
  countUpcomingBookings,
  type DashboardStatItem,
} from "@/lib/dashboard/booking-dashboard";
import { useBookings } from "@/lib/hooks/use-bookings";
import { useDashboardUser, type DashboardServerUser } from "@/lib/hooks/use-dashboard-user";
import { useCustomerProfile, useFavoriteWelpers, useWelperProfile } from "@/lib/hooks/use-profile";
import { useCustomerSetupChecklist, useWelperSetupChecklist } from "@/lib/hooks/use-signup";
import { useCustomerHomeLabels, useWelperHomeLabels } from "@/lib/i18n/use-dashboard-labels";

import { CustomerHome } from "./customer-home";
import { WelperHome } from "./welper-home";
import "./home.css";

/** Same window the classic dashboard uses for its counts and stats. */
const BOOKINGS_DASHBOARD_LIMIT = 50;

/** Pull "Sam Carter" -> "Sam"; falls back to email local-part; never empty. */
function firstNameOf(name: string | null | undefined, email: string | undefined): string {
  const n = (name ?? "").trim();
  if (n) return n.split(/\s+/)[0]!;
  if (email) return email.split("@")[0]!;
  return "there";
}

const noopSubscribe = () => () => {};

/**
 * Today's date in the viewer's own time zone. Empty on the server and during
 * hydration, since the server's clock can be on another day.
 */
function useTodayLabel(): string {
  const locale = useLocale();
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  if (!hydrated) return "";
  const label = new Intl.DateTimeFormat(locale === "fr" ? "fr-CA" : "en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function HomeScreen({ user: serverUser }: { user: DashboardServerUser }) {
  const todayLabel = useTodayLabel();
  const { user } = useDashboardUser(serverUser);
  const { data: session } = useSession();
  const welperHome = useWelperHomeLabels();
  const customerHome = useCustomerHomeLabels();

  const userRole = user?.role || "customer";
  const isWelper = userRole === "welper";
  const isCustomer = userRole === "customer";
  const bookingsRole = isCustomer ? "customer" : isWelper ? "welper" : null;
  const emailVerified = session?.user?.emailVerified === true;

  /* ----- setup checklists: same visibility rules as the classic home ----- */

  const { data: welperSetup, isPending: welperSetupPending } = useWelperSetupChecklist(isWelper);
  const normalizedWelperSetup = useMemo(
    () => (welperSetup ? normalizeWelperSetupChecklist(welperSetup, emailVerified) : undefined),
    [welperSetup, emailVerified],
  );
  const welperGroupedSetup = useMemo(
    () =>
      normalizedWelperSetup
        ? buildWelperSetupGroupedView(normalizedWelperSetup.setupTasks)
        : undefined,
    [normalizedWelperSetup],
  );

  const { data: customerSetup, isPending: customerSetupPending } =
    useCustomerSetupChecklist(isCustomer);
  const normalizedCustomerSetup = useMemo(
    () =>
      customerSetup ? normalizeCustomerSetupChecklist(customerSetup, emailVerified) : undefined,
    [customerSetup, emailVerified],
  );
  const customerGroupedSetup = useMemo(
    () =>
      normalizedCustomerSetup
        ? buildCustomerSetupGroupedView(normalizedCustomerSetup.setupTasks)
        : undefined,
    [normalizedCustomerSetup],
  );

  const customerSectionAIncomplete =
    isCustomer &&
    ((customerSetupPending && !customerSetup) ||
      !customerGroupedSetup ||
      !customerGroupedSetup.sectionAComplete);

  const customerShowSetupChecklist =
    isCustomer &&
    ((customerSetupPending && !customerSetup) ||
      !normalizedCustomerSetup ||
      !customerGroupedSetup?.allComplete);

  /** Section A (go live) — bookings and home extras unlock when this is complete. */
  const welperSectionAIncomplete =
    isWelper &&
    ((welperSetupPending && !welperSetup) ||
      !welperGroupedSetup ||
      !welperGroupedSetup.sectionAComplete);

  const welperShowSetupChecklist =
    isWelper &&
    ((welperSetupPending && !welperSetup) ||
      !normalizedWelperSetup ||
      normalizedWelperSetup.allSetupComplete !== true);

  const hideExtras = welperSectionAIncomplete || customerSectionAIncomplete;

  /* ----- data ----- */

  const bookingsQuery = useBookings(
    { page: 1, limit: BOOKINGS_DASHBOARD_LIMIT, role: bookingsRole ?? "customer" },
    { enabled: !!bookingsRole && !hideExtras },
  );
  const bookingsResponse = bookingsQuery.data;
  const bookingsLoading = bookingsQuery.isLoading;
  const bookings = useMemo(() => bookingsResponse?.data ?? [], [bookingsResponse?.data]);

  const { data: customerProfile } = useCustomerProfile(user.id, isCustomer);
  const { data: welperProfile } = useWelperProfile(user.id, isWelper);
  const favoritesQuery = useFavoriteWelpers(isCustomer ? user.id : "");
  const favoriteTotal = favoritesQuery.data?.total ?? 0;

  const baseStats = useMemo<DashboardStatItem[]>(() => {
    if (isCustomer) {
      return computeCustomerStatsFromBookings(bookings, favoriteTotal, customerHome.stats);
    }
    if (isWelper) return computeWelperStatsFromBookings(bookings, welperHome.stats);
    return [];
  }, [isCustomer, isWelper, bookings, favoriteTotal, customerHome.stats, welperHome.stats]);

  // Trust stats the welper earns: rating only with at least one review;
  // `undefined` (older cached payload) shows nothing — unknown is not zero.
  const welperTrustStats = useMemo<DashboardStatItem[]>(() => {
    if (!isWelper || !welperProfile) return [];
    const items: DashboardStatItem[] = [];
    const reviewCount = welperProfile.reviewCount;
    if (
      typeof welperProfile.averageRating === "number" &&
      typeof reviewCount === "number" &&
      reviewCount >= 1
    ) {
      items.push({
        title: welperHome.stats.rating,
        value: `${welperProfile.averageRating.toFixed(1)} / 5`,
      });
      items.push({ title: welperHome.stats.reviews, value: reviewCount });
    }
    if (typeof welperProfile.responseTimeMinutes === "number") {
      const minutes = welperProfile.responseTimeMinutes;
      items.push({
        title: welperHome.stats.responseTime,
        value:
          minutes < 60
            ? welperHome.statsResponseMinutes(minutes)
            : welperHome.statsResponseHours(Math.max(1, Math.round(minutes / 60))),
      });
    }
    return items;
  }, [isWelper, welperProfile, welperHome]);

  const stats = useMemo(() => [...baseStats, ...welperTrustStats], [baseStats, welperTrustStats]);
  const showReviewsEmptyHint = isWelper && welperProfile?.reviewCount === 0;

  const statsFootnote = useMemo(() => {
    if (!bookingsResponse || bookingsResponse.total <= bookings.length) return undefined;
    return isWelper
      ? welperHome.statsFootnote(bookings.length)
      : customerHome.statsFootnote(bookings.length);
  }, [bookingsResponse, bookings.length, isWelper, welperHome, customerHome]);

  const upcomingCount = useMemo(() => countUpcomingBookings(bookings), [bookings]);
  const pendingForWelper = useMemo(
    () => (isWelper ? countPendingForWelper(bookings) : 0),
    [isWelper, bookings],
  );

  /* ----- the single concrete state line under the greeting (classic logic) ----- */

  const stateLine = useMemo(() => {
    if (bookingsLoading) return isWelper ? welperHome.loading : customerHome.loading;
    if (isWelper) {
      const active = bookings.filter((b) => ["accepted", "in_progress"].includes(b.status)).length;
      if (welperShowSetupChecklist) {
        if (pendingForWelper > 0) return welperHome.pendingJobs(pendingForWelper);
        if (active > 0) return welperHome.activeJobs(active);
        return welperSectionAIncomplete
          ? welperHome.setupIncomplete
          : welperHome.recommendedSetupRemaining;
      }
      if (welperSectionAIncomplete) return welperHome.setupIncomplete;
      if (pendingForWelper > 0) return welperHome.pendingJobs(pendingForWelper);
      if (active > 0) return welperHome.activeJobs(active);
      return normalizedWelperSetup?.discoverable
        ? welperHome.noJobsDiscoverable
        : welperHome.noJobsNotDiscoverable;
    }
    if (customerSectionAIncomplete && !customerShowSetupChecklist) {
      return customerHome.setupIncomplete;
    }
    if (customerShowSetupChecklist && !customerSectionAIncomplete) {
      return customerHome.recommendedSetupRemaining;
    }
    if (upcomingCount > 0) return customerHome.upcomingBookings(upcomingCount);
    return customerHome.noUpcomingBookings;
  }, [
    bookingsLoading,
    isWelper,
    bookings,
    upcomingCount,
    pendingForWelper,
    welperSectionAIncomplete,
    welperShowSetupChecklist,
    customerSectionAIncomplete,
    customerShowSetupChecklist,
    normalizedWelperSetup?.discoverable,
    welperHome,
    customerHome,
  ]);

  const greetingName = (() => {
    if (isCustomer) {
      const first = customerProfile?.firstName?.trim();
      if (first) return first;
    }
    if (isWelper) {
      const fromProfile = welperProfile?.firstName?.trim() || welperProfile?.displayName?.trim();
      if (fromProfile) return firstNameOf(fromProfile, user.email);
    }
    return firstNameOf(user.name ?? null, user.email);
  })();

  const numbers = {
    stats,
    loading: !!bookingsRole && bookingsLoading,
    footnote: statsFootnote,
  };
  const bookingsState = {
    bookings,
    loading: bookingsLoading,
    error: bookingsQuery.isError,
    retry: () => {
      void bookingsQuery.refetch();
    },
  };

  return (
    <Page>
      <header className="nx-home-head">
        <p className="nx-home-date">{todayLabel || "\u00a0"}</p>
        <h1 className="nx-h1 nx-home-h1">
          {isWelper ? welperHome.greeting(greetingName) : customerHome.greeting(greetingName)}
        </h1>
        {/* Once setup is done the focus card below says what is going on. */}
        {hideExtras ? (
          <p className="nx-lead" aria-live="polite">
            {stateLine}
          </p>
        ) : null}
      </header>

      {isWelper ? (
        <WelperHome
          showChecklist={welperShowSetupChecklist}
          hideExtras={hideExtras}
          bookings={bookingsState}
          numbers={{
            ...numbers,
            title: welperHome.statsSectionTitle,
            hint: showReviewsEmptyHint ? welperHome.statsReviewsEmptyHint : undefined,
          }}
          quickActions={welperHome.quickActions}
        />
      ) : (
        <CustomerHome
          showChecklist={customerShowSetupChecklist}
          hideExtras={hideExtras}
          bookings={bookingsState}
          numbers={{ ...numbers, title: customerHome.statsSectionTitle }}
          quickActions={customerHome.quickActions}
          favorites={{
            items: favoritesQuery.data?.items ?? [],
            loading: favoritesQuery.isLoading,
          }}
          nearby={{
            postalCode: customerProfile?.address?.zipPostalCode,
            enabled: emailVerified,
          }}
        />
      )}
    </Page>
  );
}
