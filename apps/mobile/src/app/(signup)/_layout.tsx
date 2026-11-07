import { Stack } from "expo-router";
import { useTheme } from "@welpco/ui-native";

/**
 * Unfinished signup. The root `index` route sends the user to the BFF's next
 * required step on entry; afterwards each screen navigates itself.
 */
export default function SignupLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // Steps are replaced, not stacked; Back goes through StepHeader.
        gestureEnabled: false,
        animation: "fade",
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
