import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  Banner,
  BottomBar,
  Button,
  Checkbox,
  Chip,
  confirmAction,
  Heading,
  Screen,
  Select,
  Skeleton,
  SPACE,
  Text,
  TextArea,
  TextField,
  useToast,
} from "@welpco/ui-native";
import { useDiscoveryCategories } from "@/data/discovery";
import { useDeleteOffering, useMyOfferings, useSaveOffering } from "@/data/welper-setup";
import { useCategoryDisplayName } from "@/features/booking/copy";
import { BackHeader } from "@/features/welper-setup/back-header";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  EMPTY_OFFERING,
  EXPERIENCE_MAX,
  mainCategories,
  offeringPayload,
  offeringToForm,
  RATE_MAX,
  RATE_MIN,
  subcategoriesOf,
  validateOffering,
  type OfferingError,
  type OfferingField,
  type OfferingFormValues,
} from "@/features/welper-setup/forms";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

/** Add a service, or edit one (`?id=`). */
export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useTranslations("mobile.setup");
  const ts = useTranslations("mobile.setup.services");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const offerings = useMyOfferings();
  const categories = useDiscoveryCategories();
  const displayName = useCategoryDisplayName();
  const save = useSaveOffering();
  const remove = useDeleteOffering();

  const [values, setValues] = useState<OfferingFormValues>(EMPTY_OFFERING);
  const [errors, setErrors] = useState<Partial<Record<OfferingField, OfferingError>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const loaded = useRef(false);

  const all = useMemo(() => categories.data ?? [], [categories.data]);
  const existing = id ? offerings.data?.find((offering) => offering.id === id) : undefined;
  const loading = categories.isLoading || (Boolean(id) && offerings.isLoading);

  useEffect(() => {
    if (loaded.current || !existing || all.length === 0) return;
    loaded.current = true;
    setValues(offeringToForm(existing, all));
  }, [existing, all]);

  const categoryOptions = useMemo(
    () => mainCategories(all).map((category) => ({ value: category.id, label: displayName(category.name) })),
    [all, displayName],
  );
  const subcategories = subcategoriesOf(all, values.categoryId);

  function set<K extends keyof OfferingFormValues>(key: K, value: OfferingFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setSubmitError(null);
  }

  const errorText = (field: OfferingField) => {
    const code = errors[field];
    if (!code) return null;
    return ts(`errors.${code}`, {
      min: field === "rate" ? RATE_MIN : DESCRIPTION_MIN,
      max: field === "rate" ? RATE_MAX : field === "experience" ? EXPERIENCE_MAX : DESCRIPTION_MAX,
    });
  };

  async function handleSave() {
    if (save.isPending) return;
    const found = validateOffering(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    try {
      await save.mutateAsync({ id: existing?.id, data: offeringPayload(values) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("saved"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (error) {
      if (!handleGuard(error)) setSubmitError(errorMessage(error, t("saveFailed")));
    }
  }

  async function handleDelete() {
    if (!existing) return;
    const ok = await confirmAction({
      title: ts("deleteTitle"),
      message: ts("deleteMessage"),
      confirmLabel: ts("delete"),
      cancelLabel: t("cancel"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(existing.id);
      toast.show({ message: ts("deleted"), tone: "success" });
      router.back();
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, ts("deleteFailed")), tone: "danger" });
    }
  }

  return (
    <Screen
      header={<BackHeader label={t("back")} />}
      footer={
        <BottomBar>
          <Button onPress={handleSave} loading={save.isPending} disabled={loading}>
            {t("save")}
          </Button>
        </BottomBar>
      }
    >
      <Heading size="7">{id ? ts("editTitle") : ts("newTitle")}</Heading>
      {submitError ? <Banner tone="danger" title={submitError} /> : null}

      {loading ? (
        <View style={styles.fields}>
          <Skeleton height={48} />
          <Skeleton height={140} />
          <Skeleton height={48} />
        </View>
      ) : categories.isError ? (
        <Banner tone="danger" title={t("loadFailed")} actionLabel={t("retry")} onAction={() => void categories.refetch()} />
      ) : (
        <>
          <Select
            label={ts("category")}
            required
            value={values.categoryId || null}
            onChange={(value) => {
              set("categoryId", value);
              setValues((current) => ({ ...current, subcategoryIds: [] }));
            }}
            options={categoryOptions}
            placeholder={ts("categoryPlaceholder")}
            closeLabel={t("cancel")}
            error={errorText("categoryId")}
          />
          {subcategories.length > 0 ? (
            <View style={styles.group}>
              <Text size="2" weight="medium">
                {ts("subcategories")}
              </Text>
              <Text size="2" color="muted">
                {ts("subcategoriesHelp")}
              </Text>
              <View style={styles.chips}>
                {subcategories.map((sub) => {
                  const selected = values.subcategoryIds.includes(sub.id);
                  return (
                    <Chip
                      key={sub.id}
                      label={displayName(sub.name)}
                      selected={selected}
                      onPress={() =>
                        set(
                          "subcategoryIds",
                          selected
                            ? values.subcategoryIds.filter((value) => value !== sub.id)
                            : [...values.subcategoryIds, sub.id],
                        )
                      }
                    />
                  );
                })}
              </View>
            </View>
          ) : null}
          <TextArea
            label={ts("description")}
            required
            value={values.description}
            onChangeText={(value) => set("description", value)}
            placeholder={ts("descriptionPlaceholder")}
            maxLength={DESCRIPTION_MAX}
            counter={ts("descriptionCounter", { count: values.description.trim().length, max: DESCRIPTION_MAX })}
            error={errorText("description")}
            lines={5}
          />
          <TextField
            label={ts("rateLabel")}
            required
            value={values.rate}
            onChangeText={(value) => set("rate", value.replace(/[^0-9.,]/g, ""))}
            placeholder={ts("ratePlaceholder")}
            keyboardType="decimal-pad"
            inputMode="decimal"
            helper={ts("rateHelp")}
            error={errorText("rate")}
          />
          <TextField
            label={ts("experience")}
            value={values.experience}
            onChangeText={(value) => set("experience", value.replace(/[^0-9]/g, ""))}
            placeholder={ts("experiencePlaceholder")}
            keyboardType="number-pad"
            error={errorText("experience")}
          />
          <Checkbox checked={values.active} onChange={(checked) => set("active", checked)} label={ts("activeLabel")} />
          {existing ? (
            <Button variant="ghost" onPress={handleDelete} loading={remove.isPending}>
              {ts("delete")}
            </Button>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fields: { gap: SPACE["4"] },
  group: { gap: SPACE["2"] },
  // Wraps instead of scrolling sideways, so every choice is visible at once.
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
});
