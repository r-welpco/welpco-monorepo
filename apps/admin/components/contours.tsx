/** The same set of contour lines frames the sign-in artwork and the next payout. */
export function Contours() {
  return (
    <svg className="contours" viewBox="0 0 440 250" fill="none" aria-hidden="true" preserveAspectRatio="none">
      {Array.from({ length: 34 }, (_, i) => (
        <path key={i} stroke="currentColor" strokeWidth="1.1"
          d={`M -20 ${180 + i * 4} C 126 ${324 - i * 3}, 205 ${108 + i * 5}, 282 ${135 + 4 * i} S 372 ${14 + 6 * i}, 478 ${30 + 4 * i}`} />
      ))}
    </svg>
  );
}
