import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address, CustomerProfile } from "@welpco/api-client";
import { getCustomerSetupChecklist } from "@welpco/api-client/services/customer-setup-service";
import { getCustomerProfile, updateCustomerProfile } from "@welpco/api-client/services/profile-service";
import { useAuth } from "@/auth/auth-context";
import { queryKeys } from "./keys";

function useIsCustomer() {
  // Customer accounts, and Welper accounts acting as customers (Phase 3, W-D2).
  const { status, mode } = useAuth();
  return status === "signedIn" && mode === "customer";
}

/** The signed-in customer's profile (`GET /api/profiles/me`): name, home address, card flag. */
export function useCustomerProfile() {
  const isCustomer = useIsCustomer();
  return useQuery({
    queryKey: queryKeys.customerProfile,
    queryFn: () => getCustomerProfile(),
    enabled: isCustomer,
  });
}

/** Dashboard setup checklist (verify email, home address, card). */
export function useSetupChecklist() {
  const isCustomer = useIsCustomer();
  return useQuery({
    queryKey: queryKeys.setupChecklist,
    queryFn: getCustomerSetupChecklist,
    enabled: isCustomer,
  });
}

/** True when the customer has a complete home address on file. */
export function hasCompleteAddress(address: Partial<Address> | null | undefined): boolean {
  return Boolean(
    address?.streetAddress?.trim() &&
      address.city?.trim() &&
      address.stateProvince?.trim() &&
      address.zipPostalCode?.trim(),
  );
}

/** Save name and/or home address. Refreshes profile, checklist and readiness. */
export function useUpdateCustomerProfile() {
  const queryClient = useQueryClient();
  const { account } = useAuth();
  return useMutation({
    mutationFn: (data: Partial<CustomerProfile>) => updateCustomerProfile(account?.id ?? "", data),
    onSuccess: (profile) => {
      queryClient.setQueryData(queryKeys.customerProfile, profile);
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerProfile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.setupChecklist });
    },
  });
}
