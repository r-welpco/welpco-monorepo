// Calendar status tokens shared by FullCalendar and Calendar Kit.
export const calendarKinds = ["working", "booked", "pending", "off"] as const;

function tone(background: string, text: string, accent = background, darkBackground = background) {
  return { background, text, accent, darkBackground };
}

export const calendarPalettes = {
  classic: {
    working: tone("#e5f4eb", "#075338", "#6abc91", "#1d392e"),
    booked: tone("#00462f", "#ffffff", "#00462f", "#117652"),
    pending: tone("#fff1c9", "#674400", "#e9ae36", "#43351c"),
    off: tone("#eeedf4", "#504c65", "#afa8c5", "#332f43"),
  },
  ocean: {
    working: tone("#e1f5fe", "#075170", "#50b7dd", "#153848"),
    booked: tone("#143d78", "#ffffff", "#143d78", "#235da0"),
    pending: tone("#ffe9d2", "#783606", "#eb913e", "#452e1e"),
    off: tone("#f0eafb", "#5b437d", "#b39add", "#352d47"),
  },
  sunset: {
    working: tone("#ffe9dd", "#863718", "#ec9168", "#432c24"),
    booked: tone("#952f29", "#ffffff", "#952f29", "#ae4236"),
    pending: tone("#fff3c8", "#684100", "#dfa422", "#43351c"),
    off: tone("#f4e6f0", "#653857", "#bd8bac", "#402c3b"),
  },
  botanical: {
    working: tone("#e9f2e0", "#365126", "#8bb676", "#2b3924"),
    booked: tone("#405123", "#ffffff", "#405123", "#5c702d"),
    pending: tone("#feebd2", "#783b10", "#d48838", "#422e1d"),
    off: tone("#eeeae6", "#554941", "#b4a79b", "#36312d"),
  },
  lavender: {
    working: tone("#f0eaff", "#563590", "#a18ade", "#322a48"),
    booked: tone("#50278a", "#ffffff", "#50278a", "#7141b6"),
    pending: tone("#fff1c9", "#674400", "#e9ae36", "#43351c"),
    off: tone("#e5eef8", "#354968", "#8ca6c5", "#253549"),
  },
  minimal: {
    working: tone("#eff1f2", "#30383e", "#98a3aa", "#2a3338"),
    booked: tone("#272e33", "#ffffff", "#272e33", "#525d69"),
    pending: tone("#f6ebdc", "#694729", "#c09b70", "#3b3025"),
    off: tone("#e6e7ee", "#494b62", "#969ab2", "#30313d"),
  },
};

export type CalendarPalette = keyof typeof calendarPalettes;
export const paletteNames = Object.keys(calendarPalettes) as CalendarPalette[];

export function paletteName(value: unknown): CalendarPalette {
  return paletteNames.find((name) => name === value) ?? "classic";
}

export function calendarColors(name: CalendarPalette, dark: boolean) {
  const palette = calendarPalettes[name];
  if (!dark) return palette;

  // Keep booked blocks solid and distinct from the quieter tinted blocks.
  const tint = ({ background, accent, darkBackground }: ReturnType<typeof tone>) =>
    tone(darkBackground, background, accent);
  return {
    working: tint(palette.working),
    booked: tone(palette.booked.darkBackground, palette.booked.text),
    pending: tint(palette.pending),
    off: tint(palette.off),
  };
}
