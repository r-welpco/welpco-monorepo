import { planLink, type LinkAccount, type LinkLookups } from "../resolve";
import { decodeTarget, encodeTarget, peekPendingLink, setPendingLink } from "../targets";

const BOOKING = "6f1c2a7e-3b0d-4c8e-9f21-0a1b2c3d4e5f";
const welper: LinkAccount = { id: "w1", accountType: "Welper", emailVerified: true };
const customer: LinkAccount = { id: "c1", accountType: "Customer", emailVerified: false };

const lookups = (participants = { customerId: "c1", welperId: "w1" }): LinkLookups => ({
  booking: jest.fn().mockResolvedValue(participants),
  welperIdForHandle: jest.fn().mockResolvedValue("w9"),
});

describe("planLink", () => {
  it("opens a booking on the side the account is on, switching a Welper's mode", async () => {
    await expect(planLink({ kind: "booking", bookingId: BOOKING }, welper, "customer", lookups())).resolves.toEqual({
      type: "open",
      mode: "welper",
      path: { pathname: "/jobs/[id]", params: { id: BOOKING } },
    });
    await expect(planLink({ kind: "booking", bookingId: BOOKING, view: "receipt" }, customer, "customer", lookups())).resolves.toEqual({
      type: "open",
      mode: "customer",
      path: { pathname: "/bookings/[id]/receipt", params: { id: BOOKING } },
    });
  });

  it("refuses a booking the account isn't part of", async () => {
    await expect(
      planLink({ kind: "booking", bookingId: BOOKING }, customer, "customer", lookups({ customerId: "x", welperId: "y" })),
    ).resolves.toEqual({ type: "notFound" });
  });

  it("opens conversations in either mode", async () => {
    await expect(planLink({ kind: "chat", bookingId: BOOKING }, welper, "welper", lookups())).resolves.toMatchObject({
      type: "open",
      mode: null,
    });
  });

  it("opens shared profiles as a customer, but not your own", async () => {
    await expect(planLink({ kind: "welperHandle", handle: "marie" }, welper, "welper", lookups())).resolves.toEqual({
      type: "open",
      mode: "customer",
      path: { pathname: "/welper/[id]", params: { id: "w9" } },
    });
    await expect(planLink({ kind: "welper", welperId: "w1" }, welper, "customer", lookups())).resolves.toEqual({
      type: "tab",
      mode: "welper",
      path: null,
    });
  });

  it("sends inbox links to the right tab and payouts to Welpers only", async () => {
    await expect(planLink({ kind: "inbox" }, welper, "welper", lookups())).resolves.toEqual({
      type: "tab",
      mode: null,
      path: "/welper-messages",
    });
    await expect(planLink({ kind: "payout" }, customer, "customer", lookups())).resolves.toEqual({
      type: "tab",
      mode: null,
      path: null,
    });
  });

  it("opens verify email only when it's still needed", async () => {
    await expect(planLink({ kind: "verifyEmail" }, customer, "customer", lookups())).resolves.toMatchObject({ path: "/verify-email" });
    await expect(planLink({ kind: "verifyEmail" }, welper, "welper", lookups())).resolves.toMatchObject({ type: "tab" });
  });
});

describe("targets", () => {
  it("round-trips a target through the route param", () => {
    const target = { kind: "chat", bookingId: BOOKING } as const;
    expect(decodeTarget({ target: encodeTarget(target) })).toEqual(target);
  });

  it("rejects malformed or unsafe params", () => {
    expect(decodeTarget({ target: "{nope" })).toBeNull();
    expect(decodeTarget({ target: JSON.stringify({ kind: "booking", bookingId: "../../x" }) })).toBeNull();
    expect(decodeTarget({ target: JSON.stringify({ kind: "deleteAccount" }) })).toBeNull();
  });

  it("parses a raw web path", () => {
    expect(decodeTarget({ to: `/dashboard/messages/${BOOKING}` })).toEqual({ kind: "chat", bookingId: BOOKING });
  });

  it("keeps a pending link, but never a plain home link", () => {
    setPendingLink({ kind: "home" });
    expect(peekPendingLink()).toBeNull();
    setPendingLink({ kind: "inbox" });
    expect(peekPendingLink()).toEqual({ kind: "inbox" });
    setPendingLink(null);
    expect(peekPendingLink()).toBeNull();
  });
});
