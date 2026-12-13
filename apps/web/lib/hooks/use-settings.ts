import { useMutation } from "@tanstack/react-query";
import {
  accountDeletionBlockersOf,
  changePassword,
  confirmEmailChange,
  updateEmail,
  deleteAccount,
  type AccountDeletionBlocker,
} from "@/lib/services/user-service";

export function useChangePassword() {
  return useMutation({
    mutationFn: ({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) =>
      changePassword(currentPassword, newPassword),
  });
}

/** Asks for the change: a code goes to the new address, nothing is swapped yet. */
export function useUpdateEmail() {
  return useMutation({
    mutationFn: ({ email, currentPassword }: { email: string; currentPassword: string }) =>
      updateEmail(email, currentPassword),
  });
}

export function useConfirmEmailChange() {
  return useMutation({
    mutationFn: ({ code }: { code: string }) => confirmEmailChange(code),
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: () => deleteAccount(),
  });
}

/**
 * Why an account deletion was refused, in the reader's words: one line per
 * thing still open. Null when the error is something else.
 */
export function deletionBlockerLines(
  error: unknown,
  labels: Record<AccountDeletionBlocker, string>,
): string[] | null {
  const blockers = accountDeletionBlockersOf(error);
  if (!blockers) return null;
  return blockers.flatMap((blocker) => (labels[blocker] ? [labels[blocker]] : []));
}
