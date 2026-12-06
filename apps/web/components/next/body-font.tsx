import { Inter_Tight } from "next/font/google";

/** Brand body font, the same face the marketing site uses for text. */
const bodyFont = Inter_Tight({ subsets: ["latin"], display: "swap" });

/**
 * Exposes the font to the whole document while a redesigned frame is mounted,
 * so dialogs and menus rendered outside the frame use it too.
 */
export function NextBodyFont() {
  return <style>{`:root{--nx-font-body:${bodyFont.style.fontFamily}}`}</style>;
}
