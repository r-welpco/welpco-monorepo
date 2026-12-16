"use client";

import { signOut } from "next-auth/react";
import { useState } from "react";
import { clearTokenCache } from "@/lib/api/get-token";
import styles from "./collection.module.css";

// A rejected API token can outlive its validity in the browser session.
// End that session before visiting /login, or the proxy sends us back home.
export function SignInAgain() {
  const [state, setState] = useState<"ready" | "pending" | "failed">("ready");
  async function restart() {
    setState("pending");
    clearTokenCache();
    try {
      await signOut({ redirect: false });
      window.location.replace("/login");
    } catch {
      setState("failed");
    }
  }
  return <>
    <button className={styles.soft} type="button" disabled={state === "pending"} onClick={restart}>
      {state === "pending" ? "Opening sign-in…" : "Sign in again"}
    </button>
    {state === "failed" && <span role="alert">Could not reach sign-in. Check your connection and try again.</span>}
  </>;
}
