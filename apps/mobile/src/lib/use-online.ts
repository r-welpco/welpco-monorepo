import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";

function subscribe(listener: () => void) {
  return onlineManager.subscribe(listener);
}

/** Whether the device currently has a connection (fed by NetInfo, see `query-client.ts`). */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => onlineManager.isOnline());
}
