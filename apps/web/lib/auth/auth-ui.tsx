"use client";

import { createContext, useContext } from "react";

/** Short notes shown under a sign-up step, keyed by step. */
export type AuthTips = Record<string, string>;

interface AuthUi {
  version: "classic" | "next";
  tips: AuthTips;
}

const AuthUiContext = createContext<AuthUi>({ version: "classic", tips: {} });

export const AuthUiProvider = AuthUiContext.Provider;

/** Which look the sign-in area renders in; classic unless the v2 shell is mounted. */
export function useAuthUi(): AuthUi {
  return useContext(AuthUiContext);
}
