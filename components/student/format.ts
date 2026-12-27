// Small presentation helpers shared by the student screens. Pure, no I/O.

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A GT date such as "8 Dec". Always formatted in UTC so server and browser agree. */
export function formatDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** The exact moment something opens, such as "14 Jan 2027, 3:42 pm IST". Always shown in India time. */
export function formatOpensAt(iso: string): string {
  const when = new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${when} IST`;
}

/** A calibration rate, rounded to a whole percent. Rates arrive as percentages, such as 14. */
export function percent(rate: number): string {
  return `${Math.round(rate)}%`;
}

/** Today's date in the browser's time zone, as YYYY-MM-DD. Client use only. */
export function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A local date and time for a saved draft, such as "8 Dec, 14:32". Client use only. */
export function formatDraftTime(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
