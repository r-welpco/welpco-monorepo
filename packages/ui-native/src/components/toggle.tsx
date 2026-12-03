import { Switch, type SwitchProps } from "react-native";
import { useTheme } from "../theme/theme-provider";

export interface ToggleProps extends Omit<SwitchProps, "trackColor" | "thumbColor" | "ios_backgroundColor"> {
  /** Required: a switch has no visible label of its own. */
  accessibilityLabel: string;
}

/** The platform switch in brand colours. */
export function Toggle({ accessibilityLabel, ...rest }: ToggleProps) {
  const { colors } = useTheme();
  const off = colors.roles.neutral[6];
  return (
    <Switch
      {...rest}
      accessibilityLabel={accessibilityLabel}
      trackColor={{ true: colors.roles.primary[9], false: off }}
      ios_backgroundColor={off}
      thumbColor="#ffffff"
    />
  );
}
