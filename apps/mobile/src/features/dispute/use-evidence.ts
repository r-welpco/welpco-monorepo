import { useCallback, useEffect, useReducer, useRef } from "react";
import { ActionSheetIOS, Alert, Linking, Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { uploadDisputeEvidence } from "@welpco/api-client/services/dispute-evidence-upload-service";
import type { NativeUpload } from "@welpco/api-client/services/upload-service";
import { useToast } from "@welpco/ui-native";
import { useTranslations } from "@/i18n";
import { useErrorMessage } from "@/lib/errors";
import {
  EVIDENCE_JPEG_QUALITY,
  evidenceReducer,
  evidenceResize,
  MAX_EVIDENCE,
  remainingSlots,
  type EvidenceItem,
} from "./evidence-queue";

/** Time for the source chooser to finish dismissing before presenting the picker. */
const PICKER_PRESENT_DELAY_MS = 400;

/**
 * Re-encodes a photo to JPEG (long edge ≤ 2048 px, quality 0.8). Writing a
 * new file drops EXIF, including GPS, and turns HEIC into JPEG (D6).
 */
export async function prepareEvidenceImage(
  uri: string,
  width?: number | null,
  height?: number | null,
): Promise<{ uri: string }> {
  const context = ImageManipulator.manipulate(uri);
  const resize = evidenceResize(width, height);
  if (resize) context.resize(resize);
  const image = await context.renderAsync();
  try {
    let target = image;
    // Unknown picker size: check the decoded image and resize in a second pass.
    if (!resize) {
      const late = evidenceResize(image.width, image.height);
      if (late) target = await ImageManipulator.manipulate(image).resize(late).renderAsync();
    }
    const saved = await target.saveAsync({ format: SaveFormat.JPEG, compress: EVIDENCE_JPEG_QUALITY });
    if (target !== image) target.release();
    return { uri: saved.uri };
  } finally {
    image.release();
    context.release();
  }
}

interface Source {
  id: string;
  uri: string;
  width?: number;
  height?: number;
}

export type EvidenceUploader = (file: NativeUpload) => Promise<{ key: string }>;

/**
 * Evidence photos for a report (or a service receipt): pick (camera or
 * library), re-encode, upload right away, retry or remove. Submit waits
 * until nothing is in flight. `upload` defaults to dispute evidence.
 */
export function useEvidence(upload: EvidenceUploader = uploadDisputeEvidence) {
  const t = useTranslations("mobile.dispute.photos");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [items, dispatch] = useReducer(evidenceReducer, [] as EvidenceItem[]);
  const counter = useRef(0);
  const sources = useRef(new Map<string, Source>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const safeDispatch = useCallback((action: Parameters<typeof dispatch>[0]) => {
    if (mounted.current) dispatch(action);
  }, []);

  const run = useCallback(
    async (source: Source, alreadyProcessed: string | null) => {
      try {
        let uri = alreadyProcessed;
        if (!uri) {
          uri = (await prepareEvidenceImage(source.uri, source.width, source.height)).uri;
          sources.current.set(source.id, { ...source, uri });
          safeDispatch({ type: "processed", id: source.id, uri });
        }
        const n = Number(source.id.split("-").at(-1)) || 1;
        const { key } = await upload({ uri, name: `evidence-${n}.jpg`, type: "image/jpeg" });
        safeDispatch({ type: "uploaded", id: source.id, key });
      } catch (error) {
        safeDispatch({ type: "failed", id: source.id, error: errorMessage(error, t("failed")) });
      }
    },
    [errorMessage, safeDispatch, t, upload],
  );

  const addAssets = useCallback(
    (assets: ImagePicker.ImagePickerAsset[], room: number) => {
      const picked = assets.slice(0, room).map<Source>((asset) => {
        counter.current += 1;
        return { id: `photo-${counter.current}`, uri: asset.uri, width: asset.width, height: asset.height };
      });
      if (picked.length === 0) return;
      for (const source of picked) sources.current.set(source.id, source);
      dispatch({ type: "add", items: picked.map(({ id, uri }) => ({ id, uri })) });
      for (const source of picked) void run(source, null);
    },
    [run],
  );

  const takePhoto = useCallback(async () => {
    const room = remainingSlots(items);
    if (room === 0) return;
    let permission = await ImagePicker.getCameraPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t("cameraDeniedTitle"), t("cameraDeniedMessage"), [
        { text: t("cancel"), style: "cancel" },
        { text: t("openSettings"), onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    try {
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1, exif: false });
      if (!result.canceled) addAssets(result.assets, room);
    } catch {
      toast.show({ message: t("pickFailed"), tone: "danger" });
    }
  }, [addAssets, items, t, toast]);

  const chooseFromLibrary = useCallback(async () => {
    const room = remainingSlots(items);
    if (room === 0) return;
    try {
      // The system photo picker needs no library permission.
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: room > 1,
        selectionLimit: room,
        orderedSelection: true,
        quality: 1,
        exif: false,
      });
      if (!result.canceled) addAssets(result.assets, room);
    } catch {
      toast.show({ message: t("pickFailed"), tone: "danger" });
    }
  }, [addAssets, items, t, toast]);

  /** Camera or library, as a native choice. */
  const add = useCallback(() => {
    if (remainingSlots(items) === 0) {
      toast.show({ message: t("limitReached", { max: MAX_EVIDENCE }), tone: "info" });
      return;
    }
    // iOS can't present the camera/picker while the chooser is still animating
    // away (over a modal it silently does nothing), so wait for it to close.
    const afterDismiss = (fn: () => Promise<void>) => setTimeout(() => void fn(), PICKER_PRESENT_DELAY_MS);
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: t("sourceTitle"),
          options: [t("takePhoto"), t("chooseLibrary"), t("cancel")],
          cancelButtonIndex: 2,
        },
        (index) => {
          if (index === 0) afterDismiss(takePhoto);
          if (index === 1) afterDismiss(chooseFromLibrary);
        },
      );
      return;
    }
    Alert.alert(t("sourceTitle"), undefined, [
      { text: t("takePhoto"), onPress: () => afterDismiss(takePhoto) },
      { text: t("chooseLibrary"), onPress: () => afterDismiss(chooseFromLibrary) },
      { text: t("cancel"), style: "cancel" },
    ]);
  }, [chooseFromLibrary, items, t, takePhoto, toast]);

  const retry = useCallback(
    (id: string) => {
      const item = items.find((i) => i.id === id);
      const source = sources.current.get(id);
      if (!item || !source) return;
      dispatch({ type: "retry", id });
      void run(source, item.processed ? item.uri : null);
    },
    [items, run],
  );

  const remove = useCallback((id: string) => {
    sources.current.delete(id);
    dispatch({ type: "remove", id });
  }, []);

  return { items, add, retry, remove };
}
