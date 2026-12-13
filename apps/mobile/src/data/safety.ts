/**
 * Block and report another person. The backend enforces a block (chat, new
 * bookings, job applications); these hooks keep the screens in step.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  blockUser,
  listBlockedUsers,
  reportUser,
  unblockUser,
  type ReportUserInput,
} from "@welpco/api-client/services/user-safety-service";
import { useAuth } from "@/auth/auth-context";
import { queryKeys } from "./keys";

function refresh(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.blockedUsers });
  void queryClient.invalidateQueries({ queryKey: queryKeys.chatThreadRoot });
}

/** People the signed-in user has blocked. */
export function useBlockedUsers() {
  const { account } = useAuth();
  return useQuery({ queryKey: queryKeys.blockedUsers, queryFn: listBlockedUsers, enabled: !!account, staleTime: 60_000 });
}

export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: (userId: string) => blockUser(userId), onSuccess: () => refresh(queryClient) });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: (userId: string) => unblockUser(userId), onSuccess: () => refresh(queryClient) });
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
