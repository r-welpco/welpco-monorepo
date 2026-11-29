// Side-effect imports first: Intl polyfills (before any formatting), crash
// reporting, then the shared API client wiring.
import "@/lib/intl-polyfills";
import "@/lib/sentry";
import "@/lib/api";
import { installForegroundHandler } from "@/push/foreground";

import { useState } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, ToastProvider, useTheme } from "@welpco/ui-native";
import { AuthProvider, useAuth } from "@/auth/auth-context";
import { HumanCheckProvider } from "@/human-check/human-check";
import { deviceLocale, I18nProvider } from "@/i18n";
import { useWelpcoFonts } from "@/lib/fonts";
import { AppErrorBoundary } from "@/lib/app-error-boundary";
import { OfflineNotice } from "@/lib/offline-notice";
import { queryClient } from "@/lib/query-client";
import { useLaunchLink } from "@/links/use-launch-link";

installForegroundHandler();

export default function RootLayout() {
  const fontsReady = useWelpcoFonts();
  // Device language at launch; an in-app language switch can come later.
  const [locale] = useState(deviceLocale);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider locale={locale}>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <HumanCheckProvider>
                <ToastProvider>
                  <StatusBar style="auto" />
                  <AppErrorBoundary>{fontsReady ? <RootNavigator /> : <Loading />}</AppErrorBoundary>
                  <OfflineNotice />
                </ToastProvider>
              </HumanCheckProvider>
            </AuthProvider>
          </QueryClientProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * Three mutually exclusive areas (docs/mobile-phase-1-plan.md, D7):
 * signed out → welcome tour, guest browsing, login / sign-up / forgot-password; signed in with signup
 * unfinished → (signup); otherwise (app). The signed-out screens sit at the
 * root (not in a group) so Expo Router can fall back to `login` when `/`
 * is protected.
 */
function RootNavigator() {
  const { status, signupCompleted } = useAuth();
  const { colors } = useTheme();
  useLaunchLink(status);

  if (status === "loading") return <Loading />;

  const signedIn = status === "signedIn";
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    >
      {/* Entry point: redirects to the right area (see app/index.tsx). */}
      <Stack.Screen name="index" />
      {/* Links and tapped notifications; handles sign-in itself (see app/open.tsx). */}
      <Stack.Screen name="open" options={{ animation: "none" }} />
      <Stack.Protected guard={signedIn && signupCompleted}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !signupCompleted}>
        <Stack.Screen name="(signup)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        {/* First launch, then browsing without an account. */}
        <Stack.Screen name="welcome" />
        <Stack.Screen name="tour" />
        <Stack.Screen name="guest" />
        <Stack.Screen name="login" />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}

function Loading() {
  const { colors } = useTheme();
  return (
    <View style={[styles.loading, { backgroundColor: colors.background }]}>
      <ActivityIndicator color={colors.roles.primary[9]} />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
});
