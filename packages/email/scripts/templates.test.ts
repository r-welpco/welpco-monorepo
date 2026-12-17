import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getBookingEmailHtml,
  getPaymentEmailHtml,
  getVerificationEmailHtml,
  stripHtml,
} from "../src";

const url = "https://example.test/booking?a=1&b=2";

for (const locale of ["en", "fr"] as const) {
  const fr = locale === "fr";

  test(locale + " confirmation puts the appointment and link before guidance", () => {
    const html = getBookingEmailHtml({
      locale,
      type: "booking_accepted",
      variables: {
        firstName: "Alex",
        serviceName: "Dog walking",
        welperName: "Jamie & Co",
        scheduledDate: "2026-12-21",
        startTime: "09:00:00",
        endTime: "11:00",
        bookingUrl: url,
      },
    });
    assert.match(html, /Jamie &amp; Co/);
    const text = stripHtml(html);
    const date = fr ? "lundi 21 décembre 2026" : "Monday, December 21, 2026";
    const hours = fr ? "9 h 00 – 11 h 00" : "9:00 AM – 11:00 AM";
    const guidance = fr ? "Avant le service" : "Before the visit";
    assert.equal(text.split(date).length, 2);
    assert.ok(text.indexOf(hours) > text.indexOf(date));
    assert.ok(text.indexOf(url) > text.indexOf(hours));
    assert.ok(text.indexOf(guidance) > text.indexOf(url));
    assert.doesNotMatch(text, /mso-hide|<table|&amp;/);
  });

  test(locale + " payments show only supplied amounts in major units", () => {
    for (const type of ["payment_captured_customer", "payment_captured_welper", "payment_refund"] as const) {
      const html = getPaymentEmailHtml({
        type, locale, variables: { amount: "41.39", currency: "cad" },
      });
      assert.match(stripHtml(html), fr ? /41,39\s*CAD/ : /CAD\s*41\.39/);
      const missing = getPaymentEmailHtml({ type, locale, variables: {} });
      assert.doesNotMatch(stripHtml(missing), /CAD|NaN|undefined/);
    }
  });

  test(locale + " verification keeps the code and working link in plain text", () => {
    const html = getVerificationEmailHtml({ locale, code: "012345", verificationUrl: url });
    assert.equal(html.split("012345").length, 2);
    const text = stripHtml(html);
    assert.match(text, /012345/);
    assert.ok(text.includes(url));
  });
}
