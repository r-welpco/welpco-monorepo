import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { DURATION, PAGE_GUTTER, RADIUS, SPACE } from "../theme/tokens";
import { Icon, IconButton, type IconName } from "./icon";
import { haptic, useReducedMotion } from "./internal";
import { Text } from "./text";

export type ToastTone = Extract<SemanticRole, "neutral" | "info" | "success" | "warning" | "danger">;

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  /** Defaults to a glyph per tone (none for neutral). */
  icon?: IconName;
  /**
   * Auto-dismiss delay in ms. Defaults to 4000, except danger toasts, which
   * stay until dismissed (bible §17.2). Pass null to keep any toast up.
   */
  duration?: number | null;
}

export interface ToastApi {
  /** Shows a toast, replacing any visible one. Returns its id. */
  show: (options: ToastOptions) => number;
  /** Hides the visible toast (or only the one with `id`). */
  dismiss: (id?: number) => void;
}

interface ToastItem extends Required<Pick<ToastOptions, "message" | "tone">> {
  id: number;
  icon?: IconName;
  duration: number | null;
}

const DEFAULT_ICON: Partial<Record<ToastTone, IconName>> = {
  info: "information-circle",
  success: "checkmark-circle",
  warning: "warning",
  danger: "alert-circle",
};

const ToastContext = createContext<ToastApi | null>(null);

const NOOP_API: ToastApi = {
  show: () => {
    if (__DEV__) console.warn("useToast(): no <ToastProvider> above this component.");
    return -1;
  },
  dismiss: () => {},
};

/** Access the toast API. Mount `ToastProvider` once near the app root. */
export function useToast(): ToastApi {
  return use(ToastContext) ?? NOOP_API;
}

export interface ToastProviderProps {
  children: ReactNode;
  /** Label for the close button on sticky toasts, e.g. "Dismiss". */
  dismissLabel?: string;
}

/**
 * Hosts one toast at a time as a banner under the top safe area. New toasts
 * replace the current one (bible §17.2 "collapse"). Tap or swipe up to dismiss.
 */
export function ToastProvider({ children, dismissLabel = "Dismiss" }: ToastProviderProps) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const nextId = useRef(1);
  const hideRef = useRef<((id?: number) => void) | null>(null);

  const show = useCallback((options: ToastOptions) => {
    const id = nextId.current++;
    const tone = options.tone ?? "neutral";
    setToast({
      id,
      message: options.message,
      tone,
      icon: options.icon ?? DEFAULT_ICON[tone],
      duration: options.duration !== undefined ? options.duration : tone === "danger" ? null : 4000,
    });
    return id;
  }, []);

  const dismiss = useCallback((id?: number) => hideRef.current?.(id), []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext value={api}>
      <View style={styles.flex}>
        {children}
        {toast ? (
          <ToastBanner
            key={toast.id}
            toast={toast}
            dismissLabel={dismissLabel}
            registerHide={(fn) => {
              hideRef.current = fn;
            }}
            onHidden={() => setToast((t) => (t?.id === toast.id ? null : t))}
          />
        ) : null}
      </View>
    </ToastContext>
  );
}

function ToastBanner({
  toast,
  dismissLabel,
  registerHide,
  onHidden,
}: {
  toast: ToastItem;
  dismissLabel: string;
  registerHide: (fn: (id?: number) => void) => void;
  onHidden: () => void;
}) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [enter] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiding = useRef(false);
  const tint = colors.roles[toast.tone];

  const hide = useCallback(
    (id?: number) => {
      if (hiding.current || (id !== undefined && id !== toast.id)) return;
      hiding.current = true;
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(enter, {
        toValue: 0,
        duration: DURATION.standard,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(() => onHidden());
    },
    [enter, onHidden, toast.id],
  );

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (toast.duration != null) timer.current = setTimeout(() => hide(), toast.duration);
  }, [hide, toast.duration]);

  useEffect(() => {
    registerHide(hide);
    Animated.spring(enter, {
      toValue: 1,
      useNativeDriver: true,
      damping: 20,
      stiffness: 220,
    }).start();
    schedule();
    if (toast.tone === "success") haptic.notify("success");
    else if (toast.tone === "danger") haptic.notify("error");
    else if (toast.tone === "warning") haptic.notify("warning");
    // Android reads the live region; iOS needs an explicit announcement.
    if (Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(toast.message);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // Runs once per toast (the banner is keyed by id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dy) > 6,
      onPanResponderGrant: () => {
        if (timer.current) clearTimeout(timer.current);
      },
      onPanResponderMove: (_e, g) => drag.setValue(g.dy < 0 ? g.dy : g.dy / 4),
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -24 || g.vy < -0.5) {
          hideLatest.current();
        } else {
          Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
          scheduleRef.current();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
        scheduleRef.current();
      },
    }),
  );
  // PanResponder is created once; read the latest callbacks through refs.
  const hideLatest = useRef(() => hide());
  const scheduleRef = useRef(schedule);
  useEffect(() => {
    hideLatest.current = () => hide();
    scheduleRef.current = schedule;
  }, [hide, schedule]);

  const offset = -(insets.top + 96);
  // Reduced motion: fade only, no slide.
  const translateY = reduced
    ? drag
    : Animated.add(enter.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }), drag);
  const sticky = toast.duration == null;

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + SPACE["2"] }]}>
      <Animated.View
        {...pan.panHandlers}
        accessibilityLiveRegion="polite"
        style={{ opacity: enter, transform: [{ translateY }] }}
      >
        <Pressable
          onPress={() => hide()}
          accessibilityRole={toast.tone === "danger" || toast.tone === "warning" ? "alert" : "text"}
          accessibilityLabel={toast.message}
          accessibilityActions={[{ name: "dismiss", label: dismissLabel }]}
          onAccessibilityAction={() => hide()}
          style={[
            styles.toast,
            {
              backgroundColor: scheme === "light" ? colors.surface : colors.roles.neutral[3],
              borderColor: scheme === "light" ? colors.border : colors.roles.neutral[6],
            },
          ]}
        >
          {toast.icon ? (
            <Icon name={toast.icon} size={22} color={toast.tone === "neutral" ? colors.text : tint[11]} />
          ) : null}
          <Text size="2" weight="medium" style={styles.message}>
            {toast.message}
          </Text>
          {sticky ? (
            <IconButton
              icon="close"
              size="2"
              accessibilityLabel={dismissLabel}
              onPress={() => hide()}
              style={styles.close}
            />
          ) : null}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  host: {
    position: "absolute",
    left: PAGE_GUTTER,
    right: PAGE_GUTTER,
    alignItems: "center",
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    maxWidth: 560,
    minHeight: 52,
    paddingLeft: SPACE["4"],
    paddingRight: SPACE["4"],
    paddingVertical: SPACE["3"],
    borderRadius: RADIUS.large,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: "0 8px 24px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.08)",
  },
  message: { flexShrink: 1 },
  close: { marginVertical: -SPACE["2"], marginRight: -SPACE["2"] },
});
