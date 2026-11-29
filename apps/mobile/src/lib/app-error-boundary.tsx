import { Component, type ErrorInfo, type ReactNode } from "react";
import { router } from "expo-router";
import * as Sentry from "@sentry/react-native";
import { Button, Heading, Screen, Text } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

function CrashScreen({ onRetry, onHome }: { onRetry: () => void; onHome: () => void }) {
  const t = useTranslations("mobile.shell.crash");
  return (
    <Screen centered>
      <Heading size="6">{t("title")}</Heading>
      <Text color="muted">{t("message")}</Text>
      <Button onPress={onRetry}>{t("retry")}</Button>
      <Button variant="soft" onPress={onHome}>
        {t("home")}
      </Button>
    </Screen>
  );
}

/**
 * Catches a screen that throws while rendering. Without it, one unexpected
 * value closes the whole app; with it the user gets a way back.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    Sentry.captureException(error, { extra: { componentStack: info.componentStack } });
    if (__DEV__) console.error(error);
  }

  private retry = () => this.setState({ failed: false });

  private goHome = () => {
    // Leave the screen that failed before rendering again, or it fails again.
    router.replace("/");
    this.setState({ failed: false });
  };

  render() {
    if (this.state.failed) return <CrashScreen onRetry={this.retry} onHome={this.goHome} />;
    return this.props.children;
  }
}
