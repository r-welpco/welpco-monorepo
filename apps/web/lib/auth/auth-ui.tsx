"use client";

import { createContext, useContext } from "react";

/** Short notes shown under a sign-up step, keyed by step. */
export type AuthTips = Record<string, string>;

export type AuthTourArt =
  | {
      kind: "search";
      query: string;
      results: { name: string; meta: string; rating: string }[];
    }
  | {
      kind: "profile";
      name: string;
      service: string;
      badge: string;
      rating: string;
      quote: string;
    }
  | { kind: "list"; lines: { icon: string; text: string }[]; badge: string };

export interface AuthTourSlide {
  title: string;
  body: string;
  art: AuthTourArt;
}

/** Slides of the sign-up side panel in the redesign, one set per role. */
export interface AuthTour {
  sets: Record<"generic" | "customer" | "welper", AuthTourSlide[]>;
}

interface AuthUi {
  version: "classic" | "next";
  tips: AuthTips;
  tour?: AuthTour;
}

const AuthUiContext = createContext<AuthUi>({ version: "classic", tips: {} });

export const AuthUiProvider = AuthUiContext.Provider;

/** Which look the sign-in area renders in; classic unless the v2 shell is mounted. */
export function useAuthUi(): AuthUi {
  return useContext(AuthUiContext);
}
