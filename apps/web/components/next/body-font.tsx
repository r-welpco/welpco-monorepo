import { Geist } from "next/font/google";

/** Body font of the signed-in product: the same face the mobile app is set in. */
const bodyFont = Geist({ subsets: ["latin"], display: "swap" });

/**
 * Exposes the font to the whole document while a redesigned frame is mounted,
 * so dialogs and menus rendered outside the frame use it too.
 */
export function NextBodyFont() {
  return <style>{`:root{--nx-font-body:${bodyFont.style.fontFamily}}`}</style>;
}
