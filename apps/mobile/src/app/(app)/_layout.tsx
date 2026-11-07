import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";

export const unstable_settings = { initialRouteName: "home" };

export default function AppLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
  );
}
