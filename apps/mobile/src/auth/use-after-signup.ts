import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "./auth-context";

/** Right after finishing signup, open the verification code screen once (Phase 1, D3). */
export function useAfterSignupRedirect() {
  const { afterSignup, clearAfterSignup } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (afterSignup !== "verify-email") return;
    clearAfterSignup();
    router.push("/verify-email");
  }, [afterSignup, clearAfterSignup, router]);
}
