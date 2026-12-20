import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../client";
import { getUpcomingBookings, welperWeekQuery } from "./booking-service";

afterEach(() => vi.restoreAllMocks());

describe("upcoming booking checks", () => {
  it("reviews all pages beyond the displayed week for a weekly change", async () => {
    const get = vi.spyOn(apiClient, "get")
      .mockResolvedValueOnce({ data: [{ id: "this-week" }], totalPages: 2 })
      .mockResolvedValueOnce({ data: [{ id: "later" }], totalPages: 2 });
    const result = await getUpcomingBookings("2027-01-01");
    expect(result.data.map(item => item.id)).toEqual(["this-week", "later"]);
    expect(get).toHaveBeenLastCalledWith("/api/bookings", {
      params: { dateFrom: "2027-01-01", dateTo: undefined, group: "upcoming", page: 2, limit: 100 },
    });
  });

  it("keeps calendar reads bounded and rejects incomplete checks", async () => {
    const get = vi.spyOn(apiClient, "get")
      .mockResolvedValueOnce({ data: [{ id: "one" }], totalPages: 2 })
      .mockRejectedValueOnce(new Error("offline"));
    await expect(welperWeekQuery("2027-01-01", "2027-01-07").queryFn()).rejects.toThrow("offline");
    expect(get.mock.calls[1]?.[1]?.params?.dateTo).toBe("2027-01-07");
  });
});
