export function torontoDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const fields = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

/** Convert the labelled Toronto wall clock and reject nonexistent DST times. */
export function promoExpiryIso(wallClock: string): string | null {
  if (!wallClock) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wallClock))
    throw new Error("Enter a valid Toronto expiry date and time.");
  const target = new Date(`${wallClock}:00Z`).getTime();
  if (
    !Number.isFinite(target) ||
    new Date(target).toISOString().slice(0, 16) !== wallClock
  )
    throw new Error("Enter a valid Toronto expiry date and time.");
  let candidate = target;
  for (let i = 0; i < 3; i++) {
    const local = new Date(
      `${torontoDateTime(new Date(candidate).toISOString())}:00Z`,
    ).getTime();
    candidate += target - local;
  }
  const iso = new Date(candidate).toISOString();
  if (torontoDateTime(iso) !== wallClock)
    throw new Error(
      "This Toronto time does not exist because of daylight saving. Choose another time.",
    );
  return iso;
}
