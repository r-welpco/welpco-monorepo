import { useState } from "react";
import { useRouter } from "expo-router";
import { Linking, Platform } from "react-native";
import { googleCalendarUrl, visitCalendarEvent, type BookingWindow } from "@welpco/domain";
import { ListItem, ListSection, useToast } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

type Props = { booking: BookingWindow & { id: string }; service: string; now: number };

export function AddToCalendar({ booking, service, now }: Props) {
  const t = useTranslations("mobile.bookings.calendar");
  const subscription = useTranslations("mobile.bookings.subscription");
  const router = useRouter();
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const [saved, setSaved] = useState(false);
  const event = visitCalendarEvent(booking, service, now);
  if (!event) return null;

  // Before iOS 17 the system editor needs calendar access. Offer a link instead.
  const useGoogle = Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) < 17;
  const title = saved ? t("saved") : useGoogle ? t("google") : t("add");
  return (
    <ListSection>
      <ListItem
        icon={saved ? "checkmark-circle-outline" : "calendar-outline"}
        title={title}
        subtitle={t("once")}
        accessibilityLabel={title}
        accessibilityHint={t("once")}
        disabled={opening || saved}
        onPress={async () => {
          if (opening || saved || event.startDate.getTime() <= Date.now()) return;
          setOpening(true);
          try {
            if (useGoogle) {
              await Linking.openURL(googleCalendarUrl(event));
            } else {
              // SDK 58's standalone system editor doesn't need access to read or choose a calendar.
              const { createEventInCalendarAsync } = await import("expo-calendar/legacy");
              const { title, startDate, endDate, timeZone } = event;
              const result = await createEventInCalendarAsync({ title, startDate, endDate, timeZone });
              if (result.action === "saved") setSaved(true);
            }
          } catch {
            toast.show({ message: t("failed"), tone: "danger" });
          } finally {
            setOpening(false);
          }
        }}
      />
      <ListItem icon="sync-outline" title={subscription("all")} onPress={() => router.push("/account/calendar")} />
    </ListSection>
  );
}
