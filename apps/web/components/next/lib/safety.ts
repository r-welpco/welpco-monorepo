"use client";

/**
 * Block and report another person. A block closes chat, new bookings and job
 * applications between the two; the server enforces it, these hooks only keep
 * the screens in step.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  blockUser,
  listBlockedUsers,
  reportUser,
  unblockUser,
  type ReportUserInput,
} from "@welpco/api-client/services/user-safety-service";

const BLOCKED_KEY = ["blocked-users"] as const;

/** The blocked list, and the open conversation's "blocked" note, are stale after a change. */
function refresh(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: BLOCKED_KEY });
  void queryClient.invalidateQueries({ queryKey: ["booking-chat"] });
}

/** People the signed-in user has blocked. */
export function useBlockedUsers() {
  const { status } = useSession();
  return useQuery({
    queryKey: BLOCKED_KEY,
    queryFn: () => listBlockedUsers(),
    enabled: status === "authenticated",
    staleTime: 60_000,
  });
}

/** Whether the signed-in user has blocked this person. */
export function useIsBlockedByMe(userId: string | undefined): boolean {
  const { data } = useBlockedUsers();
  return !!userId && !!data?.some((entry) => entry.userId === userId);
}

export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => blockUser(userId),
    onSuccess: () => refresh(queryClient),
  });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => unblockUser(userId),
    onSuccess: () => refresh(queryClient),
  });
}

export function useReportUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: ReportUserInput }) => reportUser(userId, input),
    onSuccess: (result) => {
      if (result.blocked) refresh(queryClient);
    },
  });
}
