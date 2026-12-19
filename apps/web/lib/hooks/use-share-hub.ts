"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api/client";
import { getPublicWelperProfile } from "@/lib/services/service-discovery.service";
import { useSession } from "next-auth/react";
import {
  claimHandle,
  handleClaimIssue,
  getProfileViewStats,
  getShareProfileInfo,
} from "@/lib/services/share-service";

/** SHARE-004 — Share hub queries/mutations (welper-only endpoints). */

export function useShareProfileInfo(enabled: boolean = true) {
  const { data: session, status } = useSession();
  return useQuery({
    queryKey: ["shareProfileInfo", session?.user?.id],
    queryFn: getShareProfileInfo,
    enabled: enabled && status === "authenticated",
    staleTime: 0,
  });
}

// Check the recipient's actual endpoint. Only the owner can see why a profile is hidden.
export function useShareAccess(welperId: string) {
  const { status } = useSession();
  return useQuery({
    queryKey: ["shareProfileInfo", welperId, "access"],
    enabled: status === "authenticated",
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      try {
        const profile = await getPublicWelperProfile(welperId);
        if (profile.welperId !== welperId || !Array.isArray(profile.serviceOfferings)) {
          throw new Error("Invalid public profile");
        }
        return { profile, handle: profile.handle, blockedReason: null };
      } catch (error) {
        if (!(error instanceof ApiClientError && error.statusCode === 404)) throw error;
        const owner = await getShareProfileInfo();
        return { handle: null, blockedReason: owner?.blockedReason ?? ("unavailable" as const) };
      }
    },
  });
}

export function useProfileViewStats(enabled: boolean = true) {
  const { data: session, status } = useSession();
  return useQuery({
    queryKey: ["profileViewStats", session?.user?.id],
    queryFn: getProfileViewStats,
    enabled: enabled && status === "authenticated",
    staleTime: 0,
  });
}

export function useClaimHandle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (handle: string) => claimHandle(handle),
    onSettled: (_, error) => {
      if (error && handleClaimIssue(error) !== "alreadySet") return;
      // The handle rides on both the share info and the /me-backed profile cache.
      void queryClient.invalidateQueries({ queryKey: ["shareProfileInfo"] });
      void queryClient.invalidateQueries({ queryKey: ["welperProfile"] });
    },
  });
}
