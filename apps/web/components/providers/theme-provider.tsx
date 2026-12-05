"use client";

import { Theme } from "@radix-ui/themes";
import { useEffect, useSyncExternalStore } from "react";
import {
  getSystemColorSchemeDark,
  resolveAppearance,
  subscribeSystemColorScheme,
} from "@/lib/personalization/resolve-appearance";
import { usePersonalizationStore } from "@/stores/personalizationStore";

const subscribeNever = () => () => {};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // The saved preference lives in localStorage, which the server cannot see.
  // Hydrate with the server's defaults, then switch, so the markup matches and
  // the theme class is actually updated.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const themeMode = usePersonalizationStore((s) => s.themeMode);
  const translucentTheme = usePersonalizationStore((s) => s.translucentTheme);
  const systemDark = useSyncExternalStore(
    subscribeSystemColorScheme,
    getSystemColorSchemeDark,
    () => false,
  );
  const appearance = hydrated ? resolveAppearance(themeMode, systemDark) : "light";

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute("data-theme", appearance);
    document.documentElement.style.colorScheme = appearance;
  }, [appearance, hydrated]);

  return (
    <Theme
      appearance={appearance}
      accentColor="grass"
      panelBackground={!hydrated || translucentTheme ? "translucent" : "solid"}
    >
      {children}
    </Theme>
  );
}
