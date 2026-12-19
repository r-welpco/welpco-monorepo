import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Animated, Platform, Share, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { matchingOfferings, profileSource, bookingSearch, type BookingSearch } from "@welpco/domain";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiClientError, type PublicWelperProfile } from "@welpco/api-client";
import { formatCad, formatOfferingCategoryLabel, publicWelperDisplayName } from "@welpco/domain";
import {
  Avatar,
  Badge,
  BottomBar,
  Button,
  Card,
  Divider,
  EmptyState,
  Heading,
  HeroHeader,
  IconButton,
  PAGE_GUTTER,
  RatingStars,
  SPACE,
  Screen,
  SectionHeader,
  Skeleton,
  SkeletonText,
  Stat,
  Text,
  useReducedMotion,
  useTheme,
} from "@welpco/ui-native";
import { pingWelperProfileView, usePublicWelper } from "@/data/discovery";
import { AccountPrompt } from "@/features/guest/account-prompt";
import { PersonActionsButton } from "@/features/safety/person-actions";
import { useBrowsePaths, useBrowseScope } from "@/features/guest/browse-scope";
import { useLocale, useTranslations } from "@/i18n";
import { useCategoryDisplayName } from "@/features/booking/copy";
import { WEB_URL } from "@/lib/config";
import { useAuth } from "@/auth/auth-context";
import { useErrorMessage } from "@/lib/errors";
import { lowestRate } from "./format";
import { OfferingCard } from "./offering-card";
import { PhotoGallery } from "./photo-gallery";
import { ReviewsSection, useProfileReviews } from "./reviews-section";
import { WeeklyHours } from "./weekly-hours";

const TOP_BAR = 52;
/** Bios longer than this start collapsed with a "Read more" toggle. */
const BIO_COLLAPSE_CHARS = 280;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Back button over the content; the name and a hairline fade in once the hero scrolls away. */
function TopBar({
  title,
  scrollY,
  onBack,
  onShare,
  actions,
}: {
  title: string;
  scrollY: Animated.Value;
  onBack: () => void;
  onShare?: () => void;
  /** Extra button at the end of the bar (report / block). */
  actions?: ReactNode;
}) {
  const { colors } = useTheme();
  const tc = useTranslations("mobile.shell.common");
  const t = useTranslations("mobile.welper");
  const insets = useSafeAreaInsets();
  const reveal = scrollY.interpolate({ inputRange: [110, 160], outputRange: [0, 1], extrapolate: "clamp" });
  return (
    <View style={[styles.topBar, { height: TOP_BAR + insets.top, paddingTop: insets.top }]} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.background, borderBottomColor: colors.border, opacity: reveal },
          styles.topBarFill,
        ]}
      />
      <IconButton
        icon={Platform.OS === "ios" ? "chevron-back" : "arrow-back"}
        variant="surface"
        accessibilityLabel={tc("back")}
        onPress={onBack}
      />
      <Animated.View style={[styles.flex, { opacity: reveal }]} pointerEvents="none">
        <Text weight="semibold" numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {title}
        </Text>
      </Animated.View>
      {onShare ? (
        <IconButton
          icon={Platform.OS === "ios" ? "share-outline" : "share-social-outline"}
          variant="surface"
          accessibilityLabel={t("share")}
          onPress={onShare}
        />
      ) : (
        <View style={styles.topBarSpacer} />
      )}
      {actions}
    </View>
  );
}

function ProfileSkeleton() {
  const t = useTranslations("mobile.welper");
  return (
    <View style={styles.skeleton} accessible accessibilityLabel={t("loading")} accessibilityState={{ busy: true }}>
      <View style={styles.hero}>
        <Skeleton width={96} height={96} radius="full" />
        <Skeleton width="50%" height={24} radius="small" />
        <Skeleton width="35%" height={14} radius="small" />
      </View>
      <Skeleton height={84} radius="large" />
      <SkeletonText lines={4} />
      <Skeleton height={140} radius="large" />
    </View>
  );
}

function Bio({ text }: { text: string }) {
  const t = useTranslations("mobile.welper");
  const long = text.length > BIO_COLLAPSE_CHARS;
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.bio}>
      <Text numberOfLines={long && !expanded ? 5 : undefined}>{text}</Text>
      {long ? (
        <Button variant="ghost" size="2" style={styles.readMore} onPress={() => setExpanded((v) => !v)}>
          {expanded ? t("readLess") : t("readMore")}
        </Button>
      ) : null}
    </View>
  );
}

