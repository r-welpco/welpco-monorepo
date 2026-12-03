import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { Icon, MIN_TOUCH_TARGET, RADIUS, SPACE, Text, useTheme } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { searchLocationLabel, useSearchLocation } from "./location-store";

const LOGO = require("../../../assets/welpco-mark.png") as number;

/** The Welpco mark, tinted on dark backgrounds where forest green would vanish. */
export function BrandMark({ size = 36 }: { size?: number }) {
  const { scheme, colors } = useTheme();
  return (
    <Image
      source={LOGO}
      style={{ width: size, height: size }}
      contentFit="contain"
      tintColor={scheme === "dark" ? colors.text : undefined}
      accessibilityLabel="Welpco"
    />
  );
}

/** Pill showing the search area; opens the location sheet. */
export function LocationPill({ onPress }: { onPress: () => void }) {
  const t = useTranslations("mobile.explore.location");
  const { colors } = useTheme();
  const location = useSearchLocation();
  const label = searchLocationLabel(location);
  const text = !location ? t("pillUnset") : (label ?? t("nearYouShort"));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={location ? `${t("near", { place: text })}. ${t("change")}` : t("set")}
      accessibilityHint={t("pillHint")}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: pressed ? colors.roles.neutral[3] : colors.surface, borderColor: colors.border },
      ]}
    >
      <Icon name={location?.source === "device" ? "navigate" : "location"} size={16} color="primary" />
      <Text size="2" weight="medium" numberOfLines={1} style={styles.shrink}>
        {text}
      </Text>
      <Icon name="chevron-down" size={14} color="muted" />
    </Pressable>
  );
}

/** Top row of the browse screens: mark, search area, and an optional trailing action. */
export function BrowseTopBar({ onLocationPress, trailing }: { onLocationPress: () => void; trailing?: ReactNode }) {
  return (
    <View style={styles.bar}>
      <BrandMark />
      <View style={styles.middle}>
        <LocationPill onPress={onLocationPress} />
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  middle: { flex: 1, flexDirection: "row" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["1"] + 2,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACE["3"] + 2,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    flexShrink: 1,
  },
  shrink: { flexShrink: 1 },
});
