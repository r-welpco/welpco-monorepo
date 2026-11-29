import { createContext, use, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { buildColors, type ColorScheme, type ThemeColors } from "./colors";

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
}

const LIGHT: Theme = { scheme: "light", colors: buildColors("light") };
const DARK: Theme = { scheme: "dark", colors: buildColors("dark") };

const ThemeContext = createContext<Theme>(LIGHT);

/**
 * Follows the device appearance (bible §5.4: every surface works in both).
 * Pass `scheme` to force one, e.g. in tests.
 */
export function ThemeProvider({
  children,
  scheme,
}: {
  children: ReactNode;
  scheme?: ColorScheme;
}) {
  const system = useColorScheme();
  const resolved: ColorScheme = scheme ?? (system === "dark" ? "dark" : "light");
  const theme = useMemo(() => (resolved === "dark" ? DARK : LIGHT), [resolved]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

export function useTheme(): Theme {
  return use(ThemeContext);
}
