/**
 * "Open in Maps" for a job address: Apple Maps on iOS, the system maps
 * handler (`geo:`) on Android, Google Maps on the web as a fallback.
 */
import { Linking, Platform } from "react-native";

export function mapsUrls(address: string, os: string = Platform.OS): string[] {
  const q = encodeURIComponent(address.trim());
  const web = `https://www.google.com/maps/search/?api=1&query=${q}`;
  if (os === "ios") return [`https://maps.apple.com/?q=${q}`, web];
  if (os === "android") return [`geo:0,0?q=${q}`, web];
  return [web];
}

/** Opens the first URL the device can handle; false when none could be opened. */
export async function openInMaps(address: string): Promise<boolean> {
  for (const url of mapsUrls(address)) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      // Try the next one.
    }
  }
  return false;
}
