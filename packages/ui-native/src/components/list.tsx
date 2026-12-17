import { Children, createContext, Fragment, isValidElement, use, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { SemanticRole } from "../theme/colors";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, CARD_SHADOW, RADIUS, SPACE } from "../theme/tokens";
import { Divider } from "./divider";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";

/** Side length of the tinted icon tile `ListItem` draws for `icon`. */
export const LIST_ICON_TILE = 40;
/** Separator inset that lines up with row text when rows use `icon`. */
export const LIST_ICON_INSET = SPACE["4"] + LIST_ICON_TILE + SPACE["3"];

const InSectionContext = createContext(false);

export interface ListItemProps {
  title: string;
  titleWeight?: "medium" | "semibold";
  subtitle?: string;
  /** Lines of subtitle before truncating (default 2). */
  subtitleLines?: number;
  /** Shortcut for a tinted rounded icon tile (iOS Settings style). */
  icon?: IconName;
  iconColor?: SemanticRole;
  /** Custom leading content, e.g. an `Avatar`. Wins over `icon`. */
  leading?: ReactNode;
  /** Muted trailing value, e.g. "English" or "$24.00". */
  value?: string;
  /** Custom trailing content, e.g. a `Badge`. Shown before the chevron. */
  trailing?: ReactNode;
  /** Defaults to true when the row is pressable. */
  chevron?: boolean;
  /** For rows that disclose content in place. */
  expanded?: boolean;
  /** Danger-colored title, e.g. "Sign out" or "Remove card". */
  destructive?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * One row: leading slot, title/subtitle, trailing value/slot and chevron.
 * Grows with Dynamic Type (min 44pt, never a fixed height). Inside a
 * `ListSection` it sits on the grouped surface; elsewhere it's a flat row.
 */
export function ListItem({
  title,
  titleWeight = "medium",
  subtitle,
  subtitleLines = 2,
  icon,
  iconColor = "primary",
  leading,
  value,
  trailing,
  chevron,
  expanded,
  destructive = false,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  style,
}: ListItemProps) {
  const { colors } = useTheme();
  const inSection = use(InSectionContext);
  const pressable = !!onPress;
  const showChevron = chevron ?? pressable;
  const tint = colors.roles[iconColor];

  const lead =
    leading ??
    (icon ? (
      <View style={[styles.tile, { backgroundColor: tint[3] }]}>
        <Icon name={icon} size={20} color={tint[11]} />
      </View>
    ) : null);

  const label =
    accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(", ");

  const content = (pressed: boolean) => (
    <View
      style={[
        styles.row,
        {
          backgroundColor: pressed
            ? colors.roles.neutral[inSection ? 4 : 3]
            : inSection
              ? colors.surface
              : "transparent",
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {lead ? <View style={styles.leading}>{lead}</View> : null}
      <View style={styles.body}>
        <Text weight={titleWeight} color={destructive ? "danger" : "default"}>
          {title}
        </Text>
        {subtitle ? (
          <Text size="2" color="muted" numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value || trailing || showChevron ? (
        <View style={styles.trailing}>
          {value ? (
            <Text color="muted" numberOfLines={1} style={styles.value}>
              {value}
            </Text>
          ) : null}
          {trailing}
          {showChevron ? <Icon name={expanded === undefined ? "chevron-forward" : expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.roles.neutral[8]} /> : null}
        </View>
      ) : null}
    </View>
  );

  if (!pressable) {
    return (
      <View accessible accessibilityLabel={label}>
        {content(false)}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, expanded }}
      unstable_pressDelay={60}
    >
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

export interface ListSectionProps {
  /** Short heading above the group, sentence case. */
  header?: string;
  /** Explanatory note below the group. */
  footer?: string;
  /** Separator inset; use `LIST_ICON_INSET` when rows have `icon` tiles. */
  separatorInset?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Grouped, inset list with hairline separators between rows (iOS Settings feel). */
export function ListSection({
  header,
  footer,
  separatorInset = SPACE["4"],
  children,
  style,
}: ListSectionProps) {
  const { colors, scheme } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.section, style]}>
      {header ? (
        <Text size="2" weight="medium" color="muted" accessibilityRole="header" style={styles.header}>
          {header}
        </Text>
      ) : null}
      <View
        style={[
          styles.group,
          { backgroundColor: colors.surface, borderColor: colors.border },
          scheme === "light" ? styles.raised : null,
        ]}
      >
        <InSectionContext value={true}>
          {rows.map((row, i) => (
            <Fragment key={row.key ?? i}>
              {i > 0 ? <Divider inset={separatorInset} /> : null}
              {row}
            </Fragment>
          ))}
        </InSectionContext>
      </View>
      {footer ? (
        <Text size="1" color="muted" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    minHeight: MIN_TOUCH_TARGET + SPACE["2"],
    paddingHorizontal: SPACE["4"],
    paddingVertical: SPACE["3"],
  },
  leading: { alignSelf: "center" },
  tile: {
    width: LIST_ICON_TILE,
    height: LIST_ICON_TILE,
    borderRadius: RADIUS.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { flex: 1, gap: SPACE["1"] },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["2"],
    flexShrink: 1,
    maxWidth: "50%",
  },
  value: { fontVariant: ["tabular-nums"], flexShrink: 1, textAlign: "right" },
  section: { gap: SPACE["2"] },
  header: { paddingHorizontal: SPACE["2"], letterSpacing: -0.25 },
  footer: { paddingHorizontal: SPACE["4"] },
  group: {
    borderRadius: RADIUS.large,
    borderWidth: 1,
    overflow: "hidden",
  },
  raised: { boxShadow: CARD_SHADOW },
});
