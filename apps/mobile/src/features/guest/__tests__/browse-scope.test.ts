import { isGuestLink } from "@/links/targets";
import { browsePaths } from "../browse-scope";

describe("browsePaths", () => {
  it("keeps the signed-in routes for the app", () => {
    const paths = browsePaths("app");
    expect(paths.home).toBe("/explore");
    expect(paths.search({ categoryId: "c1" })).toEqual({ pathname: "/search", params: { categoryId: "c1" } });
    expect(paths.welper("w1")).toEqual({ pathname: "/welper/[id]", params: { id: "w1" } });
  });

  it("keeps guests inside /guest", () => {
    const paths = browsePaths("guest");
    expect(paths.home).toBe("/guest");
    expect(paths.search()).toEqual({ pathname: "/guest/search", params: {} });
    expect(paths.welper("w1")).toEqual({ pathname: "/guest/welper/[id]", params: { id: "w1" } });
  });
});

describe("isGuestLink", () => {
  it("lets guests open welper profiles only", () => {
    expect(isGuestLink({ kind: "welper", welperId: "w1" })).toBe(true);
    expect(isGuestLink({ kind: "welperHandle", handle: "amelie" })).toBe(true);
    expect(isGuestLink({ kind: "booking", bookingId: "b1" })).toBe(false);
    expect(isGuestLink({ kind: "inbox" })).toBe(false);
  });
});
