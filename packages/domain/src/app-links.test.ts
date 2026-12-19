import { describe, expect, it } from "vitest";
import { notificationTarget, parseAppLink } from "./app-links";

const ID = "6f1c2a7e-3b0d-4c8e-9f21-0a1b2c3d4e5f";

describe("parseAppLink", () => {
  it.each([
    [`https://welpco.com/dashboard/bookings/${ID}`, { kind: "booking", bookingId: ID }],
    [`https://welpco.com/fr/dashboard/bookings/${ID}/`, { kind: "booking", bookingId: ID }],
    [`/dashboard/bookings/${ID}/receipt`, { kind: "booking", bookingId: ID, view: "receipt" }],
    ["/dashboard/messages", { kind: "inbox" }],
    [`/dashboard/messages/${ID}?x=1#top`, { kind: "chat", bookingId: ID }],
    ["/dashboard/profile?tab=payout&connect=return", { kind: "payout" }],
    ["https://welpco.com/fr/dashboard/settings?tab=notifications", { kind: "notificationSettings" }],
    ["/dashboard", { kind: "home" }],
    ["/fr/w/marie?src=qr-story", { kind: "welperHandle", handle: "marie", src: "qr-story" }],
    [`/welper/${ID}?src=link&services=123`, { kind: "welper", welperId: ID, src: "link" }],
    [`/welper/${ID}?src=personal-data`, { kind: "welper", welperId: ID }],
    ["/w/marie.t", { kind: "welperHandle", handle: "marie.t" }],
    [`/welper/${ID}`, { kind: "welper", welperId: ID }],
    ["/fr/verification?email=a%40b.c", { kind: "verifyEmail" }],
    [`exp://127.0.0.1:8084/--/dashboard/messages/${ID}`, { kind: "chat", bookingId: ID }],
    [`welpco://dashboard/bookings/${ID}`, { kind: "booking", bookingId: ID }],
  ])("%s", (input, expected) => {
    expect(parseAppLink(input)).toEqual(expected);
  });

  it.each([
    "/dashboard/profile",
    "/dashboard/profile?tab=backgroundCheck",
    "/dashboard/disputes/abc",
    "/dashboard/bookings/abc/edit",
    "/dashboard/bookings/../../etc",
    "/reset-password?token=x",
    "/w/bad handle!",
    "/",
    "",
    null,
  ])("ignores %s", (input) => {
    expect(parseAppLink(input)).toBeNull();
  });
});

describe("notificationTarget", () => {
  it("opens the conversation for a message", () => {
    expect(notificationTarget({ category: "message", bookingId: ID })).toEqual({ kind: "chat", bookingId: ID });
  });

  it("opens the booking for booking, payment, review and dispute events", () => {
    expect(notificationTarget({ category: "payment", bookingId: ID, kind: "captured-customer" })).toEqual({
      kind: "booking",
      bookingId: ID,
    });
  });

  it("opens payouts when money was sent", () => {
    expect(notificationTarget({ category: "payment", kind: "payout_transferred" })).toEqual({ kind: "payout" });
  });

  it("falls back to the link, then home", () => {
    expect(notificationTarget({ url: "https://welpco.com/w/marie" })).toEqual({ kind: "welperHandle", handle: "marie" });
    expect(notificationTarget({ url: "https://welpco.com/dashboard/marketplace/x" })).toEqual({ kind: "home" });
    expect(notificationTarget(undefined)).toEqual({ kind: "home" });
    expect(notificationTarget({ bookingId: "../x" })).toEqual({ kind: "home" });
  });
});
