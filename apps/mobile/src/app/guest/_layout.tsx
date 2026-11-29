import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";
import { BrowseScopeProvider } from "@/features/guest/browse-scope";

/**
 * Browsing without an account: explore, search and welper profiles. The same
 * screens as the signed-in app, scoped so their links stay inside `/guest`
 * and booking asks for an account.
 */
export default function GuestLayout() {
  const { colors } = useTheme();
  return (
    <BrowseScopeProvider value="guest">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </BrowseScopeProvider>
  );
}
