import type { ReactElement, ReactNode } from "react";
import { StyleSheet, View, type RefreshControlProps } from "react-native";
import { useRouter } from "expo-router";
import { Heading, IconButton, Screen, SPACE, StepHeader, Text } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { useBookingFlow } from "../booking-flow";

export const BOOKING_STEPS = 3;

export interface BookingStepScreenProps {
  /** 1-based step number. */
  step: number;
  title: string;
  subtitle?: string;
  /** The sticky action bar (`BottomBar`). */
  footer?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  children: ReactNode;
}

/**
 * Frame for a booking step inside the modal: progress, Back (steps 2–3),
 * Close (asks before discarding a started draft), title, and a sticky footer.
 */
export function BookingStepScreen({ step, title, subtitle, footer, refreshControl, children }: BookingStepScreenProps) {
  const t = useTranslations("mobile.booking.flow");
  const router = useRouter();
  const { close } = useBookingFlow();

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.progress}>
            <StepHeader
              current={step}
              total={BOOKING_STEPS}
              stepLabel={t("stepLabel", { current: step, total: BOOKING_STEPS })}
              onBack={step > 1 ? () => router.back() : undefined}
              backLabel={t("back")}
            />
          </View>
          <IconButton icon="close" accessibilityLabel={t("close")} onPress={close} size="2" variant="soft" />
        </View>
      }
      footer={footer}
      refreshControl={refreshControl}
    >
      <View style={styles.titles}>
        <Heading size="7">{title}</Heading>
        {subtitle ? <Text color="muted">{subtitle}</Text> : null}
      </View>
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["3"] },
  progress: { flex: 1 },
  titles: { gap: SPACE["1"] },
});
