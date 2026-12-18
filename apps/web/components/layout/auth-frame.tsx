"use client";

import { AuthBackground as ClassicAuthBackground } from "@welpco/ui/platform/user-management";
import { useAuthUi } from "@/lib/auth/auth-ui";

/** Backdrop of a sign-in page: the classic artwork, or a compact illustrated column in the redesign. */
export function AuthBackground({ children, scene }: {
  children: React.ReactNode;
  scene?: "welcome" | "join" | "key";
}) {
  const { version } = useAuthUi();
  if (version === "next") {
    return (
      <div className="nx-auth-frame">
        {scene && <div className="nx-auth-art" data-scene={scene} aria-hidden="true" />}
        {children}
      </div>
    );
  }
  return <ClassicAuthBackground>{children}</ClassicAuthBackground>;
}
