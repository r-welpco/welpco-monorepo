"use client";

import { AuthBackground as ClassicAuthBackground } from "@welpco/ui/platform/user-management";
import { useAuthUi } from "@/lib/auth/auth-ui";

/** Backdrop of a sign-in page: the classic artwork, or a plain column in the redesign. */
export function AuthBackground({ children }: { children: React.ReactNode }) {
  const { version } = useAuthUi();
  if (version === "next") {
    return <div className="nx-auth-frame">{children}</div>;
  }
  return <ClassicAuthBackground>{children}</ClassicAuthBackground>;
}
