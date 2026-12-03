import { useState, type ComponentRef, type Ref } from "react";
import { FlatList, Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FONT_FAMILY, MIN_TOUCH_TARGET, PAGE_GUTTER, RADIUS, SPACE, TEXT_SIZE } from "../theme/tokens";
import { FieldShell, useFieldBorder } from "./field-shell";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { FIELD_HEIGHT } from "./text-field";

export interface PhoneCountryOption {
  /** ISO 3166-1 alpha-2, e.g. "CA". */
  code: string;
  /** e.g. "+1" (`phoneDialCode()` in @welpco/validation). */
  dialCode: string;
  /** Translated name shown in the picker, e.g. "Canada (+1)". */
  label: string;
}

export interface PhoneFieldProps
  extends Omit<TextInputProps, "value" | "onChangeText" | "keyboardType"> {
  label: string;
  countries: readonly PhoneCountryOption[];
  country: string;
  onCountryChange: (code: string) => void;
  /** National number as typed; convert to E.164 with `toE164()`. */
  value: string;
  onChangeText: (value: string) => void;
  /** Title of the country picker sheet. */
  pickerTitle: string;
  pickerCloseLabel: string;
  required?: boolean;
  helper?: string;
  error?: string | null;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/** Regional-indicator flag emoji for an ISO country code. */
export function flagEmoji(code: string): string {
  return code
    .toUpperCase()
    .replace(/[A-Z]/g, (c) => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65));
}

export function PhoneField({
  ref,
  label,
  countries,
  country,
  onCountryChange,
  value,
  onChangeText,
  pickerTitle,
  pickerCloseLabel,
  required,
  helper,
  error,
  onFocus,
  onBlur,
  ...rest
}: PhoneFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const border = useFieldBorder(focused, error);
  const selected = countries.find((c) => c.code === country);

  return (
    <FieldShell label={label} required={required} helper={helper} error={error}>
      <View
        style={[
          styles.box,
          { minHeight: FIELD_HEIGHT["3"], backgroundColor: colors.surface },
          border,
        ]}
      >
        <Pressable
          onPress={() => setPickerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`${pickerTitle}: ${selected?.label ?? country}`}
          style={[styles.countryButton, { borderRightColor: colors.border }]}
        >
          <Text>{flagEmoji(country)}</Text>
          <Text weight="medium">{selected?.dialCode ?? ""}</Text>
          <Text size="1" color="muted">
            ▾
          </Text>
        </Pressable>
        <TextInput
          ref={ref}
          {...rest}
          value={value}
          onChangeText={onChangeText}
          keyboardType="phone-pad"
          inputMode="tel"
          textContentType="telephoneNumber"
          autoComplete="tel-national"
          accessibilityLabel={required ? `${label}, required` : label}
          accessibilityHint={error ?? helper}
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
              fontSize: TEXT_SIZE["3"].fontSize,
              fontFamily: FONT_FAMILY.regular,
              color: colors.text,
              minHeight: FIELD_HEIGHT["3"] - 2,
            },
          ]}
        />
      </View>

      <Sheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={pickerTitle}
        closeLabel={pickerCloseLabel}
      >
        <FlatList
          data={countries}
          keyExtractor={(item) => item.code}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const isSelected = item.code === country;
            return (
              <Pressable
                onPress={() => {
                  onCountryChange(item.code);
                  setPickerOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: pressed ? colors.roles.neutral[3] : "transparent" },
                ]}
              >
                <Text>{flagEmoji(item.code)}</Text>
                <Text style={styles.optionLabel}>{item.label}</Text>
                {isSelected ? (
                  <Text weight="semibold" color="primary">
                    ✓
                  </Text>
                ) : null}
              </Pressable>
            );
          }}
        />
      </Sheet>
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
  countryButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["1"],
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: SPACE["3"],
    borderRightWidth: 1,
    alignSelf: "stretch",
  },
  input: { flex: 1, paddingHorizontal: SPACE["3"] },
  list: { paddingVertical: SPACE["2"] },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    minHeight: MIN_TOUCH_TARGET + 4,
    paddingHorizontal: PAGE_GUTTER,
    borderRadius: RADIUS.medium,
  },
  optionLabel: { flex: 1 },
});
