import { ActivityIndicator, Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "../theme/theme-provider";
import { DURATION, RADIUS, SPACE } from "../theme/tokens";
import { Icon, IconButton } from "./icon";
import { usePressScale, useReducedMotion } from "./internal";
import { Text } from "./text";

export type PhotoTileStatus = "idle" | "uploading" | "error";

export interface PhotoTileProps {
  /** Local file URI or remote URL. */
  uri: string;
  /** Spoken description, e.g. "Photo 2 of 4". */
  accessibilityLabel: string;
  status?: PhotoTileStatus;
  /** 0..1 upload progress; shows a bar while uploading when provided. */
  progress?: number;
  /** Shows a remove button in the corner (hidden while uploading). */
  onRemove?: () => void;
  removeLabel?: string;
  /** Tap on the error overlay. */
  onRetry?: () => void;
  /** Short overlay text in the error state, e.g. "Tap to retry". */
  retryLabel?: string;
  /** Tap the photo (e.g. open a preview). Ignored while uploading or failed. */
  onPress?: () => void;
  /** Side length in points (default 96). */
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** Square photo thumbnail for evidence pickers, with upload and error states. */
export function PhotoTile({
  uri,
  accessibilityLabel,
  status = "idle",
  progress,
  onRemove,
  removeLabel,
  onRetry,
  retryLabel,
  onPress,
  size = 96,
  style,
}: PhotoTileProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const press = usePressScale(0.96);
  const uploading = status === "uploading";
  const failed = status === "error";
  const action = failed ? onRetry : uploading ? undefined : onPress;

  return (
    <View style={[{ width: size, height: size }, style]}>
      <Pressable
        onPress={action}
        disabled={!action}
        onPressIn={press.handlers.onPressIn}
        onPressOut={press.handlers.onPressOut}
        accessibilityRole={action ? "button" : "image"}
        accessibilityLabel={failed && retryLabel ? `${accessibilityLabel}. ${retryLabel}` : accessibilityLabel}
        accessibilityState={{ busy: uploading, disabled: !action }}
      >
        <Animated.View
          style={[
            styles.tile,
            { width: size, height: size, backgroundColor: colors.roles.neutral[4], borderColor: colors.border },
            failed ? { borderColor: colors.roles.danger[8], borderWidth: 1 } : null,
            press.style,
          ]}
        >
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={reduced ? 0 : DURATION.fast} recyclingKey={uri} />

          {uploading ? (
            <View style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: "rgba(0, 0, 0, 0.42)" }]}>
              <ActivityIndicator color="#ffffff" />
              {progress != null ? (
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` },
                    ]}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {failed ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.overlay,
                { backgroundColor: "rgba(0, 0, 0, 0.55)" },
              ]}
            >
              <Icon name={onRetry ? "refresh" : "alert-circle"} size={24} color="#ffffff" />
              {retryLabel ? (
                <Text size="1" weight="medium" align="center" numberOfLines={2} style={styles.overlayText}>
                  {retryLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Animated.View>
      </Pressable>

      {onRemove && removeLabel && !uploading ? (
        <IconButton
          icon="close"
          variant="overlay"
          size="1"
          accessibilityLabel={removeLabel}
          onPress={onRemove}
          style={styles.remove}
        />
      ) : null}
    </View>
  );
}

export interface PhotoAddTileProps {
  /** e.g. "Add photo". Shown under the icon and spoken. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** Dashed "add" tile that sits at the end of a row of `PhotoTile`s. */
export function PhotoAddTile({ label, onPress, disabled = false, size = 96, style }: PhotoAddTileProps) {
  const { colors } = useTheme();
  const press = usePressScale(0.96);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={press.handlers.onPressIn}
      onPressOut={press.handlers.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={style}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.tile,
            styles.add,
            {
              width: size,
              height: size,
              borderColor: colors.roles.primary[7],
              backgroundColor: pressed ? colors.roles.primary[3] : colors.roles.primary[2],
              opacity: disabled ? 0.45 : 1,
            },
            press.style,
          ]}
        >
          <Icon name="camera-outline" size={24} color={colors.roles.primary[11]} />
          <Text size="1" weight="medium" color="primary" align="center" numberOfLines={2}>
            {label}
          </Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: RADIUS.medium,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  overlay: {
    alignItems: "center",
    justifyContent: "center",
    gap: SPACE["2"],
    padding: SPACE["2"],
  },
  overlayText: { color: "#ffffff" },
  progressTrack: {
    width: "70%",
    height: 3,
    borderRadius: RADIUS.full,
    backgroundColor: "rgba(255, 255, 255, 0.3)",
    overflow: "hidden",
  },
  progressFill: { height: "100%", backgroundColor: "#ffffff", borderRadius: RADIUS.full },
  remove: { position: "absolute", top: SPACE["1"], right: SPACE["1"] },
  add: {
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACE["1"],
    padding: SPACE["2"],
  },
});
