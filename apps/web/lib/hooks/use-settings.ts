import { useMutation } from "@tanstack/react-query";
import { changePassword, confirmEmailChange, updateEmail, deleteAccount } from "@/lib/services/user-service";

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
