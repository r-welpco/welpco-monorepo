import type { Metadata } from "next";

/**
 * Bare pages embedded by the mobile app in a WebView. No site chrome, never
 * indexed. Kept outside `[locale]` so the proxy's locale redirects don't apply.
 */
export const metadata: Metadata = {
  title: "Welpco",
  robots: { index: false, follow: false },
};

export default function EmbedLayout({ children }: { children: React.ReactNode }) {
  return children;
}
