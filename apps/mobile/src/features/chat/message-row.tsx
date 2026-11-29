import { useRouter } from "expo-router";
import { canMessageBookingParticipant, type DisputeWindowBooking } from "@welpco/domain";
import { ListItem } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";

/**
 * "Message Marie" row for booking and job detail, shown while messaging is
 * open for the booking (same rule as web's Message button).
 */
export function MessageRow({
  booking,
  name,
}: {
  booking: DisputeWindowBooking & { id: string };
  name?: string | null;
}) {
  const t = useTranslations("mobile.chat.button");
  const router = useRouter();
  if (!canMessageBookingParticipant(booking)) return null;
  return (
    <ListItem
      icon="chatbubble-ellipses-outline"
      title={name ? t("message", { name }) : t("messageFallback")}
      onPress={() => router.push({ pathname: "/chat/[bookingId]", params: { bookingId: booking.id } })}
      chevron
    />
  );
}
