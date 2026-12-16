"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { TicketFields } from "@/lib/services/admin-support-tickets-service";

export type TicketDraft = { revision: number; changes: Partial<TicketFields>; reply: string };
const Drafts = createContext<Map<string, TicketDraft> | null>(null);

// Survive a trip to a related record in this workspace. Never put notes in URLs or browser storage.
export function TicketDraftProvider({ children }: { children: ReactNode }) {
  const [drafts] = useState(() => new Map<string, TicketDraft>());
  return <Drafts.Provider value={drafts}>{children}</Drafts.Provider>;
}

export function useTicketDrafts() {
  const drafts = useContext(Drafts);
  if (!drafts) throw new Error("Ticket draft provider is missing");
  return drafts;
}
