/**
 * Kit-internal helpers (not exported from the package): motion, haptics and
 * color resolution shared by several components.
 */
import { useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";
import * as Haptics from "expo-haptics";
import type { SemanticRole, ThemeColors } from "../theme/colors";
import { DURATION } from "../theme/tokens";

/*
 * One shared subscription to the OS "Reduce motion" setting, so long lists of
 * pressable rows don't each register their own listener.
 */
let reduceMotion = false;
const motionListeners = new Set<() => void>();
let motionSubscription: { remove: () => void } | null = null;

function subscribeReducedMotion(listener: () => void) {
  motionListeners.add(listener);
  if (!motionSubscription) {
    const update = (value: boolean) => {
      reduceMotion = value;
      motionListeners.forEach((l) => l());
    };
    AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => {});
    motionSubscription = AccessibilityInfo.addEventListener("reduceMotionChanged", update);
  }
  return () => {
    motionListeners.delete(listener);
    if (motionListeners.size === 0 && motionSubscription) {
      motionSubscription.remove();
      motionSubscription = null;
    }
  };
}

/** Mirrors the OS "Reduce motion" setting (bible §10.3). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, () => reduceMotion);
}

/** Fire-and-forget haptics: never throw (simulators, web, older Androids). */
export const haptic = {
  selection: () => {
    Haptics.selectionAsync().catch(() => {});
  },
  light: () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  notify: (tone: "success" | "warning" | "error") => {
    const type = {
      success: Haptics.NotificationFeedbackType.Success,
      warning: Haptics.NotificationFeedbackType.Warning,
      error: Haptics.NotificationFeedbackType.Error,
    }[tone];
    Haptics.notificationAsync(type).catch(() => {});
  },
};

/**
 * Subtle press-down scale (transform only, native driver — bible §10.4).
 * Spread `handlers` on a Pressable and apply `style` to an Animated.View.
 */
export function usePressScale(to = 0.97) {
  const [scale] = useState(() => new Animated.Value(1));
  const reduced = useReducedMotion();
  const animate = (value: number) =>
    Animated.timing(scale, {
      toValue: value,
      duration: DURATION.fast,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  return {
    style: { transform: [{ scale }] },
    handlers: {
      onPressIn: () => {
        if (!reduced) animate(to);
      },
      onPressOut: () => {
        if (!reduced) animate(1);
      },
    },
  };
}

const ROLES: readonly string[] = ["primary", "neutral", "info", "success", "warning", "danger"];

export function isRole(value: string): value is SemanticRole {
  return ROLES.includes(value);
}

/**
 * Foreground color for icons and glyphs: "default" | "muted" | a semantic role
 * (step 11, like `Text`) | "contrast" (white on solids) | a raw color string.
 */
export function resolveForeground(colors: ThemeColors, color: string): string {
  if (color === "default") return colors.text;
  if (color === "muted") return colors.textMuted;
  if (color === "onBrand") return colors.onBrandSurface;
  if (color === "onBrandMuted") return colors.onBrandSurfaceMuted;
  if (color === "onAccent") return colors.onAccentSurface;
  if (isRole(color)) return colors.roles[color][11];
  return color;
}
