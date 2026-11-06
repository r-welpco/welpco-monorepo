import { useState, type ComponentRef, type Ref } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, FORM_SPACING, RADIUS, SPACE, TEXT_SIZE } from "../theme/tokens";
import { Text } from "./text";

/** Instance type for `ref` (e.g. to move focus to the next field). */
export type TextFieldRef = ComponentRef<typeof TextInput>;

export interface TextFieldProps extends TextInputProps {
  /** Medium-weight label above the control (bible §16.0). */
  label: string;
  required?: boolean;
  helper?: string;
  /** Specific, actionable message (bible §16.2). Replaces the helper. */
  error?: string | null;
  /** One size per form: "2" (40pt) or "3" (48pt, default on mobile). */
  size?: "2" | "3";
  ref?: Ref<TextFieldRef>;
}

const HEIGHT = { "2": 40, "3": 48 } as const;

export function TextField({
  ref,
  label,
  required,
  helper,
  error,
  size = "3",
  onFocus,
  onBlur,
  style,
  ...rest
}: TextFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const danger = colors.roles.danger;
  const primary = colors.roles.primary;

  const borderColor = error ? danger[8] : focused ? primary[8] : colors.borderStrong;

  return (
    <View style={styles.field}>
      <Text size="2" weight="medium" style={styles.label}>
        {label}
        {required ? (
          <Text
            size="2"
            weight="medium"
            color="danger"
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {" *"}
          </Text>
        ) : null}
      </Text>
      <TextInput
        ref={ref}
        {...rest}
        accessibilityLabel={rest.accessibilityLabel ?? (required ? `${label}, required` : label)}
        accessibilityHint={error ?? helper ?? rest.accessibilityHint}
        placeholderTextColor={colors.roles.neutral[10]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            // Font size only: a lineHeight on single-line TextInput clips text on iOS.
            fontSize: TEXT_SIZE["3"].fontSize,
            minHeight: HEIGHT[size],
            fontFamily: FONT_FAMILY.regular,
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor,
            // Focus/error ring: 2px total, the only place 2px is allowed (bible §12.2).
            outlineColor: borderColor,
            outlineWidth: focused || error ? 1 : 0,
          },
          style,
        ]}
      />
      {error ? (
        <Text
          size="2"
          color="danger"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.helper}
        >
          {error}
        </Text>
      ) : helper ? (
        <Text size="2" color="muted" style={styles.helper}>
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 0 },
  label: { marginBottom: FORM_SPACING.labelGap },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.medium,
    paddingHorizontal: SPACE["3"],
  },
  helper: { marginTop: FORM_SPACING.helperGap },
});
