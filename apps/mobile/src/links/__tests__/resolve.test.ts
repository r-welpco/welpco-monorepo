import { planLink, type LinkAccount, type LinkLookups } from "../resolve";
import * as SecureStore from "expo-secure-store";
import {
  decodeTarget,
  encodeTarget,
  peekPendingLink,
  PENDING_BOOKING_TTL_MS,
  resetPendingLinkForTests,
  setPendingLink,
} from "../targets";

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn((key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

const BOOKING = "6f1c2a7e-3b0d-4c8e-9f21-0a1b2c3d4e5f";
const welper: LinkAccount = { id: "w1", accountType: "Welper", emailVerified: true };
const customer: LinkAccount = { id: "c1", accountType: "Customer", emailVerified: false };

const lookups = (participants = { customerId: "c1", welperId: "w1" }): LinkLookups => ({
  booking: jest.fn().mockResolvedValue(participants),
  welperIdForHandle: jest.fn().mockResolvedValue("w9"),
});

it("preserves the scanned channel when resolving a short profile link", async () => {
  const target = decodeTarget({ to: "/w/marie?src=qr-square" });
  if (!target) throw new Error("Missing target");
  expect(decodeTarget({ target: encodeTarget(target) })).toEqual(target);
  await expect(planLink(target, customer, "customer", lookups())).resolves.toMatchObject({
    path: { pathname: "/welper/[id]", params: { id: "w9", src: "qr-square" } },
  });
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

describe("a guest's booking", () => {
  const OFFERING = "0c9d8e7f-1a2b-4c3d-8e9f-a1b2c3d4e5f6";
  const book = { kind: "book", welperId: "w9", offeringId: OFFERING } as const;

  beforeEach(() => {
    setPendingLink(null);
    resetPendingLinkForTests();
  });

  it("resumes on booking step 1, above the welper's profile, in customer mode", async () => {
    await expect(planLink(book, customer, "customer", lookups())).resolves.toEqual({
      type: "open",
      mode: "customer",
      under: { pathname: "/welper/[id]", params: { id: "w9" } },
      path: { pathname: "/book", params: { welperId: "w9", offeringId: OFFERING } },
    });
    // A Welper account books as a customer, so its mode is switched.
    await expect(planLink(book, welper, "welper", lookups())).resolves.toMatchObject({ type: "open", mode: "customer" });
  });

  it("keeps a guest appointment through sign-in without forwarding unrelated route params", async () => {
    const search = { date: "2099-12-21", startTime: "09:00", endTime: "11:00", postalCode: "H2X 1Y4" };
    const decoded = decodeTarget({ target: JSON.stringify({ ...book, search: { ...search, welperId: "other" } }) });
    expect(decoded).toEqual({ ...book, search });
    await expect(planLink(decoded!, customer, "customer", lookups())).resolves.toMatchObject({
      under: { params: { id: "w9", ...search } },
      path: { params: { welperId: "w9", offeringId: OFFERING, ...search } },
    });
  });

  it("carries an explicit service type into booking only and ignores invalid ids", async () => {
    const choice = { ...book, typeId: "grooming" };
    const decoded = decodeTarget({ target: JSON.stringify(choice) });
    expect(decoded).toEqual(choice);
    await expect(planLink(decoded!, customer, "customer", lookups())).resolves.toMatchObject({
      path: { params: { typeId: "grooming" } },
    });
    expect(decodeTarget({ target: JSON.stringify({ ...book, typeId: "../other" }) })).toEqual(book);
  });

  it("never books the account's own profile", async () => {
    await expect(planLink({ ...book, welperId: "w1" }, welper, "welper", lookups())).resolves.toEqual({
      type: "tab",
      mode: "welper",
      path: null,
    });
  });

  it("round-trips through the route param and rejects bad ids", () => {
    expect(decodeTarget({ target: encodeTarget(book) })).toEqual(book);
    expect(decodeTarget({ target: JSON.stringify({ ...book, offeringId: "../x" }) })).toBeNull();
    expect(decodeTarget({ target: JSON.stringify({ kind: "book", welperId: "w9" }) })).toBeNull();
  });

  it("survives the app closing", () => {
    setPendingLink(book, 1_000);
    expect(SecureStore.setItemAsync).toHaveBeenCalled();
    resetPendingLinkForTests(); // a fresh launch
    expect(peekPendingLink(2_000)).toEqual(book);
  });

  it("is forgotten after a day, and once it has been opened", () => {
    setPendingLink(book, 1_000);
    resetPendingLinkForTests();
    expect(peekPendingLink(1_000 + PENDING_BOOKING_TTL_MS)).toBeNull();

    setPendingLink(book, 1_000);
    setPendingLink(null, 2_000);
    resetPendingLinkForTests();
    expect(peekPendingLink(3_000)).toBeNull();
  });

  it("keeps other links in memory only", () => {
    setPendingLink({ kind: "inbox" }, 1_000);
    resetPendingLinkForTests();
    expect(peekPendingLink(2_000)).toBeNull();
  });
});
