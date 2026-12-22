"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSession } from "next-auth/react";

import { Page, Skeleton } from "@/components/next/ui";
import { normalizeCustomerSetupChecklist } from "@/lib/dashboard/normalize-customer-setup-checklist";
import { normalizeWelperSetupChecklist } from "@/lib/dashboard/normalize-welper-setup-checklist";
import { buildCustomerSetupGroupedView } from "@/lib/dashboard/customer-setup-groups";
import { buildWelperSetupGroupedView } from "@/lib/dashboard/welper-setup-groups";
import {
  computeCustomerStatsFromBookings,
  computeWelperStatsFromBookings,
  type DashboardStatItem,
} from "@/lib/dashboard/booking-dashboard";
import { useBookings } from "@/lib/hooks/use-bookings";
import { useDiscoveryCategories } from "@/lib/hooks/use-service-discovery";
import { useDashboardUser, type DashboardServerUser } from "@/lib/hooks/use-dashboard-user";
import { useSearchArea } from "@/lib/hooks/use-search-area";
import { useCustomerProfile, useFavoriteWelpers, useWelperProfile } from "@/lib/hooks/use-profile";
import { useCustomerSetupChecklist, useWelperSetupChecklist } from "@/lib/hooks/use-signup";
import { useCustomerHomeLabels, useWelperHomeLabels } from "@/lib/i18n/use-dashboard-labels";

import { CustomerHome } from "./customer-home";
import { HomeSkeleton } from "./home-parts";
import { WelperHome } from "./welper-home";
import "./home.css";

/** Same window the classic dashboard uses for its counts and stats. */
const BOOKINGS_DASHBOARD_LIMIT = 50;

/** "Sam Carter" -> "Sam"; null without a name. */
function firstNameOf(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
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
  const { data: session, status: sessionStatus } = useSession();
  const t = useTranslations("next");
  const welperHome = useWelperHomeLabels();
  const customerHome = useCustomerHomeLabels();

  const userRole = user?.role || "customer";
  const isWelper = userRole === "welper";
  const isCustomer = userRole === "customer";
  const bookingsRole = isCustomer ? "customer" : isWelper ? "welper" : null;
  const emailVerified = session?.user?.emailVerified === true;

  /* ----- setup checklists: same visibility rules as the classic home ----- */

  const { data: welperSetup, isPending: welperSetupPending, isLoading: welperSetupLoading } = useWelperSetupChecklist(isWelper);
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

  const { data: customerSetup, isPending: customerSetupPending, isLoading: customerSetupLoading } =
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
    { page: 1, limit: BOOKINGS_DASHBOARD_LIMIT, order: "visit", role: bookingsRole ?? "customer" },
    { enabled: !!bookingsRole && !hideExtras },
  );
  const bookingsResponse = bookingsQuery.data;
  const bookingsLoading = bookingsQuery.isLoading;
  const bookings = useMemo(() => bookingsResponse?.data ?? [], [bookingsResponse?.data]);

  const chosenArea = useSearchArea(isCustomer ? user.id : undefined);
  const { data: customerProfile, isLoading: customerProfileLoading } = useCustomerProfile(
    user.id,
    isCustomer,
  );
  const { data: welperProfile, isLoading: welperProfileLoading } = useWelperProfile(user.id, isWelper);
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

  const greetingName = (() => {
    if (isCustomer) {
      const first = customerProfile?.firstName?.trim();
      if (first) return first;
    }
    if (isWelper) {
      const fromProfile = welperProfile?.firstName?.trim() || welperProfile?.displayName?.trim();
      if (fromProfile) return firstNameOf(fromProfile);
    }
    return firstNameOf(user.name);
  })();

  // What decides which sections the page has, and how tall the first ones are. Shown
  // together once known, so nothing jumps while the rest of the page fills in.
  const profileLoading = customerProfileLoading || welperProfileLoading;
  const { isLoading: categoriesLoading } = useDiscoveryCategories(false);
  const loading =
    sessionStatus === "loading" ||
    welperSetupLoading ||
    customerSetupLoading ||
    profileLoading ||
    bookingsLoading ||
    (isCustomer && categoriesLoading);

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
          {!greetingName && profileLoading ? (
            <>
              <span className="nx-sr">{t("home.greeting")}</span>
              <Skeleton width={260} height="1lh" />
            </>
          ) : !greetingName ? (
            t("home.greeting")
          ) : isWelper ? (
            welperHome.greeting(greetingName)
          ) : (
            customerHome.greeting(greetingName)
          )}
        </h1>
      </header>

      {loading ? (
        <HomeSkeleton label={t("shell.common.loading")} />
      ) : isWelper ? (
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
            postalCode: chosenArea ?? customerProfile?.address?.zipPostalCode,
            enabled: emailVerified,
          }}
        />
      )}
    </Page>
  );
}
