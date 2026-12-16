"use client";

import { Theme, DropdownMenu } from "@radix-ui/themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { ThemeProvider, useTheme } from "next-themes";

export function AdminThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" storageKey="welpco-admin-theme" defaultTheme="system" disableTransitionOnChange>
      <Theme accentColor="green" grayColor="sage" panelBackground="solid">
        {children}
      </Theme>
    </ThemeProvider>
  );
}

const modes = [
  { value: "system", label: "Use system setting", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

export function AppearanceMenu() {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <button type="button" className="admin-icon appearance-trigger" aria-label="Appearance" title="Appearance">
          <Sun size={19} className="day-icon" /><Moon size={19} className="night-icon" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" size="2">
        <DropdownMenu.Label>Appearance</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={theme} onValueChange={setTheme}>
          {modes.map(({ value, label, Icon }) => (
            <DropdownMenu.RadioItem key={value} value={value}><Icon size={16} /> {label}</DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
