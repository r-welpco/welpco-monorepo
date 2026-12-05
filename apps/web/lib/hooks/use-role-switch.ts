"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { clearTokenCache } from "@/lib/api/get-token";

/**
 * Dual-role accounts: flips the acting role between welper and customer.
 * Mirrors the handler in the classic dashboard layout.
 */
export function useRoleSwitch(options: {
  currentRole: "customer" | "welper";
  serverAccountType?: string;
}) {
  const { currentRole, serverAccountType } = options;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: session, update: updateSession } = useSession();
  const [isSwitching, setIsSwitching] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  // The earned account type never changes with the acting mode, so it decides
  // whether the switcher is available at all.
  const canSwitch =
    (session?.user?.accountType ?? serverAccountType)?.toLowerCase() === "welper";

  const requestSwitch = useCallback(() => {
    if (canSwitch) setDialogOpen(true);
  }, [canSwitch]);

  const confirmSwitch = useCallback(async () => {
    if (!canSwitch || isSwitching) return;
    setIsSwitching(true);
    try {
      if (currentRole === "welper") {
        // Bootstrap the customer profile row first (idempotent) so the customer
        // home never renders against missing data. The explicit header makes
        // the BFF authorize this call as customer before the session flips.
        await apiClient.post("/api/profiles/me/customer-profile", undefined, {
          headers: { "X-Welpco-Role": "customer" },
        });
        await updateSession({ roleMode: "customer" });
      } else {
        await updateSession({ roleMode: null });
      }
      clearTokenCache();
      await queryClient.invalidateQueries();
      setDialogOpen(false);
      router.push("/dashboard");
      router.refresh();
    } catch (error) {
      console.error(
        "Role switch failed:",
        error instanceof Error ? error.message : error,
      );
    } finally {
      setIsSwitching(false);
    }
  }, [canSwitch, isSwitching, currentRole, updateSession, queryClient, router]);

  return {
    canSwitch,
    isSwitching,
    dialogOpen,
    setDialogOpen,
    requestSwitch,
    confirmSwitch,
    targetRole: (currentRole === "welper" ? "customer" : "welper") as "customer" | "welper",
  };
}
