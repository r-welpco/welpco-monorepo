import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import {
  Banner,
  BottomBar,
  Button,
  Callout,
  Heading,
  Screen,
  Select,
  Skeleton,
  SPACE,
  Text,
  TextField,
  useToast,
} from "@welpco/ui-native";
import { reverseGeocode } from "@welpco/api-client/services/geocode.service";
import { CANADIAN_PROVINCE_CODES, CANADIAN_PROVINCES } from "@welpco/validation";
import { useWelperProfile } from "@/data/welper";
import { useUpdateWelperProfile } from "@/data/welper-setup";
import { formatPostalCode } from "@/features/booking/address-form";
import { BackHeader } from "@/features/welper-setup/back-header";
import {
  formToServiceArea,
  isPostalCode,
  RADIUS_DEFAULT_KM,
  RADIUS_OPTIONS_KM,
  serviceAreaToForm,
  type ServiceAreaFormValues,
} from "@/features/welper-setup/forms";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

type AreaField = "city" | "province" | "postalCode";

/** Where the welper is based and how far they travel. */
export default function ServiceAreaScreen() {
  const t = useTranslations("mobile.setup");
  const ta = useTranslations("mobile.setup.area");
  const tProvinces = useTranslations("mobile.booking.address.provinces");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const profile = useWelperProfile();
  const update = useUpdateWelperProfile();

  const [values, setValues] = useState<ServiceAreaFormValues>({
    city: "",
    province: "",
    postalCode: "",
    radiusKm: RADIUS_DEFAULT_KM,
  });
  const [errors, setErrors] = useState<Partial<Record<AreaField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current || !profile.data) return;
    loaded.current = true;
    setValues(serviceAreaToForm(profile.data.serviceArea));
  }, [profile.data]);

  const provinceOptions = useMemo(
    () => CANADIAN_PROVINCES.map((province) => ({ value: province.code, label: tProvinces(province.code) })),
    [tProvinces],
  );
  const radiusOptions = useMemo(
    () => RADIUS_OPTIONS_KM.map((km) => ({ value: String(km), label: ta("radiusOption", { km }) })),
    [ta],
  );

  function set<K extends keyof ServiceAreaFormValues>(key: K, value: ServiceAreaFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (key !== "radiusKm") setErrors((current) => ({ ...current, [key]: undefined }));
    setSubmitError(null);
  }

  /** Fills the postal code and province from the phone's position (the lookup doesn't return a city). */
  async function useMyLocation() {
    if (locating) return;
    setLocating(true);
    setLocationNote(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setLocationNote(ta("locationDenied"));
        return;
      }
      const position =
        (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const found = await reverseGeocode(position.coords.latitude, position.coords.longitude);
      const province = (found.provinceCode ?? "").toUpperCase();
      if (!found.postalCode && !province) {
        setLocationNote(ta("locationFailed"));
        return;
      }
      setValues((current) => ({
        ...current,
        postalCode: found.postalCode ? formatPostalCode(found.postalCode) : current.postalCode,
        province: CANADIAN_PROVINCE_CODES.has(province) ? province : current.province,
      }));
      setErrors((current) => ({ ...current, postalCode: undefined, province: undefined }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      setLocationNote(ta("locationFailed"));
    } finally {
      setLocating(false);
    }
  }

  async function handleSave() {
    if (update.isPending) return;
    const found: Partial<Record<AreaField, string>> = {};
    if (!values.city.trim()) found.city = ta("errors.cityRequired");
    if (!CANADIAN_PROVINCE_CODES.has(values.province)) found.province = ta("errors.provinceRequired");
    if (!isPostalCode(values.postalCode)) found.postalCode = ta("errors.postalInvalid");
    setErrors(found);
    if (Object.keys(found).length > 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    try {
      await update.mutateAsync({ serviceArea: formToServiceArea(values, profile.data?.serviceArea) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("saved"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (error) {
      if (!handleGuard(error)) setSubmitError(errorMessage(error, t("saveFailed")));
    }
  }

  return (
    <Screen
      header={<BackHeader label={t("back")} />}
      footer={
        <BottomBar>
          <Button onPress={handleSave} loading={update.isPending} disabled={profile.isLoading}>
            {t("save")}
          </Button>
        </BottomBar>
      }
    >
      <Heading size="7">{ta("title")}</Heading>
      <Text color="muted">{ta("help")}</Text>
      {submitError ? <Banner tone="danger" title={submitError} /> : null}

      {profile.isLoading ? (
        <View style={styles.fields}>
          <Skeleton height={48} />
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : profile.isError && !profile.data ? (
        <Banner tone="danger" title={t("loadFailed")} actionLabel={t("retry")} onAction={() => void profile.refetch()} />
      ) : (
        <>
          <Button variant="soft" onPress={useMyLocation} loading={locating}>
            {locating ? ta("locating") : ta("useLocation")}
          </Button>
          {locationNote ? <Callout tone="info">{locationNote}</Callout> : null}
          <TextField
            label={ta("city")}
            required
            value={values.city}
            onChangeText={(value) => set("city", value)}
            autoComplete="postal-address-locality"
            textContentType="addressCity"
            autoCapitalize="words"
            returnKeyType="done"
            error={errors.city}
          />
          <Select
            label={ta("province")}
            required
            value={values.province || null}
            onChange={(value) => set("province", value)}
            options={provinceOptions}
            placeholder={ta("provincePlaceholder")}
            closeLabel={t("cancel")}
            error={errors.province}
          />
          <TextField
            label={ta("postalCode")}
            required
            value={values.postalCode}
            onChangeText={(value) => set("postalCode", formatPostalCode(value))}
            placeholder={ta("postalPlaceholder")}
            autoComplete="postal-code"
            textContentType="postalCode"
            autoCapitalize="characters"
            autoCorrect={false}
            returnKeyType="done"
            error={errors.postalCode}
          />
          <Select
            label={ta("radius")}
            required
            value={String(values.radiusKm)}
            onChange={(value) => set("radiusKm", Number(value))}
            options={radiusOptions}
            placeholder={ta("radiusPlaceholder")}
            closeLabel={t("cancel")}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ fields: { gap: SPACE["4"] } });
