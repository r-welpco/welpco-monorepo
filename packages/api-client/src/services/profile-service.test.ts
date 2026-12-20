import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../client";
import { addAvailabilityException, getAvailability, getAvailabilityExceptions } from "./profile-service";

afterEach(() => vi.restoreAllMocks());

describe("loading the editable week", () => {
  it("distinguishes an explicitly empty schedule from failed or incomplete reads", async () => {
    const get = vi.spyOn(apiClient, "get");
    get.mockResolvedValueOnce({ id: "w", timeSlots: [] });
    await expect(getAvailability("w")).resolves.toMatchObject({ timeSlots: [] });
    for (const statusCode of [401, 404, 500]) {
      get.mockRejectedValueOnce({ statusCode });
      await expect(getAvailability("w")).rejects.toMatchObject({ statusCode });
    }
    get.mockResolvedValueOnce({ id: "w" });
    await expect(getAvailability("w")).rejects.toThrow("Invalid availability response");
    get.mockResolvedValueOnce({ id: "w", timeSlots: [
      { dayOfWeek: 1, startTime: "08:00", endTime: "12:00" },
      { dayOfWeek: 7, startTime: "08:00", endTime: "12:00" },
    ] });
    await expect(getAvailability("w")).rejects.toThrow("Invalid availability response");
  });
});

describe("dated availability", () => {
  it("does not present failed calendar reads as free time", async () => {
    const get = vi.spyOn(apiClient, "get");
    for (const statusCode of [401, 404, 500]) {
      get.mockRejectedValueOnce({ statusCode });
      await expect(getAvailabilityExceptions("w")).rejects.toMatchObject({ statusCode });
    }
    get.mockResolvedValueOnce({});
    await expect(getAvailabilityExceptions("w")).rejects.toThrow("Invalid time off response");
    get.mockResolvedValueOnce([]);
    await expect(getAvailabilityExceptions("w")).resolves.toEqual([]);
  });

  it("sends a local partial break as one date and two clock values", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({});
    const times = { startTime: "11:00", endTime: "11:45", available: false };
    await addAvailabilityException("w", { ...times, date: new Date("2027-01-04T00:00:00Z") });
    expect(post).toHaveBeenCalledWith("/api/profiles/me/availability/exceptions", {
      ...times, calendarId: "w", date: "2027-01-04",
    });
  });
});
