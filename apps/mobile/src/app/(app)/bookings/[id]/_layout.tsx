import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";

/**
 * One booking: detail and receipt push; review and "report a problem" are
 * modal tasks on top of it.
 */
export default function BookingLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="receipt" />
      <Stack.Screen name="review" options={{ presentation: "modal" }} />
      <Stack.Screen name="report" options={{ presentation: "modal" }} />
      <Stack.Screen name="problem" />
      <Stack.Screen name="answer" options={{ presentation: "modal" }} />
    </Stack>
  );
}
