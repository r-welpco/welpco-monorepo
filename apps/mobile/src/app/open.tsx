import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { getBookingById } from "@welpco/api-client/services/booking-service";
import { getPublicWelperProfileByHandle } from "@welpco/api-client/services/service-discovery.service";
import { Button, EmptyState, Screen, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useAuth } from "@/auth/auth-context";
import { useTranslations } from "@/i18n";
import { guestResults } from "@/features/explore/guest-results";
import { homeFor, planLink, type LinkPlan } from "@/links/resolve";
import { decodeTarget, isGuestLink, setPendingLink } from "@/links/targets";

const lookups = {
  booking: (bookingId: string) => getBookingById(bookingId),
  welperIdForHandle: async (handle: string) => (await getPublicWelperProfileByHandle(handle)).welperId,
};

/**
 * Opens a link or a tapped notification (docs/mobile-phase-4-plan.md, P-D6).
 * Signed out: a welper profile opens in guest browsing; any other link is kept
 * and reopened by the entry point after sign-in.
 * Signed in: works out the screen, switches a Welper account's mode when the
 * link is for the other side, then opens it above that side's home tab so
 * Back lands somewhere sensible.
 */
export default function OpenLink() {
  const t = useTranslations("mobile.links");
  const params = useLocalSearchParams<{ target?: string; to?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { status, signupCompleted, account, mode, canSwitchMode, switchMode, refreshSession } = useAuth();
  const target = useMemo(() => decodeTarget(params), [params]);
  const [plan, setPlan] = useState<LinkPlan | null>(null);
  const [failed, setFailed] = useState(false);
  const navigated = useRef(false);

  // 1. Signed out (or signup unfinished): park the link and let the entry point route.
  useEffect(() => {
    if (status === "loading" || navigated.current) return;
    if (status === "signedIn" && signupCompleted) return;
    navigated.current = true;
    // A welper profile is public: show it to a guest instead of asking to sign in.
    if (status !== "signedIn" && target && isGuestLink(target)) {
      setPendingLink(null);
      const welperId =
        target.kind === "welper" ? Promise.resolve(target.welperId) : lookups.welperIdForHandle(target.handle);
      welperId
        .then((id) => {
          router.replace("/guest");
          router.push({ pathname: "/guest/welper/[id]", params: { id, src: target.src } });
        })
        .catch(() => {
          navigated.current = false;
          setFailed(true);
        });
      return;
    }
    setPendingLink(target);
    router.replace("/");
  }, [router, signupCompleted, status, target]);

  // The account can be missing when the app started offline: load it now, or say so.
  const signedInWithoutAccount = status === "signedIn" && signupCompleted && !account;
  useEffect(() => {
    if (!signedInWithoutAccount) return;
    let cancelled = false;
    void refreshSession().then((loaded) => {
      if (!cancelled && !loaded) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshSession, signedInWithoutAccount]);

  // 2. Work out where it goes.
  useEffect(() => {
    if (status !== "signedIn" || !signupCompleted || !account || plan || failed) return;
    setPendingLink(null);
    if (!target) {
      setFailed(true);
      return;
    }
    let cancelled = false;
    planLink(target, account, mode, lookups)
      .then((next) => !cancelled && setPlan(next))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [account, failed, mode, plan, signupCompleted, status, target]);

  // 3. Switch mode if needed, then go.
  const wantedMode = plan && plan.type !== "notFound" ? plan.mode : null;
  const needsSwitch = !!wantedMode && wantedMode !== mode;
  useEffect(() => {
    if (!plan || navigated.current) return;
    if (plan.type === "notFound") {
      setFailed(true);
      return;
    }
    if (needsSwitch) {
      if (!canSwitchMode) {
        setFailed(true);
        return;
      }
      void switchMode(wantedMode!);
      return; // Runs again once `mode` changes.
    }
    navigated.current = true;
    if (plan.type === "tab") {
      router.replace(plan.path ?? homeFor(mode));
      return;
    }
    router.replace(homeFor(mode));
    if (target?.kind === "book" && guestResults(target.welperId)) {
      router.push({ pathname: "/search", params: { resume: target.welperId } });
    }
    if (plan.under) router.push(plan.under);
    router.push(plan.path);
  }, [canSwitchMode, mode, needsSwitch, plan, router, switchMode, target, wantedMode]);

  if (failed) {
    return (
      <Screen centered>
        <EmptyState icon="link-outline" title={t("notFoundTitle")} message={t("notFoundMessage")} />
        <Button
          variant="soft"
          onPress={() => {
            navigated.current = true;
            router.replace(status === "signedIn" ? homeFor(mode) : "/");
          }}
        >
          {t("goHome")}
        </Button>
      </Screen>
    );
  }

  return (
    <View
      style={[styles.center, { backgroundColor: colors.background }]}
      accessible
      accessibilityLabel={needsSwitch ? t("switching", { mode: wantedMode! }) : t("opening")}
      accessibilityState={{ busy: true }}
    >
      <ActivityIndicator color={colors.roles.primary[9]} />
      {needsSwitch ? (
        <Text color="muted" size="2">
          {t("switching", { mode: wantedMode! })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: SPACE[3] },
});
