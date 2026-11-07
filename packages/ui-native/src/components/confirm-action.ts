import { Alert } from "react-native";

export interface ConfirmActionOptions {
  /** A yes/no question: "Cancel this booking?" (bible §17.6). */
  title: string;
  /** The consequence, in one or two sentences. */
  message?: string;
  /** The verb, never "OK": "Cancel booking", "Remove". */
  confirmLabel: string;
  /** e.g. "Keep booking" or "Cancel". */
  cancelLabel: string;
  /** Red confirm button for destructive actions. */
  destructive?: boolean;
}

/**
 * Native confirmation dialog (RN `Alert`). Resolves true only when the user
 * picks the confirm button; cancel, back button or tapping outside resolve
 * false. Usage: `if (await confirmAction({...})) mutate()`.
 */
export function confirmAction({
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
}: ConfirmActionOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (result: boolean) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: "cancel", onPress: () => settle(false) },
        {
          text: confirmLabel,
          style: destructive ? "destructive" : "default",
          onPress: () => settle(true),
        },
      ],
      // Android: tapping outside or Back dismisses without a button press.
      { cancelable: true, onDismiss: () => settle(false) },
    );
  });
}
