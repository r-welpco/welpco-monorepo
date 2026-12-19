import { useState } from "react";
import { Keyboard, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import type { PublicWelperProfile } from "@welpco/api-client";
import { claimHandle, handleClaimIssue } from "@welpco/api-client/services/share-service";
import { handleIssue, publicWelperDisplayName, suggestHandles } from "@welpco/domain";
import { Button, Text, TextField } from "@welpco/ui-native";
import { useCategoryDisplayName } from "@/features/booking/copy";
import { useTranslations } from "@/i18n";
import { WEB_URL } from "@/lib/config";

export function HandleEditor({ profile, onBack, onSaved }: {
  profile: PublicWelperProfile;
  onBack: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("dashboard.share.handle");
  const common = useTranslations("mobile.shell.common");
  const category = useCategoryDisplayName();
  const service = profile.serviceOfferings[0]?.categoryName;
  const suggestions = suggestHandles(publicWelperDisplayName(profile), service && category(service));
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [review, setReview] = useState(false);
  const handle = value.trim().toLowerCase();
  const host = WEB_URL.replace(/^https?:\/\//, "");
  const claim = useMutation({
    mutationFn: claimHandle,
    retry: false,
    onSuccess: onSaved,
    onError: (err) => {
      const issue = handleClaimIssue(err);
      if (issue === "alreadySet") return onSaved();
      setReview(false);
      setError(t(`errors.${issue}`, { handle }));
    },
  });

  function change(next: string) {
    setValue(next);
    setError(undefined);
  }

  if (review) return (
    <>
      <Text weight="semibold">{t("confirm.title", { handle })}</Text>
      <Text>{t("confirm.description", { host, handle })}</Text>
      <Button loading={claim.isPending} onPress={() => claim.mutate(handle)}>{t("confirm.claim")}</Button>
      <Button variant="outline" disabled={claim.isPending} onPress={() => setReview(false)}>{t("confirm.cancel")}</Button>
    </>
  );

  return (
    <>
      <Text>{t("privacy")}</Text>
      {suggestions.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {suggestions.map(idea => (
            <Button key={idea} variant={handle === idea ? "soft" : "outline"} size="2" onPress={() => change(idea)}>
              {idea}
            </Button>
          ))}
        </View>
      )}
      <TextField label={t("label")} value={value} onChangeText={change} placeholder={t("placeholder")}
        maxLength={30} autoCapitalize="none" autoCorrect={false} helper={t("helper")} error={error} />
      {!handleIssue(handle) && <Text color="primary" weight="semibold">{host}/w/{handle}</Text>}
      <Button onPress={() => {
        Keyboard.dismiss();
        const issue = handleIssue(handle);
        if (issue) setError(t(`errors.${issue}`));
        else setReview(true);
      }}>{t("review")}</Button>
      <Button variant="ghost" onPress={onBack}>{common("back")}</Button>
    </>
  );
}
