import { isOwnPage } from "../own-page";

const BASE = "https://welpco.com";

describe("isOwnPage", () => {
  it("accepts the web app and its pages", () => {
    expect(isOwnPage("https://welpco.com", BASE)).toBe(true);
    expect(isOwnPage("https://welpco.com/embed/turnstile?action=login", BASE)).toBe(true);
    expect(isOwnPage("https://welpco.com?x=1", BASE)).toBe(true);
  });

  it("rejects look-alike hosts that merely start with the same text", () => {
    expect(isOwnPage("https://welpco.com.evil.example/embed/turnstile", BASE)).toBe(false);
    expect(isOwnPage("https://welpco.community/", BASE)).toBe(false);
    expect(isOwnPage("https://welpco.com@evil.example/", BASE)).toBe(false);
    expect(isOwnPage("https://welpco.com:8443/", BASE)).toBe(false);
  });

  it("rejects other sites and an empty base", () => {
    expect(isOwnPage("https://example.com/", BASE)).toBe(false);
    expect(isOwnPage("https://welpco.com/", "")).toBe(false);
  });
});
