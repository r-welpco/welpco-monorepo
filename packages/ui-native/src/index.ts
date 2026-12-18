/**
 * @welpco/ui-native — React Native kit for apps/mobile.
 * Rules: documentation/design.md ("Native tokens" covers native specifics).
 */
export { usePressScale, useReducedMotion } from "./components/internal";
export { ThemeProvider, useTheme, type Theme } from "./theme/theme-provider";
export type { ColorScheme, Scale, SemanticRole, Step, ThemeColors } from "./theme/colors";
export {
  CARD_SHADOW,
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
export { Toggle, type ToggleProps } from "./components/toggle";
export { IconTile, type IconTileProps } from "./components/icon-tile";
export { NavBar, type NavBarProps } from "./components/nav-bar";
export { HeroHeader, type HeroHeaderProps } from "./components/hero-header";
export { Timeline, type TimelineProps, type TimelineItem } from "./components/timeline";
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

// Phase 2 (customer core): lists, status, feedback, pickers, media
export {
  Icon,
  IconButton,
  type IconProps,
  type IconButtonProps,
  type IconButtonVariant,
  type IconName,
  type IconColor,
} from "./components/icon";
export {
  ListItem,
  ListSection,
  LIST_ICON_INSET,
  LIST_ICON_TILE,
  type ListItemProps,
  type ListSectionProps,
} from "./components/list";
export { Badge, type BadgeProps, type BadgeTone } from "./components/badge";
export { Avatar, AVATAR_SIZE, initialsFor, type AvatarProps, type AvatarSize } from "./components/avatar";
export {
  Skeleton,
  SkeletonText,
  SkeletonListItem,
  type SkeletonProps,
  type SkeletonTextProps,
} from "./components/skeleton";
export { EmptyState, type EmptyStateProps } from "./components/empty-state";
export { Select, type SelectProps, type SelectOption } from "./components/select";
export { SegmentedControl, type SegmentedControlProps, type Segment } from "./components/segmented-control";
export { Chip, ChipRow, type ChipProps, type ChipRowProps } from "./components/chip";
export {
  SearchField,
  SearchFieldButton,
  type SearchFieldProps,
  type SearchFieldButtonProps,
  type SearchFieldSize,
} from "./components/search-field";
export {
  RatingStars,
  type RatingStarsProps,
  type RatingStarsDisplayProps,
  type RatingStarsInputProps,
} from "./components/rating-stars";
export { TimeField, type TimeFieldProps, type MinuteInterval } from "./components/time-field";
export { confirmAction, type ConfirmActionOptions } from "./components/confirm-action";
export {
  ToastProvider,
  useToast,
  type ToastApi,
  type ToastOptions,
  type ToastProviderProps,
  type ToastTone,
} from "./components/toast";
export { BottomBar, type BottomBarProps } from "./components/bottom-bar";
export { SectionHeader, type SectionHeaderProps } from "./components/section-header";
export { Divider, type DividerProps } from "./components/divider";
export { Stat, type StatProps } from "./components/stat";
export { ProgressBar, type ProgressBarProps } from "./components/progress-bar";
export { Banner, type BannerProps, type BannerTone } from "./components/banner";
export {
  PhotoTile,
  PhotoAddTile,
  type PhotoTileProps,
  type PhotoAddTileProps,
  type PhotoTileStatus,
} from "./components/photo-tile";
