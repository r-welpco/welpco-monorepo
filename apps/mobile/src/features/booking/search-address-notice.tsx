import { useRouter } from "expo-router";
import { searchPostalCode } from "@welpco/domain";
import { Banner, Button, Card, Text } from "@welpco/ui-native";
import { useCustomerProfile } from "@/data/profile";
import { useTranslations } from "@/i18n";
import { formatAddressLine } from "./address-form";

export function SearchAddressNotice({ postalCode, editable }: { postalCode?: string; editable?: boolean }) {
  const router = useRouter();
  const t = useTranslations("mobile.booking.flow");
  const profile = useCustomerProfile();
  const address = profile.data?.address;
  const saved = searchPostalCode(address?.zipPostalCode);
  if (!address || !saved) return null;
  const mismatch = postalCode && postalCode !== saved;
  if (!editable && !mismatch) return null;
  const notice = mismatch ? (
    <Banner tone="warning" title={t("checkArea")} message={t("differentArea", { postal: postalCode, saved })} />
  ) : null;
  if (!editable) return notice;
  return (
    <Card>
      {notice}
      <Text size="2" color="muted">{t("serviceAddress")}</Text>
      <Text weight="medium">{formatAddressLine(address)}</Text>
      <Button size="2" variant="ghost" onPress={() => router.push("/account/address")}>{t("changeAddress")}</Button>
    </Card>
  );
}
