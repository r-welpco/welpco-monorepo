/** Original 24-unit outlines. The native category tiles use 4x raster exports. */
const outlines = {
  heart: "M12 21C10 19 2 14 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 6-8 11-10 13ZM6 9q0-2 2-2",
  paw: "M6 17c0-2 4-7 6-7s6 5 6 7c0 5-4 2-6 2s-6 3-6-2ZM3 10a1.6 2 0 1 0 3.2 0A1.6 2 0 1 0 3 10M8 5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0M14 5a1.5 2 0 1 0 3 0 1.5 2 0 1 0-3 0M18 10a1.6 2 0 1 0 3.2 0 1.6 2 0 1 0-3.2 0",
  book: "M2 5q5-1 10 2 5-3 10-2v14q-5-1-10 2-5-3-10-2ZM12 7v14M5 9l4 1M5 13l4 1M16 5v7l2-2 2 1V5",
  leaf: "M5 19C1 8 10 5 21 3c0 9-2 20-16 16ZM3 22 16 9M10 15v-5M10 15h5",
  apple: "M12 8C6 5 2 9 4 15c2 7 5 6 8 5 3 1 6 2 8-5 2-6-2-10-8-7ZM12 8Q11 2 18 2q0 5-6 6ZM7 13h3l2-3 2 6 1-3h2",
  star: "M8 5Q8 13 1 14q7 0 7 8 1-8 8-8-7-1-8-9ZM17 2q0 5-4 5 4 0 4 5 1-5 5-5-4 0-5-5ZM19 17v4m-2-2h4",
  home: "M2 11l10-9 10 9M5 9v12h14V9M12 10q0 5-4 5 4 0 4 4 0-4 4-4-4 0-4-5Z",
  plug: "M7 3v6m7-6v6M4 9h13v3a6.5 6.5 0 0 1-13 0ZM10.5 19c0 4 10 4 10-3M7 12h3",
};

export type ServiceSymbolName = keyof typeof outlines;

export function ServiceSymbol({ name, size = 24, color = "currentColor" }: {
  name: ServiceSymbolName;
  size?: number;
  color?: string;
}) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={outlines[name]} />
    </svg>
  );
}
