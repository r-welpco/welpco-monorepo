import { useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, RADIUS, SPACE, TEXT_SIZE } from "../theme/tokens";
import { FieldShell, useFieldBorder } from "./field-shell";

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
  /** Control rendered inside the field, after the text (e.g. a show/hide toggle). */
  trailing?: ReactNode;
  /** Right-aligned note on the helper row. */
  aside?: string;
  ref?: Ref<TextFieldRef>;
}

export const FIELD_HEIGHT = { "2": 40, "3": 48 } as const;

export function TextField({
  ref,
  label,
  required,
  helper,
  error,
  size = "3",
  trailing,
  aside,
  onFocus,
  onBlur,
  style,
  ...rest
}: TextFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const border = useFieldBorder(focused, error);

  return (
    <FieldShell label={label} required={required} helper={helper} error={error} aside={aside}>
      <View
        style={[
          styles.box,
          { minHeight: FIELD_HEIGHT[size], backgroundColor: colors.surface },
          border,
        ]}
      >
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
              minHeight: FIELD_HEIGHT[size] - 2,
              fontFamily: FONT_FAMILY.regular,
              color: colors.text,
            },
            style,
          ]}
        />
        {trailing}
      </View>
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: RADIUS.medium,
  },
  input: {
    flex: 1,
    paddingHorizontal: SPACE["3"],
  },
});
