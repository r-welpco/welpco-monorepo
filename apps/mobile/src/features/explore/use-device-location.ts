import { useCallback, useRef, useState } from "react";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { reverseGeocode } from "@welpco/api-client/services/geocode.service";
import { labelDeviceLocation, normalizePostalCode, setSearchLocation } from "./location-store";

/**
 * - idle: nothing asked yet (or last attempt succeeded)
 * - locating: waiting for permission or a fix
 * - denied: the user refused location access; Settings is the way back
 * - unavailable: location services are off or no fix could be had
 */
export type DeviceLocationStatus = "idle" | "locating" | "denied" | "unavailable";

/** A fix up to 5 minutes old is good enough to find nearby welpers. */
const MAX_FIX_AGE_MS = 5 * 60_000;

/**
 * "Use my location": asks for foreground permission, takes a coarse fix and
 * stores it as the search centre. The postal-code label is filled in
 * afterwards from the BFF's reverse geocoder; failures there are harmless.
 */
export function useDeviceLocation() {
  const [status, setStatus] = useState<DeviceLocationStatus>("idle");
  const busy = useRef(false);

  const locate = useCallback(async (): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    setStatus("locating");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setStatus("denied");
        return false;
      }
      const position =
        (await Location.getLastKnownPositionAsync({ maxAge: MAX_FIX_AGE_MS })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const { latitude, longitude } = position.coords;
      setSearchLocation({ source: "device", latitude, longitude, postalCode: null });
      setStatus("idle");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      reverseGeocode(latitude, longitude)
        .then((result) => labelDeviceLocation(latitude, longitude, normalizePostalCode(result.postalCode)))
        .catch(() => undefined);
      return true;
    } catch {
      setStatus("unavailable");
      return false;
    } finally {
      busy.current = false;
    }
  }, []);

  const reset = useCallback(() => setStatus("idle"), []);

  return { status, locate, reset };
}
