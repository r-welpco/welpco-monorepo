import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";

/** Account forms (profile, address, payment methods), pushed above the tabs. */
export default function AccountLayout() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
