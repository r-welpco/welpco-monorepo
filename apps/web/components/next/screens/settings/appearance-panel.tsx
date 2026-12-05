"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { Chips, Section, Switch } from "@/components/next/ui";
import { usePersonalizationSettingsLabels } from "@/lib/i18n/use-dashboard-labels";
import { usePersonalizationStore, type ThemeMode } from "@/stores/personalizationStore";

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon } as const;
const THEME_ORDER: readonly ThemeMode[] = ["system", "light", "dark"];

/**
 * Theme and translucent-panel preferences. Reads and writes the same stored
 * preferences as the classic personalization card. Loaded client-only because
 * the store is hydrated from localStorage.
 */
export function AppearancePanel() {
  const t = useTranslations("next.settings");
  const labels = usePersonalizationSettingsLabels();
  const themeMode = usePersonalizationStore((s) => s.themeMode);
  const translucentTheme = usePersonalizationStore((s) => s.translucentTheme);
  const setThemeMode = usePersonalizationStore((s) => s.setThemeMode);
  const setTranslucentTheme = usePersonalizationStore((s) => s.setTranslucentTheme);

  return (
    <>
      <Section title={labels.themeMode}>
        <Chips<ThemeMode>
          label={labels.themeMode}
          value={themeMode}
          onChange={setThemeMode}
          options={THEME_ORDER.map((mode) => {
            const Icon = THEME_ICONS[mode];
            return {
              value: mode,
              label: (
                <>
                  <Icon size={16} aria-hidden />
                  {labels.theme[mode].name}
                </>
              ),
            };
          })}
        />
        <p className="nx-muted" style={{ margin: 0 }} role="status">
          {labels.theme[themeMode].description}
        </p>
      </Section>

      <section className="nx-card nx-card-pad nx-settings-switch-card">
        <div className="nx-settings-switch-text">
          <h2 className="nx-h2">{labels.translucentTheme}</h2>
          <span className="nx-muted">{t("translucentHint")}</span>
        </div>
        <Switch
          checked={translucentTheme}
          onChange={setTranslucentTheme}
          label={labels.translucentTheme}
        />
      </section>
    </>
  );
}
