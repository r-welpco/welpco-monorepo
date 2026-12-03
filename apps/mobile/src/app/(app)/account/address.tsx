import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  Banner,
  BottomBar,
  Button,
  FORM_SPACING,
  Heading,
  IconButton,
  Screen,
  Select,
  Skeleton,
  SPACE,
  Text,
  TextField,
  type TextFieldRef,
  useToast,
} from "@welpco/ui-native";
import { CANADIAN_PROVINCES, createAddressSchema, fieldErrors } from "@welpco/validation";
import { useCustomerProfile, useUpdateCustomerProfile } from "@/data/profile";
import {
  addressToForm,
  EMPTY_ADDRESS_FORM,
  formatPostalCode,
  formToAddress,
  type AddressFormValues,
} from "@/features/booking/address-form";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

type AddressField = "streetAddress" | "city" | "stateProvince" | "zipPostalCode";

/** Canadian home address: where services happen and what bookings copy. */
export default function AddressScreen() {
  const t = useTranslations("mobile.booking.address");
  const router = useRouter();
  const toast = useToast();
  const handleGuard = useAccountGuardHandler();
  const errorMessage = useErrorMessage();
  const profile = useCustomerProfile();
  const update = useUpdateCustomerProfile();

  const [values, setValues] = useState<AddressFormValues>(EMPTY_ADDRESS_FORM);
  const [errors, setErrors] = useState<Partial<Record<AddressField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const loaded = useRef(false);
  const unitRef = useRef<TextFieldRef>(null);
  const cityRef = useRef<TextFieldRef>(null);
  const postalRef = useRef<TextFieldRef>(null);

  // Fill the form once from the profile; later refetches shouldn't overwrite typing.
  useEffect(() => {
    if (loaded.current || !profile.data) return;
    loaded.current = true;
    setValues(addressToForm(profile.data.address));
  }, [profile.data]);

  const schema = useMemo(
    () =>
      createAddressSchema({
        streetRequired: t("errors.streetRequired"),
        cityRequired: t("errors.cityRequired"),
        provinceRequired: t("errors.provinceRequired"),
        postalInvalid: t("errors.postalInvalid"),
      }),
    [t],
  );
  const provinceOptions = useMemo(
    () => CANADIAN_PROVINCES.map((p) => ({ value: p.code, label: t(`provinces.${p.code}`) })),
    [t],
  );

  function set<K extends keyof AddressFormValues>(key: K, value: AddressFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    const field: AddressField | null =
      key === "street" ? "streetAddress" : key === "city" ? "city" : key === "province" ? "stateProvince" : key === "postalCode" ? "zipPostalCode" : null;
    if (field) setErrors((e) => ({ ...e, [field]: undefined }));
    setSubmitError(null);
  }

  async function handleSave() {
    if (update.isPending) return;
    const address = formToAddress(values);
    // Validate the street the customer typed (the unit is optional extra).
    const parsed = schema.safeParse({ ...address, streetAddress: values.street.trim() });
    if (!parsed.success) {
      setErrors(fieldErrors<AddressField>(parsed.error));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    setErrors({});
    try {
      await update.mutateAsync({ address });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("saved"), tone: "success" });
      router.back();
    } catch (error) {
      if (handleGuard(error)) return;
      setSubmitError(errorMessage(error, t("saveFailed")));
    }
  }

  return (
    <Screen
      header={
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        </View>
      }
      footer={
        <BottomBar>
          <Button onPress={handleSave} loading={update.isPending} disabled={profile.isLoading || profile.isError}>
            {t("save")}
          </Button>
        </BottomBar>
      }
    >
      <View style={styles.titles}>
        <Heading size="7">{t("title")}</Heading>
        <Text color="muted">{t("subtitle")}</Text>
      </View>

      {submitError ? <Banner tone="danger" title={submitError} /> : null}

      {profile.isLoading ? (
        <View style={styles.fields}>
          <Skeleton height={48} />
          <Skeleton height={48} />
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : profile.isError && !profile.data ? (
        <Banner tone="danger" title={t("loadFailed")} actionLabel={t("retry")} onAction={() => void profile.refetch()} />
      ) : (
        <View style={styles.fields}>
          <TextField
            label={t("street")}
            required
            value={values.street}
            onChangeText={(v) => set("street", v)}
            placeholder={t("streetPlaceholder")}
            autoComplete="address-line1"
            textContentType="streetAddressLine1"
            autoCapitalize="words"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => unitRef.current?.focus()}
            error={errors.streetAddress}
          />
          <TextField
            ref={unitRef}
            label={t("unit")}
            value={values.unit}
            onChangeText={(v) => set("unit", v)}
            placeholder={t("unitPlaceholder")}
            autoComplete="address-line2"
            textContentType="streetAddressLine2"
            autoCapitalize="words"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => cityRef.current?.focus()}
          />
          <TextField
            ref={cityRef}
            label={t("city")}
            required
            value={values.city}
            onChangeText={(v) => set("city", v)}
            placeholder={t("cityPlaceholder")}
            autoComplete="postal-address-locality"
            textContentType="addressCity"
            autoCapitalize="words"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => postalRef.current?.focus()}
            error={errors.city}
          />
          <Select
            label={t("province")}
            required
            value={values.province || null}
            onChange={(v) => set("province", v)}
            options={provinceOptions}
            placeholder={t("provincePlaceholder")}
            closeLabel={t("cancel")}
            error={errors.stateProvince}
          />
          <TextField
            ref={postalRef}
            label={t("postalCode")}
            required
            value={values.postalCode}
            onChangeText={(v) => set("postalCode", formatPostalCode(v))}
            placeholder={t("postalPlaceholder")}
            autoComplete="postal-code"
            textContentType="postalCode"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            returnKeyType="done"
            onSubmitEditing={handleSave}
            error={errors.zipPostalCode}
          />
          <TextField
            label={t("country")}
            value={t("countryValue")}
            editable={false}
            helper={t("countryNote")}
            accessibilityState={{ disabled: true }}
          />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  titles: { gap: SPACE["1"] },
  fields: { gap: FORM_SPACING.fieldGap + SPACE["1"] },
});
