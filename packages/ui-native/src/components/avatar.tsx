import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, RADIUS } from "../theme/tokens";
import { Icon } from "./icon";
import { Text } from "./text";

export type AvatarSize = "1" | "2" | "3" | "4" | "5" | "6";

/** Diameter (pt) per size: 24 · 32 · 40 · 48 · 64 · 96. */
export const AVATAR_SIZE: Record<AvatarSize, number> = {
  "1": 24,
  "2": 32,
  "3": 40,
  "4": 48,
  "5": 64,
  "6": 96,
};

export interface AvatarProps {
  /** Person's display name: used for initials and the spoken label. */
  name: string;
  /** Photo URL. Missing or failing images fall back to initials. */
  uri?: string | null;
  size?: AvatarSize;
  /** Green check overlay for identity-verified welpers (bible §20.1). */
  verified?: boolean;
  /** Spoken suffix when verified, e.g. "verified". */
  verifiedLabel?: string;
  /** Hide from screen readers when a nearby label already names the person. */
  decorative?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Up to two initials from the first and last words, locale-safe. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toLocaleUpperCase();
}

const TINTS: readonly SemanticRole[] = ["primary", "info", "warning", "success", "neutral"];

/** Stable tint per name so the same person always gets the same color. */
function tintFor(name: string): SemanticRole {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length];
}

export function Avatar({
  name,
  uri,
  size = "3",
  verified = false,
  verifiedLabel,
  decorative = false,
  style,
}: AvatarProps) {
  const { colors } = useTheme();
  // Remember which URL failed, so a new `uri` gets a fresh attempt.
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const diameter = AVATAR_SIZE[size];
  const tint = colors.roles[tintFor(name)];
  const showImage = !!uri && failedUri !== uri;
  const badge = Math.max(14, Math.round(diameter * 0.32));
  const label = verified && verifiedLabel ? `${name}, ${verifiedLabel}` : name;

  return (
    <View
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : "image"}
      accessibilityLabel={decorative ? undefined : label}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}
      style={[{ width: diameter, height: diameter }, style]}
    >
      <View
        style={[
          styles.circle,
          { width: diameter, height: diameter, backgroundColor: tint[4], borderColor: tint[6] },
        ]}
      >
        {showImage ? (
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            recyclingKey={uri}
            onError={() => setFailedUri(uri ?? null)}
          />
        ) : (
          <Text
            // Initials are drawn at a size proportional to the circle, not the
            // text scale, so they always fit.
            allowFontScaling={false}
            style={{
              color: tint[11],
              fontFamily: FONT_FAMILY.medium,
              fontSize: Math.round(diameter * 0.38),
              lineHeight: Math.round(diameter * 0.5),
            }}
          >
            {initialsFor(name)}
          </Text>
        )}
      </View>
      {verified ? (
        <View
          style={[
            styles.verified,
            {
              width: badge + 4,
              height: badge + 4,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Icon name="checkmark-circle" size={badge} color={colors.roles.success[9]} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  verified: {
    position: "absolute",
    right: -2,
    bottom: -2,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
