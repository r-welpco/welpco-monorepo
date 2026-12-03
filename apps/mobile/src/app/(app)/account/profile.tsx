import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import {
  BottomBar,
  Button,
  Heading,
  IconButton,
  Screen,
  Skeleton,
  SPACE,
  Text,
  TextField,
  useToast,
} from "@welpco/ui-native";
import { NAME_MAX } from "@welpco/validation";
import { useCustomerProfile, useUpdateCustomerProfile } from "@/data/profile";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

/** Edit first and last name (what Welpers see on a booking request). */
export default function ProfileScreen() {
  const t = useTranslations("mobile.account");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const profile = useCustomerProfile();
  const update = useUpdateCustomerProfile();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [errors, setErrors] = useState<{ firstName?: string; lastName?: string }>({});

  useEffect(() => {
    if (!profile.data) return;
    setFirstName(profile.data.firstName ?? "");
    setLastName(profile.data.lastName ?? "");
  }, [profile.data]);

  function validate() {
    const next: typeof errors = {};
    if (!firstName.trim()) next.firstName = t("firstNameRequired");
    else if (firstName.trim().length > NAME_MAX) next.firstName = t("nameTooLong", { max: NAME_MAX });
    if (!lastName.trim()) next.lastName = t("lastNameRequired");
    else if (lastName.trim().length > NAME_MAX) next.lastName = t("nameTooLong", { max: NAME_MAX });
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSave() {
    if (!validate() || update.isPending) return;
    try {
      await update.mutateAsync({ firstName: firstName.trim(), lastName: lastName.trim() });
      toast.show({ message: t("profileSaved"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (error) {
      if (handleGuard(error)) return;
      toast.show({ message: errorMessage(error, t("saveFailed")), tone: "danger" });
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
          <Button onPress={handleSave} loading={update.isPending} disabled={profile.isLoading}>
            {t("save")}
          </Button>
        </BottomBar>
      }
    >
      <Heading size="7">{t("personalInfo")}</Heading>
      <Text color="muted">{t("personalInfoHelp")}</Text>
      {profile.isLoading ? (
        <View style={styles.skeletons}>
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : (
        <>
          <TextField
            label={t("firstName")}
            required
            value={firstName}
            onChangeText={(v) => {
              setFirstName(v);
              setErrors((e) => ({ ...e, firstName: undefined }));
            }}
            autoComplete="given-name"
            textContentType="givenName"
            error={errors.firstName}
            returnKeyType="next"
          />
          <TextField
            label={t("lastName")}
            required
            value={lastName}
            onChangeText={(v) => {
              setLastName(v);
              setErrors((e) => ({ ...e, lastName: undefined }));
            }}
            autoComplete="family-name"
            textContentType="familyName"
            error={errors.lastName}
            returnKeyType="done"
            onSubmitEditing={handleSave}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  skeletons: { gap: SPACE["4"] },
});
