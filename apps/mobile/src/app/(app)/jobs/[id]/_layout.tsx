import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";

/** One job (Welper side): detail pushes; finishing the job is a modal task. */
export default function JobLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="finish" options={{ presentation: "modal" }} />
      <Stack.Screen name="problem" />
      <Stack.Screen name="answer" options={{ presentation: "modal" }} />
    </Stack>
  );
}
