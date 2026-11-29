import { useRef, useState, type Ref } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, RADIUS, SPACE, TEXT_SIZE } from "../theme/tokens";
import { Icon } from "./icon";
import { usePressScale } from "./internal";
import { Text } from "./text";
import type { TextFieldRef } from "./text-field";

/** "2" = 40pt (in-list filter), "3" = 48pt (default), "4" = 56pt (hero search on Explore). */
export type SearchFieldSize = "2" | "3" | "4";
const HEIGHT: Record<SearchFieldSize, number> = { "2": 40, "3": 48, "4": 56 };

function usePillColors(focused: boolean) {
  const { colors } = useTheme();
  return {
    // A white pill with a hairline border reads as a field on the warm page ground.
    backgroundColor: colors.surface,
    borderColor: focused ? colors.roles.primary[8] : colors.border,
    icon: colors.textMuted,
    placeholder: colors.textMuted,
  };
}

export interface SearchFieldProps
  extends Omit<TextInputProps, "value" | "onChangeText" | "onSubmitEditing" | "style"> {
  value: string;
  onChangeText: (text: string) => void;
  /** Called with the trimmed query when the keyboard's Search key is pressed. */
  onSubmit?: (query: string) => void;
  placeholder: string;
  /** Spoken label for the clear button, e.g. "Clear search". */
  clearLabel: string;
  size?: SearchFieldSize;
  ref?: Ref<TextFieldRef>;
  style?: StyleProp<ViewStyle>;
}

/** Pill-shaped search input with a leading magnifier and a clear button. */
export function SearchField({
  value,
  onChangeText,
  onSubmit,
  placeholder,
  clearLabel,
  size = "3",
  ref,
  style,
  onFocus,
  onBlur,
  accessibilityLabel,
  ...rest
}: SearchFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const pill = usePillColors(focused);
  const inputRef = useRef<TextFieldRef | null>(null);
  const height = HEIGHT[size];

  return (
    <View
      style={[
        styles.pill,
        { minHeight: height, backgroundColor: pill.backgroundColor, borderColor: pill.borderColor },
        style,
      ]}
    >
      <Icon name="search" size={size === "4" ? 20 : 18} color={pill.icon} />
      <TextInput
        ref={(node) => {
          inputRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        {...rest}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={() => onSubmit?.(value.trim())}
        placeholder={placeholder}
        placeholderTextColor={pill.placeholder}
        returnKeyType="search"
        enterKeyHint="search"
        autoCorrect={false}
        clearButtonMode="never"
        accessibilityRole="search"
        accessibilityLabel={accessibilityLabel ?? placeholder}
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
            // Font size only: a lineHeight on single-line TextInput clips on iOS.
            fontSize: TEXT_SIZE[size === "4" ? "4" : "3"].fontSize,
            fontFamily: FONT_FAMILY.regular,
            color: colors.text,
            minHeight: height - 2,
          },
        ]}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => {
            onChangeText("");
            inputRef.current?.focus();
          }}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          hitSlop={12}
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
        >
          <Icon name="close-circle" size={18} color={colors.roles.neutral[9]} />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface SearchFieldButtonProps {
  placeholder: string;
  onPress: () => void;
  size?: SearchFieldSize;
  /** Defaults to the placeholder. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Looks exactly like `SearchField` but is a button: use on home screens to
 * open a dedicated search screen, which then autofocuses the real field.
 */
export function SearchFieldButton({
  placeholder,
  onPress,
  size = "3",
  accessibilityLabel,
  accessibilityHint,
  style,
}: SearchFieldButtonProps) {
  const { colors } = useTheme();
  const pill = usePillColors(false);
  const press = usePressScale(0.98);
  const height = HEIGHT[size];
  return (
    <Pressable
      onPress={onPress}
      onPressIn={press.handlers.onPressIn}
      onPressOut={press.handlers.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? placeholder}
      accessibilityHint={accessibilityHint}
      style={style}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            styles.pill,
            {
              minHeight: height,
              backgroundColor: pressed ? colors.roles.neutral[4] : pill.backgroundColor,
              borderColor: pill.borderColor,
            },
            press.style,
          ]}
        >
          <Icon name="search" size={size === "4" ? 20 : 18} color={pill.icon} />
          <Text
            size={size === "4" ? "4" : "3"}
            numberOfLines={1}
            style={[styles.fakeText, { color: pill.placeholder }]}
          >
            {placeholder}
          </Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["2"],
    paddingHorizontal: SPACE["4"],
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  input: { flex: 1, paddingVertical: 0 },
  fakeText: { flex: 1, paddingVertical: SPACE["2"] },
});
