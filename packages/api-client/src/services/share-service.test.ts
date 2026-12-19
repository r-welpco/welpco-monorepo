import { afterEach, expect, it, vi } from "vitest";
import { apiClient } from "../client";
import { getProfileViewStats } from "./share-service";

afterEach(() => vi.restoreAllMocks());

it("keeps lifetime sources separate when recent data is unavailable", async () => {
  const totals = { total: 9, last30DaysTotal: 0, totalsBySrc: [{ src: "link", count: 9 }] };
  const get = vi.spyOn(apiClient, "get").mockResolvedValueOnce(totals)
    .mockResolvedValueOnce({ ...totals, last30DaysBySrc: [] });
  expect((await getProfileViewStats()).last30DaysBySrc).toBeUndefined();
  expect(get).toHaveBeenCalledWith("/api/profiles/me/profile-views");
  expect((await getProfileViewStats()).last30DaysBySrc).toEqual([]);
});

it("does not turn an invalid report into a real zero", async () => {
  vi.spyOn(apiClient, "get").mockResolvedValueOnce({});
  await expect(getProfileViewStats()).rejects.toThrow("Invalid profile view totals");
});
