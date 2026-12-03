import {
  Geist_300Light,
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
  Geist_700Bold,
  useFonts,
} from "@expo-google-fonts/geist";

/**
 * Loads the Geist faces `@welpco/ui-native` maps its weights to (FONT_FAMILY).
 * Returns true once ready, or if loading failed (system font fallback).
 */
export function useWelpcoFonts(): boolean {
  const [loaded, error] = useFonts({
    Geist_300Light,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
  });
  return loaded || !!error;
}
