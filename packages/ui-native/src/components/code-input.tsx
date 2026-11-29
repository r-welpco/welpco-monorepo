import { useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, RADIUS, SPACE } from "../theme/tokens";
import { FieldShell } from "./field-shell";
import { Text } from "./text";
import type { TextFieldRef } from "./text-field";

export interface CodeInputProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  /** Called once all digits are entered (typed, pasted or autofilled). */
  onComplete?: (code: string) => void;
  length?: number;
  error?: string | null;
  helper?: string;
  autoFocus?: boolean;
  editable?: boolean;
}

/**
 * One-time code entry. A single transparent TextInput sits over the digit
 * cells, so paste, iOS "From Mail/Messages" suggestions and Android autofill
 * all work like a normal field.
 */
export function CodeInput({
  label,
  value,
  onChangeText,
  onComplete,
  length = 6,
  error,
  helper,
  autoFocus,
  editable = true,
}: CodeInputProps) {
  const { colors } = useTheme();
  const inputRef = useRef<TextFieldRef>(null);
  const [focused, setFocused] = useState(false);
  const activeIndex = Math.min(value.length, length - 1);

  function handleChange(text: string) {
    const digits = text.replace(/\D/g, "").slice(0, length);
    onChangeText(digits);
    if (digits.length === length && value.length !== length) onComplete?.(digits);
  }

  return (
    <FieldShell label={label} helper={helper} error={error}>
      <Pressable onPress={() => inputRef.current?.focus()} accessible={false}>
        <View style={styles.cells}>
          {Array.from({ length }, (_, i) => {
            const active = focused && i === activeIndex;
            const borderColor = error
              ? colors.roles.danger[8]
              : active
                ? colors.roles.primary[8]
                : colors.borderStrong;
            return (
              <View
                key={i}
                style={[
                  styles.cell,
                  {
                    backgroundColor: colors.surface,
                    borderColor,
                    outlineColor: borderColor,
                    outlineWidth: active || error ? 1 : 0,
                  },
                ]}
              >
                <Text size="6" weight="medium">
                  {value[i] ?? ""}
                </Text>
              </View>
            );
          })}
        </View>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={handleChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus={autoFocus}
          editable={editable}
          maxLength={length}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
          caretHidden
          accessibilityLabel={label}
          accessibilityHint={error ?? helper}
          style={[styles.overlay, { fontFamily: FONT_FAMILY.regular }]}
        />
      </Pressable>
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  cells: { flexDirection: "row", gap: SPACE["2"] },
  cell: {
    flex: 1,
    height: 56,
    borderWidth: 1,
    borderRadius: RADIUS.medium,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    color: "transparent",
    // Keeps the native input tappable without showing its own text.
    opacity: Platform.OS === "android" ? 0.01 : 1,
  },
});
