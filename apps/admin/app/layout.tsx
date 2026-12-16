import { Geist } from "next/font/google";
import type { Metadata } from "next";
import { SessionProvider } from "next-auth/react";
import { AdminThemeProvider } from "@/components/providers/admin-theme-provider";
import { AdminTimeZoneProvider } from "@/components/providers/admin-time-zone-provider";
import { QueryProvider } from "@/lib/providers/query-provider";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import "./admin-theme.css";
import "./workspace.css";

const geist = Geist({ subsets: ["latin"], variable: "--geist" });

export const metadata: Metadata = {
  title: { default: "Welpco Admin", template: "%s · Welpco Admin" },
  description: "Platform administration",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html className={geist.variable} lang="en" suppressHydrationWarning>
      <body>
        <AdminThemeProvider>
          <AdminTimeZoneProvider>
            <SessionProvider
              refetchInterval={4 * 60}
              refetchOnWindowFocus={true}
              refetchWhenOffline={false}
            >
              <QueryProvider>{children}</QueryProvider>
            </SessionProvider>
          </AdminTimeZoneProvider>
        </AdminThemeProvider>
      </body>
    </html>
  );
}
