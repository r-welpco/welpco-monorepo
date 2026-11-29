import { useEffect, useRef, useState } from "react";
import { ActionSheetIOS, Alert, Linking, Platform, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import {
  Avatar,
  Banner,
  BottomBar,
  Button,
  Heading,
  Screen,
  Skeleton,
  SPACE,
  Text,
  TextArea,
  useToast,
} from "@welpco/ui-native";
import { BIO_MAX, BIO_MIN } from "@welpco/validation";
import { uploadProfilePhoto, useUpdateWelperProfile } from "@/data/welper-setup";
import { useWelperProfile } from "@/data/welper";
import { BackHeader } from "@/features/welper-setup/back-header";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";

/** Time for the source chooser to finish dismissing before the picker is presented. */
const PICKER_PRESENT_DELAY_MS = 400;

/** Profile photo and bio: what customers see before they book. */
export default function WelperProfileScreen() {
  const t = useTranslations("mobile.setup");
  const tp = useTranslations("mobile.setup.profile");
  const router = useRouter();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
  const profile = useWelperProfile();
  const update = useUpdateWelperProfile();

  const [bio, setBio] = useState("");
  const [bioError, setBioError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const loaded = useRef(false);

  // Fill once; later refetches (after a photo upload) shouldn't overwrite typing.
  useEffect(() => {
    if (loaded.current || !profile.data) return;
    loaded.current = true;
    setBio(profile.data.bio ?? "");
  }, [profile.data]);

  const name = [profile.data?.firstName, profile.data?.lastName].filter(Boolean).join(" ") || profile.data?.displayName || "";
  const photoUrl = profile.data?.photoUrl ?? null;

  async function savePhoto(asset: ImagePicker.ImagePickerAsset) {
    setUploading(true);
    try {
      const url = await uploadProfilePhoto(asset);
      await update.mutateAsync({ photoUrl: url });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: tp("photoSaved"), tone: "success", icon: "checkmark-circle" });
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, tp("photoFailed")), tone: "danger" });
    } finally {
      setUploading(false);
    }
  }

  async function pick(source: "camera" | "library") {
    try {
      if (source === "camera") {
        let permission = await ImagePicker.getCameraPermissionsAsync();
        if (!permission.granted && permission.canAskAgain) permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert(tp("cameraDeniedTitle"), tp("cameraDeniedMessage"), [
            { text: t("cancel"), style: "cancel" },
            { text: tp("openSettings"), onPress: () => void Linking.openSettings() },
          ]);
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
        exif: false,
      };
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? null : result.assets[0];
      if (asset) await savePhoto(asset);
    } catch {
      toast.show({ message: tp("photoFailed"), tone: "danger" });
    }
  }

  async function removePhoto() {
    try {
      await update.mutateAsync({ photoUrl: null });
      toast.show({ message: tp("photoRemoved"), tone: "success" });
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, t("saveFailed")), tone: "danger" });
    }
  }

  function choosePhoto() {
    const labels = [tp("takePhoto"), tp("chooseFromLibrary"), ...(photoUrl ? [tp("removePhoto")] : []), t("cancel")];
    const run = (index: number) => {
      // iOS won't present the picker while the chooser is still closing.
      if (index === 0) setTimeout(() => void pick("camera"), PICKER_PRESENT_DELAY_MS);
      else if (index === 1) setTimeout(() => void pick("library"), PICKER_PRESENT_DELAY_MS);
      else if (photoUrl && index === 2) void removePhoto();
    };
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: labels, cancelButtonIndex: labels.length - 1, destructiveButtonIndex: photoUrl ? 2 : undefined },
        run,
      );
    } else {
      Alert.alert(tp("photoHeader"), undefined, [
        ...labels.slice(0, -1).map((text, index) => ({ text, onPress: () => run(index) })),
        { text: t("cancel"), style: "cancel" as const },
      ]);
    }
  }

  async function saveBio() {
    const text = bio.trim();
    if (text.length < BIO_MIN) return setBioError(tp("bioMin", { min: BIO_MIN }));
    if (text.length > BIO_MAX) return setBioError(tp("bioMax", { max: BIO_MAX }));
    try {
      await update.mutateAsync({ bio: text });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show({ message: t("saved"), tone: "success", icon: "checkmark-circle" });
      router.back();
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, t("saveFailed")), tone: "danger" });
    }
  }

  return (
    <Screen
      header={<BackHeader label={t("back")} />}
      footer={
        <BottomBar>
          <Button onPress={saveBio} loading={update.isPending && !uploading} disabled={profile.isLoading || uploading}>
            {t("save")}
          </Button>
        </BottomBar>
      }
    >
      <Heading size="7">{tp("title")}</Heading>
      <Text color="muted">{tp("help")}</Text>

      {profile.isLoading ? (
        <View style={styles.block}>
          <Skeleton height={96} />
          <Skeleton height={160} />
        </View>
      ) : profile.isError && !profile.data ? (
        <Banner tone="danger" title={t("loadFailed")} actionLabel={t("retry")} onAction={() => void profile.refetch()} />
      ) : (
        <>
          <View style={styles.photoRow}>
            <Avatar name={name} uri={photoUrl} size="5" />
            <View style={styles.photoText}>
              <Button variant="soft" onPress={choosePhoto} loading={uploading}>
                {uploading ? tp("uploading") : photoUrl ? tp("changePhoto") : tp("addPhoto")}
              </Button>
              <Text size="2" color="muted">
                {tp("photoHint")}
              </Text>
            </View>
          </View>
          <TextArea
            label={tp("bioLabel")}
            required
            value={bio}
            onChangeText={(value) => {
              setBio(value);
              setBioError(null);
            }}
            placeholder={tp("bioPlaceholder")}
            maxLength={BIO_MAX}
            counter={tp("bioCounter", { count: bio.trim().length, max: BIO_MAX })}
            error={bioError}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACE["4"] },
  photoRow: { flexDirection: "row", alignItems: "center", gap: SPACE["4"] },
  photoText: { flex: 1, gap: SPACE["2"], alignItems: "flex-start" },
});
