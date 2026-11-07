/**
 * @welpco/ui-native — React Native kit for apps/mobile.
 * Rules: packages/ui/ui-ux-bible.md (§26 covers native specifics).
 */
export { ThemeProvider, useTheme, type Theme } from "./theme/theme-provider";
export type { ColorScheme, Scale, SemanticRole, Step, ThemeColors } from "./theme/colors";
export {
  DURATION,
  FONT_FAMILY,
  FORM_SPACING,
  MIN_TOUCH_TARGET,
  PAGE_GUTTER,
  RADIUS,
  SPACE,
  TEXT_SIZE,
  type SpaceToken,
  type TextSize,
  type TextWeight,
} from "./theme/tokens";

export { Text, Heading, type TextProps, type HeadingProps, type TextColor } from "./components/text";
export { Button, type ButtonProps, type ButtonVariant } from "./components/button";
export { TextField, type TextFieldProps, type TextFieldRef } from "./components/text-field";
export { Card, type CardProps } from "./components/card";
export { Callout, type CalloutProps, type CalloutTone } from "./components/callout";
export { Screen, type ScreenProps } from "./components/screen";

// Forms and wizard (Phase 1b)
export { FieldShell, type FieldShellProps } from "./components/field-shell";
export { PasswordField, type PasswordFieldProps, type PasswordStrength } from "./components/password-field";
export { TextArea, type TextAreaProps } from "./components/text-area";
export { CodeInput, type CodeInputProps } from "./components/code-input";
export { PhoneField, flagEmoji, type PhoneFieldProps, type PhoneCountryOption } from "./components/phone-field";
export { DateField, type DateFieldProps } from "./components/date-field";
export { Checkbox, type CheckboxProps } from "./components/checkbox";
export { ChoiceGroup, ChoiceCard, type ChoiceGroupProps, type ChoiceCardProps } from "./components/choice-card";
export { StepHeader, type StepHeaderProps } from "./components/step-header";
export { TextLink, type TextLinkProps } from "./components/text-link";
export { Sheet, type SheetProps } from "./components/sheet";