function TrustStats({ profile }: { profile: PublicWelperProfile }) {
  const t = useTranslations("mobile.welper.stats");
  const stats: Array<{ label: string; value: string }> = [];
  if ((profile.completedBookingsCount ?? 0) > 0) {
    stats.push({ label: t("jobs"), value: String(profile.completedBookingsCount) });
  }
  const minutes = profile.responseTimeMinutes;
  if (typeof minutes === "number") {
    stats.push({
      label: t("response"),
      value: minutes < 60 ? t("minutes", { minutes }) : t("hours", { hours: Math.max(1, Math.round(minutes / 60)) }),
    });
  }
  const years = Math.max(0, ...profile.serviceOfferings.map((o) => o.experienceYears ?? 0));
  if (years > 0) stats.push({ label: t("experience"), value: t("years", { years }) });

  if (!stats.length) return null;
  return (
    <Card style={styles.stats}>
      {stats.map((stat, i) => (
        <View key={stat.label} style={styles.statCell}>
          {i > 0 ? <Divider vertical /> : null}
          <Stat valueColor="primary" label={stat.label} value={stat.value} style={styles.stat} />
        </View>
      ))}
    </Card>
  );
}

function Profile({ profile, distanceKm }: { profile: PublicWelperProfile; distanceKm: number | null }) {
  const params = useLocalSearchParams<BookingSearch & { services?: string }>();
  const search = bookingSearch(params);
  const t = useTranslations("mobile.welper");
  const tp = useTranslations("publicWelperProfile");
  const locale = useLocale();
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [scrollY] = useState(() => new Animated.Value(0));
  const reducedMotion = useReducedMotion();
  const contentY = useRef(0);
  const offeringsY = useRef(0);
  const photosY = useRef(0);
  const reviewsY = useRef(0);
  const hasPhotos = profile.portfolioPhotos?.some((photo) => photo.url);
  const reviews = useProfileReviews(profile.welperId);
  const hasReviews = reviews.reviews.length > 0;
  function jumpTo(offset: number) {
    scrollRef.current?.scrollTo({
      y: Math.max(0, contentY.current + offset - insets.top - TOP_BAR - 8),
      animated: !reducedMotion,
    });
  }

  const name = publicWelperDisplayName(profile, t("welperFallback"));
  const offerings = matchingOfferings(profile.serviceOfferings ?? [], params.services);
  const single = offerings.length === 1 && (offerings[0]?.subcategories?.length ?? 0) < 2 ? offerings[0] : null;
  const from = lowestRate(offerings);
  const rated = (profile.averageRating ?? 0) > 0 && profile.reviewCount > 0;
  const area = profile.serviceAreaInfo
    ? [profile.serviceAreaInfo.city, profile.serviceAreaInfo.province].filter(Boolean).join(", ")
    : "";
  const ratingLabel = rated
    ? tp("ratedAria", {
        rating: (profile.averageRating ?? 0).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
        count: profile.reviewCount,
        reviewLabel: profile.reviewCount === 1 ? tp("review") : tp("reviews"),
      })
    : tp("noReviewsYet");

  const displayName = useCategoryDisplayName();
  const serviceNames = [...new Set(offerings.flatMap((o) => o.subcategories?.length ? o.subcategories.map((type) => displayName(type.name)) : [displayName(o.categoryName)]))];
  const distance =
    distanceKm !== null
      ? t("distanceAway", { distance: distanceKm.toLocaleString(locale, { maximumFractionDigits: 1 }) })
      : null;
  const share = () => {
    const path = profile.handle ? `/w/${profile.handle}` : `/welper/${profile.welperId}`;
    const url = `${WEB_URL}${path}?src=link`;
    const message = t("shareMessage", { name });
    // Android has no separate URL field.
    void Share.share(Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}` })
      .catch(() => Alert.alert(t("shareError")));
  };

  const insets = useSafeAreaInsets();
  const scope = useBrowseScope();
  const paths = useBrowsePaths();
  // The service a guest tapped Book on; non-null while the account prompt is open.
  const [promptOffering, setPromptOffering] = useState<string | null>(null);
  const [lastOffering, setLastOffering] = useState<string | null>(null);
  const promptOpen = promptOffering !== null;
  const promptService = offerings.find((o) => o.id === (promptOffering ?? lastOffering)) ?? null;
  // Guests can read everything; booking needs an account.
  const [promptType, setPromptType] = useState<string>();
  const choice = promptService?.subcategories?.find((type) => type.id === promptType);
  const book = (offeringId: string, typeId?: string) => {
    if (scope === "guest") {
      setPromptType(typeId);
      setLastOffering(offeringId);
      setPromptOffering(offeringId);
      return;
    }
    router.push({ pathname: "/book", params: { welperId: profile.welperId, offeringId, typeId, ...search } });
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace(paths.home));

  const footer =
    offerings.length > 0 ? (
      <BottomBar
        aside={
          from !== null ? (
            <View>
              <Text size="1" color="muted">
                {t("from")}
              </Text>
              <Text size="5" weight="semibold" color="primary" style={styles.tabular}>
                {t("perHour", { price: formatCad(from, locale) })}
              </Text>
            </View>
          ) : (
            <View />
          )
        }
      >
          <Button
            onPress={() =>
              single
                ? book(single.id, single.subcategories?.[0]?.id)
                : jumpTo(offeringsY.current)
            }
            accessibilityHint={single ? undefined : t("chooseServiceHint")}
          >
            {single ? tp("book") : tp("chooseService")}
          </Button>
      </BottomBar>
    ) : undefined;

  return (
    <Screen scroll={false} contentStyle={styles.frame} footer={footer} edges={["left", "right"]}>
      <Animated.ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      >
        <HeroHeader style={[styles.heroBlock, { paddingTop: insets.top + TOP_BAR + SPACE["2"] }]}>
          <View style={styles.heroRow}>
            <Avatar name={name} uri={profile.profilePhotoUrl} size="6" portrait decorative />
            <View style={styles.heroText}>
              <Heading size="7" color="onAccent">
                {name}
              </Heading>
              {serviceNames.length > 0 ? (
                <Text size="3" weight="semibold" color="onAccent" numberOfLines={3}>
                  {serviceNames.join(" · ")}
                </Text>
              ) : null}
              {area ? (
                <Text size="2" color="muted" accessibilityLabel={t("serves", { area })}>
                  {t("serves", { area })}
                </Text>
              ) : null}
              {distance ? (
                <Text size="2" color="muted">
                  {distance}
                </Text>
              ) : null}
              {rated ? (
                <RatingStars
                  variant="compact"
                  value={profile.averageRating ?? 0}
                  locale={locale}
                  countLabel={t("reviewCount", { count: profile.reviewCount })}
                  accessibilityLabel={ratingLabel}
                  size={16}
                />
              ) : (
                <Text size="2" color="muted">
                  {tp("noReviewsYet")}
                </Text>
              )}
            </View>
          </View>
          {profile.verified === true ? (
            <Badge tone="success" icon="shield-checkmark">
              {tp("verifiedBadgePassed")}
            </Badge>
          ) : null}
        </HeroHeader>

        <View style={styles.content} onLayout={(e) => { contentY.current = e.nativeEvent.layout.y; }}>
        {(hasPhotos || hasReviews) && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] }}>
            {offerings.length > 0 && <Button variant="outline" size="2" onPress={() => jumpTo(offeringsY.current)}>{tp("services")}</Button>}
            {hasPhotos && <Button variant="outline" size="2" onPress={() => jumpTo(photosY.current)}>{tp("workPhotos")}</Button>}
            {hasReviews && <Button variant="outline" size="2" onPress={() => jumpTo(reviewsY.current)}>{tp("reviewsHeading")}</Button>}
          </View>
        )}
        <TrustStats profile={profile} />

        {profile.bio?.trim() ? (
          <View style={styles.section}>
            <SectionHeader title={t("about")} />
            <Bio text={profile.bio.trim()} />
          </View>
        ) : null}

        <View
          style={styles.section}
          onLayout={(e) => {
            offeringsY.current = e.nativeEvent.layout.y;
          }}
        >
          <SectionHeader title={tp("services")} />
          {offerings.length > 0 ? (
            offerings.map((offering) => (
              <OfferingCard key={offering.id} offering={offering} onBook={book} />
            ))
          ) : (
            <EmptyState
              compact
              icon="briefcase-outline"
              color="neutral"
              title={tp("noServicesTitle")}
              message={tp("noServicesBody", { name })}
            />
          )}
        </View>

        {hasPhotos ? (
          <View style={styles.section} onLayout={(e) => { photosY.current = e.nativeEvent.layout.y; }}>
            <SectionHeader title={tp("workPhotos")} />
            <PhotoGallery photos={profile.portfolioPhotos} />
          </View>
        ) : null}

        <View style={styles.section}>
          <SectionHeader title={t("hours.title")} />
          <WeeklyHours availability={profile.weeklyAvailability} />
        </View>

        <ReviewsSection {...reviews} onLayout={(y) => { reviewsY.current = y; }} />
        </View>
      </Animated.ScrollView>
      <TopBar
        title={name}
        scrollY={scrollY}
        onBack={back}
        onShare={share}
        actions={<PersonActionsButton userId={profile.welperId} name={name} variant="surface" />}
      />
      {scope === "guest" ? (
        <AccountPrompt
          visible={promptOpen}
          onClose={() => setPromptOffering(null)}
          welperId={profile.welperId}
          welperName={name}
          welperPhotoUrl={profile.profilePhotoUrl}
          serviceName={promptService ? formatOfferingCategoryLabel(promptService, displayName, choice && displayName(choice.name)) : null}
          typeId={promptType}
          search={search}
          offeringId={promptOffering ?? lastOffering}
        />
      ) : null}
    </Screen>
  );
}

/**
 * Public welper profile (docs/mobile-phase-2-plan.md, 2b), pushed from
 * search. Route param: `id` (welper id). "Book" opens `/book` with
 * `welperId` and `offeringId`.
 */
export function WelperProfileScreen() {
  const t = useTranslations("mobile.welper");
  const tp = useTranslations("publicWelperProfile");
  const tc = useTranslations("mobile.shell.common");
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const params = useLocalSearchParams<{ id?: string; distanceKm?: string; src?: string }>();
  const { src } = profileSource(firstParam(params.src));
  const distanceRaw = firstParam(params.distanceKm);
  const distanceParam = distanceRaw ? Number(distanceRaw) : NaN;
  const distanceKm = Number.isFinite(distanceParam) && distanceParam >= 0 ? distanceParam : null;
  const welperId = firstParam(params.id);
  const query = usePublicWelper(welperId);
  const { account, status } = useAuth();
  const pinged = useRef<string | null>(null);
  const focused = useIsFocused();

  // Never show a previously public profile while checking visibility on a new visit.
  const visible = query.isFetchedAfterMount && query.isSuccess;

  useEffect(() => {
    // Resuming a booking after sign-in mounts a profile behind the booking form.
    if (!focused || !visible || !welperId || status === "loading" || account?.id === welperId || pinged.current === welperId) return;
    pinged.current = welperId;
    pingWelperProfileView(welperId, src);
  }, [focused, visible, welperId, src, account?.id, status]);

  const paths = useBrowsePaths();
  const back = () => (router.canGoBack() ? router.back() : router.replace(paths.home));

  if (visible && query.data) return <Profile profile={query.data} distanceKm={distanceKm} />;

  const notFound = !welperId || (query.error instanceof ApiClientError && query.error.statusCode === 404);
  return (
    <Screen
      scroll={!query.isPending}
      header={
        <IconButton
          icon={Platform.OS === "ios" ? "chevron-back" : "arrow-back"}
          variant="surface"
          accessibilityLabel={tc("back")}
          onPress={back}
          style={styles.headerBack}
        />
      }
    >
      {notFound ? (
        <EmptyState
          icon="person-outline"
          color="neutral"
          title={t("notFoundTitle")}
          message={tp("loadErrorFallback")}
          actionLabel={tp("backToSearch")}
          onAction={back}
        />
      ) : query.isError ? (
        <EmptyState
          icon="cloud-offline-outline"
          color="neutral"
          title={tp("loadError")}
          message={errorMessage(query.error, tp("loadErrorHint"))}
          actionLabel={tc("retry")}
          onAction={() => void query.refetch()}
          secondaryActionLabel={tc("back")}
          onSecondaryAction={back}
        />
      ) : (
        <ProfileSkeleton />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  frame: { paddingHorizontal: 0, paddingVertical: 0, gap: 0 },
  scroll: { paddingBottom: SPACE["8"] },
  content: { paddingHorizontal: PAGE_GUTTER, paddingTop: SPACE["4"], gap: SPACE["5"] },
  // Leaves room for the floating back button above the identity row.
  heroBlock: { gap: SPACE["3"] },
  heroRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["4"] },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    paddingHorizontal: PAGE_GUTTER,
  },
  topBarFill: { borderBottomWidth: StyleSheet.hairlineWidth },
  topBarSpacer: { width: 44 },
  headerBack: { alignSelf: "flex-start" },
  hero: { alignItems: "center", gap: SPACE["3"] },
  heroText: { flexGrow: 1, flexBasis: 152, gap: SPACE["2"] },
  stats: { flexDirection: "row", paddingHorizontal: 0, paddingVertical: SPACE["3"], gap: 0 },
  statCell: { flex: 1, flexDirection: "row" },
  stat: { flex: 1, alignItems: "center", paddingHorizontal: SPACE["2"] },
  section: { gap: SPACE["3"] },
  bio: { gap: SPACE["2"] },
  readMore: { alignSelf: "flex-start", marginLeft: -SPACE["3"] },
  skeleton: { gap: SPACE["5"], paddingTop: SPACE["2"] },
  tabular: { fontVariant: ["tabular-nums"] },
});
