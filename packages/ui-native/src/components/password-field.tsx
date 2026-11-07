import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/theme-provider";
import { FORM_SPACING, MIN_TOUCH_TARGET, RADIUS, SPACE } from "../theme/tokens";
import { Text } from "./text";
import { TextField, type TextFieldProps } from "./text-field";

export interface PasswordStrength {
  /** 0 (empty) … 4 (strong), e.g. from `scorePassword()` in @welpco/validation. */
  score: 0 | 1 | 2 | 3 | 4;
  /** Already-translated description, e.g. "Fair. Mix in numbers…". */
  label: string;
}

export interface PasswordFieldProps extends Omit<TextFieldProps, "secureTextEntry" | "trailing"> {
  showLabel: string;
  hideLabel: string;
  /** Shows a 4-segment meter under the field while there is no error. */
  strength?: PasswordStrength | null;
  strengthAccessibilityLabel?: string;
}

export function PasswordField({
  showLabel,
  hideLabel,
  strength,
  strengthAccessibilityLabel,
  error,
  ...rest
}: PasswordFieldProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const meterRole = strength && strength.score >= 3 ? "success" : strength?.score === 2 ? "warning" : "danger";

  return (
    <View>
      <TextField
        {...rest}
        error={error}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        trailing={
          <Pressable
            onPress={() => setVisible((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={visible ? hideLabel : showLabel}
            style={styles.toggle}
            hitSlop={4}
          >
            <Text size="2" weight="medium" color="primary">
              {visible ? hideLabel : showLabel}
            </Text>
          </Pressable>
        }
      />
      {strength && strength.score > 0 && !error ? (
        <View
          style={styles.meter}
          accessibilityRole="progressbar"
          accessibilityLabel={strengthAccessibilityLabel}
          accessibilityValue={{ min: 0, max: 4, now: strength.score, text: strength.label }}
        >
          <View style={styles.segments}>
            {[1, 2, 3, 4].map((i) => (
              <View
                key={i}
                style={[
                  styles.segment,
                  {
                    backgroundColor:
                      i <= strength.score ? colors.roles[meterRole][9] : colors.roles.neutral[4],
                  },
                ]}
              />
            ))}
          </View>
          <Text size="2" color="muted">
            {strength.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: "center",
    paddingHorizontal: SPACE["3"],
  },
  meter: { marginTop: FORM_SPACING.helperGap, gap: FORM_SPACING.labelGap },
  segments: { flexDirection: "row", gap: SPACE["1"] },
  segment: { flex: 1, height: 4, borderRadius: RADIUS.full },
});
