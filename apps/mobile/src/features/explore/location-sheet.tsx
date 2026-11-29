import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import {
  Banner,
  Button,
  Divider,
  FORM_SPACING,
  PAGE_GUTTER,
  SPACE,
  Sheet,
  Text,
  TextField,
} from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import {
  getSearchLocation,
  normalizePostalCode,
  setSearchLocation,
} from "./location-store";
import { useDeviceLocation, type DeviceLocationStatus } from "./use-device-location";

/** Explains a refused or failed "Use my location", with a way to fix it. */
export function LocationStatusBanner({ status }: { status: DeviceLocationStatus }) {
  const t = useTranslations("mobile.explore.location");
  if (status === "denied") {
    return (
      <Banner
        tone="warning"
        icon="location-outline"
        title={t("deniedTitle")}
        message={t("deniedMessage")}
        actionLabel={t("openSettings")}
        onAction={() => void Linking.openSettings()}
      />
    );
  }
  if (status === "unavailable") {
    return <Banner tone="info" icon="location-outline" title={t("unavailableTitle")} message={t("unavailableMessage")} />;
  }
  return null;
}

export interface LocationSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Choose the search centre: a Canadian postal code, or the device's position. */
export function LocationSheet({ visible, onClose }: LocationSheetProps) {
  const t = useTranslations("mobile.explore.location");
  const tc = useTranslations("mobile.shell.common");
  const device = useDeviceLocation();
  const [postal, setPostal] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { reset } = device;

  // Start from the current postal code each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    const current = getSearchLocation();
    setPostal(current?.source === "postal" ? current.postalCode : "");
    setError(null);
    reset();
  }, [visible, reset]);

  function savePostal() {
    const normalized = normalizePostalCode(postal);
    if (!normalized) {
      setError(postal.trim() ? t("postalInvalid") : t("postalRequired"));
      return;
    }
    setSearchLocation({ source: "postal", postalCode: normalized });
    onClose();
  }

  async function locateMe() {
    setError(null);
    if (await device.locate()) onClose();
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={t("sheetTitle")} closeLabel={tc("cancel")}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text color="muted">{t("sheetIntro")}</Text>
        <View style={styles.form}>
          <TextField
            label={t("postalLabel")}
            placeholder={t("postalPlaceholder")}
            value={postal}
            onChangeText={(text) => {
              setPostal(text.toUpperCase());
              if (error) setError(null);
            }}
            error={error}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="postal-code"
            textContentType="postalCode"
            maxLength={7}
            returnKeyType="search"
            onSubmitEditing={savePostal}
          />
          <Button onPress={savePostal}>{t("postalSubmit")}</Button>
        </View>
        <View style={styles.or} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Divider style={styles.flex} />
          <Text size="2" color="muted">
            {t("or")}
          </Text>
          <Divider style={styles.flex} />
        </View>
        <Button
          variant="soft"
          onPress={() => void locateMe()}
          loading={device.status === "locating"}
          accessibilityHint={t("useMyLocationHint")}
        >
          {t("useMyLocation")}
        </Button>
        <LocationStatusBanner status={device.status} />
        <Text size="1" color="muted">
          {t("privacyNote")}
        </Text>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: PAGE_GUTTER, gap: SPACE["4"] },
  form: { gap: FORM_SPACING.submitGap },
  or: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  flex: { flex: 1 },
});
