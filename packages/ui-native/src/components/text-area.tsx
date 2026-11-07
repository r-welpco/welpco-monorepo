import { useState } from "react";
import { StyleSheet, TextInput, type TextInputProps } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, RADIUS, SPACE, TEXT_SIZE } from "../theme/tokens";
import { FieldShell, useFieldBorder } from "./field-shell";

export interface TextAreaProps extends Omit<TextInputProps, "multiline"> {
  label: string;
  required?: boolean;
  helper?: string;
  error?: string | null;
  /** Already-formatted counter, e.g. "42 characters" or "8 more to go (20 min)". */
  counter?: string;
  /** Visible height in lines (default 6). */
  lines?: number;
}

export function TextArea({
  label,
  required,
  helper,
  error,
  counter,
  lines = 6,
  onFocus,
  onBlur,
  style,
  ...rest
}: TextAreaProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const border = useFieldBorder(focused, error);
  const { fontSize, lineHeight } = TEXT_SIZE["3"];

  return (
    <FieldShell label={label} required={required} helper={helper} error={error} aside={counter}>
      <TextInput
        {...rest}
        multiline
        textAlignVertical="top"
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
            fontSize,
            lineHeight,
            minHeight: lines * lineHeight + SPACE["3"] * 2,
            fontFamily: FONT_FAMILY.regular,
            color: colors.text,
            backgroundColor: colors.surface,
          },
          border,
          style,
        ]}
      />
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.medium,
    paddingHorizontal: SPACE["3"],
    paddingTop: SPACE["3"],
    paddingBottom: SPACE["3"],
  },
});
