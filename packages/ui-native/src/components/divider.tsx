import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { SPACE, type SpaceToken } from "../theme/tokens";

export interface DividerProps {
  /** Leading inset in points, e.g. to align with row text in a list. */
  inset?: number;
  /** Vertical margin around a horizontal divider (or horizontal for vertical). */
  spacing?: SpaceToken;
  vertical?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Hairline separator in the default border color (bible §12.2, §19.2). */
export function Divider({ inset = 0, spacing, vertical = false, style }: DividerProps) {
  const { colors } = useTheme();
  const margin = spacing ? SPACE[spacing] : 0;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        vertical
          ? { width: StyleSheet.hairlineWidth, alignSelf: "stretch", marginHorizontal: margin }
          : { height: StyleSheet.hairlineWidth, marginLeft: inset, marginVertical: margin },
        { backgroundColor: colors.border },
        style,
      ]}
    />
  );
}
