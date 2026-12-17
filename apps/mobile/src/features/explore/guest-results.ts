import type { SearchFilters } from "./search-params";

// Signing in replaces the guest stack. Keep just the last list in memory,
// without copying keywords or precise location into the pending account link.
type GuestResults = {
  welperId: string;
  q: string;
  categoryId: string | null;
  filters: SearchFilters;
  offset: number;
};
let last: (GuestResults & { expires: number }) | undefined;

export function rememberGuestResults(results: GuestResults) {
  last = { ...results, expires: Date.now() + 60 * 60 * 1000 };
}

export function guestResults(welperId?: string) {
  return last && last.welperId === welperId && last.expires > Date.now() ? last : undefined;
}
