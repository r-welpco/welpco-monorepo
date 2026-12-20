import { describe, expect, it } from "vitest";
import { calendarColors, calendarKinds, paletteName, paletteNames } from "./calendar-palette";

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

describe("calendar appearance", () => {
  it("defaults missing or invalid preferences to the original colors", () => {
    for (const input of [undefined, null, "", "constructor", "other"]) expect(paletteName(input)).toBe("classic");
    expect(calendarKinds.map(kind => calendarColors("classic", false)[kind].background))
      .toEqual(["#e5f4eb", "#00462f", "#fff1c9", "#eeedf4"]);
  });

  it.each(paletteNames)("keeps %s legible in both themes", (name) => {
    expect(paletteName(name)).toBe(name);
    for (const dark of [false, true]) {
      const colors = calendarColors(name, dark);
      expect(new Set(calendarKinds.map(kind => colors[kind].background)).size).toBe(calendarKinds.length);
      for (const { text, background } of Object.values(colors)) {
        const fg = luminance(text);
        const bg = luminance(background);
        expect((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
