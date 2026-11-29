import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ServiceOffering, WelperProfile } from "@welpco/api-client";
import {
  confirmBackgroundCheckReturn,
  createBackgroundCheckCheckoutSession,
  getBackgroundCheckStatus,
  resendBackgroundCheckInviteEmail,
  retryBackgroundCheckCertnInvite,
} from "@welpco/api-client/services/background-check-service";
import {
  createServiceOffering,
  deleteServiceOffering,
  getServiceOfferings,
  updateServiceOffering,
  updateWelperProfile,
} from "@welpco/api-client/services/profile-service";
import { getPresignedUrl, uploadFileToS3 } from "@welpco/api-client/services/upload-service";
import { useAuth } from "@/auth/auth-context";
import { prepareEvidenceImage } from "@/features/dispute/use-evidence";
import { openInAppBrowser } from "@/features/welper-home/in-app-browser";
import { useIsWelperMode, welperKeys } from "./welper";

export const setupKeys = {
  offerings: ["welperOfferings"] as const,
  backgroundCheck: ["welperBackgroundCheck"] as const,
};

/** Anything that changes how complete the profile is refreshes the profile and the go-live checklist. */
function refreshProfile(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: welperKeys.profile });
  void queryClient.invalidateQueries({ queryKey: welperKeys.checklist });
}

/** Save bio, photo or service area. */
export function useUpdateWelperProfile() {
  const queryClient = useQueryClient();
  const { account } = useAuth();
  return useMutation({
    mutationFn: (data: Partial<WelperProfile>) => updateWelperProfile(account?.id ?? "", data),
    onSuccess: () => refreshProfile(queryClient),
  });
}

/** Re-encode a picked photo (drops location data), upload it, and return its public URL. */
export async function uploadProfilePhoto(asset: { uri: string; width?: number; height?: number }): Promise<string> {
  const prepared = await prepareEvidenceImage(asset.uri, asset.width, asset.height);
  const name = `profile-${Date.now()}.jpg`;
  const { uploadUrl, publicUrl } = await getPresignedUrl(name, "image/jpeg");
  await uploadFileToS3(uploadUrl, { uri: prepared.uri, name, type: "image/jpeg" });
  return publicUrl;
}

export function useMyOfferings() {
  const enabled = useIsWelperMode();
  return useQuery({ queryKey: setupKeys.offerings, queryFn: () => getServiceOfferings(""), enabled });
}

type OfferingInput = Omit<ServiceOffering, "id" | "welperId" | "createdAt" | "updatedAt">;

/** Create (no `id`) or update a service. */
export function useSaveOffering() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: Partial<OfferingInput> }) =>
      id ? updateServiceOffering(id, data) : createServiceOffering("", data as OfferingInput),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: setupKeys.offerings });
      refreshProfile(queryClient);
    },
  });
}

export function useDeleteOffering() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteServiceOffering(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: setupKeys.offerings });
      refreshProfile(queryClient);
    },
  });
}

export function useBackgroundCheck() {
  const enabled = useIsWelperMode();
  return useQuery({ queryKey: setupKeys.backgroundCheck, queryFn: getBackgroundCheckStatus, enabled });
}

/**
 * Opens Stripe's payment page in the in-app browser. When the person comes
 * back, asks the BFF to confirm the payment (the page's own return goes to
 * the website, which the app can't see) and returns the fresh status.
 */
export function usePayForBackgroundCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ locale, tint }: { locale: "en" | "fr"; tint?: string }) => {
      const { url, sessionId } = await createBackgroundCheckCheckoutSession(locale);
      await openInAppBrowser(url, { tint });
      // Not paid (closed early) is not an error here; the status says where things stand.
      return confirmBackgroundCheckReturn(sessionId).catch(() => getBackgroundCheckStatus());
    },
    onSuccess: (status) => queryClient.setQueryData(setupKeys.backgroundCheck, status),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: setupKeys.backgroundCheck });
      refreshProfile(queryClient);
    },
  });
}

/** `retry` asks for a new invite; `resend` emails the existing one again. */
export function useBackgroundCheckInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: "retry" | "resend") =>
      action === "retry" ? retryBackgroundCheckCertnInvite() : resendBackgroundCheckInviteEmail(),
    onSuccess: (status) => queryClient.setQueryData(setupKeys.backgroundCheck, status),
  });
}
