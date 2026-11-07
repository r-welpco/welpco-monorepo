import { useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { MIN_TOUCH_TARGET, PAGE_GUTTER, RADIUS, SPACE } from "../theme/tokens";
import { Divider } from "./divider";
import { FieldShell } from "./field-shell";
import { Icon } from "./icon";
import { haptic } from "./internal";
import { PickerTrigger } from "./picker-trigger";
import { Sheet } from "./sheet";
import { Text } from "./text";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  label: string;
  value: T | null;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  placeholder: string;
  /** Sheet close button label, e.g. "Cancel". */
  closeLabel: string;
  /** Sheet title; defaults to the field label. */
  sheetTitle?: string;
  required?: boolean;
  helper?: string;
  error?: string | null;
  disabled?: boolean;
  onBlur?: () => void;
}

/**
 * Field look-alike that opens a sheet of options. Picking an option commits
 * and closes immediately (one tap), with a selection haptic.
 */
export function Select<T extends string = string>({
  label,
  value,
  onChange,
  options,
  placeholder,
  closeLabel,
  sheetTitle,
  required,
  helper,
  error,
  disabled,
  onBlur,
}: SelectProps<T>) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value) ?? null;

  function close() {
    setOpen(false);
    onBlur?.();
  }

  function pick(option: SelectOption<T>) {
    if (option.value !== value) {
      haptic.selection();
      onChange(option.value);
    }
    close();
  }

  return (
    <FieldShell label={label} required={required} helper={helper} error={error}>
      <PickerTrigger
        label={label}
        required={required}
        display={selected?.label ?? null}
        placeholder={placeholder}
        icon="chevron-down"
        open={open}
        error={error}
        helper={helper}
        disabled={disabled}
        onPress={() => setOpen(true)}
      />

      <Sheet visible={open} onClose={close} title={sheetTitle ?? label} closeLabel={closeLabel}>
        <FlatList
          data={options}
          keyExtractor={(o) => o.value}
          contentContainerStyle={styles.list}
          accessibilityRole="radiogroup"
          accessibilityLabel={sheetTitle ?? label}
          renderItem={({ item, index }) => {
            const isSelected = item.value === value;
            const first = index === 0;
            const last = index === options.length - 1;
            return (
              <View>
                <Pressable
                  onPress={() => pick(item)}
                  disabled={item.disabled}
                  accessibilityRole="radio"
                  accessibilityLabel={item.description ? `${item.label}. ${item.description}` : item.label}
                  accessibilityState={{ checked: isSelected, disabled: !!item.disabled }}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      backgroundColor: pressed ? colors.roles.neutral[3] : colors.surface,
                      borderColor: colors.border,
                      opacity: item.disabled ? 0.45 : 1,
                    },
                    first ? styles.first : null,
                    last ? styles.last : null,
                  ]}
                >
                  <View style={styles.optionBody}>
                    <Text weight={isSelected ? "medium" : "regular"}>{item.label}</Text>
                    {item.description ? (
                      <Text size="2" color="muted">
                        {item.description}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.check}>
                    {isSelected ? (
                      <Icon name="checkmark" size={22} color={colors.roles.primary[11]} />
                    ) : null}
                  </View>
                </Pressable>
                {!last ? (
                  <View style={[styles.separator, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Divider inset={SPACE["4"]} />
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      </Sheet>
    </FieldShell>
  );
}

const styles = StyleSheet.create({
  list: { padding: PAGE_GUTTER },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    minHeight: MIN_TOUCH_TARGET + SPACE["2"],
    paddingHorizontal: SPACE["4"],
    paddingVertical: SPACE["3"],
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  first: {
    borderTopWidth: 1,
    borderTopLeftRadius: RADIUS.large,
    borderTopRightRadius: RADIUS.large,
  },
  last: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: RADIUS.large,
    borderBottomRightRadius: RADIUS.large,
  },
  separator: { borderLeftWidth: 1, borderRightWidth: 1 },
  optionBody: { flex: 1, gap: 2 },
  check: { width: 22, alignItems: "center" },
});
