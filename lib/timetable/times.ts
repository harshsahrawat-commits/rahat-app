/**
 * Bell times as Rahat reads and shows them (docs/timetable.md): a time of day
 * in India's time, "08:00" in a form and "8:00 am" on a page. The database
 * keeps a period's start and end as a Postgres time ("08:00:00"); these turn
 * one into the other, check what a form sends, and say when two periods
 * overlap, as the database's guard does (timetable_periods_guard). Pure.
 */

export type TimeCheck = { ok: true; time: string } | { ok: false };

/** "8:05", "08:05" or "08:05:00" from a form or the database, as "08:05"; anything else is refused. */
export function checkTime(raw: unknown): TimeCheck {
  if (typeof raw !== "string") return { ok: false };
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw.trim());
  if (!m) return { ok: false };
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59 || (m[3] !== undefined && Number(m[3]) > 59)) return { ok: false };
  return { ok: true, time: `${String(hours).padStart(2, "0")}:${m[2]}` };
}

/** A time from the database ("08:00:00") as a form shows it ("08:00"). */
export function shortTime(value: string): string {
  const checked = checkTime(value);
  return checked.ok ? checked.time : value;
}

/** "08:00" as "8:00 am", "12:10" as "12:10 pm", "00:05" as "12:05 am". */
export function clockInWords(value: string): string {
  const checked = checkTime(value);
  if (!checked.ok) return value;
  const [h, m] = checked.time.split(":").map(Number) as [number, number];
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" });

/** The time of day in India now, "HH:MM", to tell which of today's periods are over. */
export function clockInIndia(now: Date = new Date()): string {
  const parts = Object.fromEntries(CLOCK.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.hour}:${parts.minute}`;
}

const MOMENT = new Intl.DateTimeFormat("en-GB", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

/**
 * A moment from the database as the day and time in India to the
 * microsecond, "YYYY-MM-DDTHH:MM:SS.ffffff", so it compares with a day's bell
 * times exactly as Postgres compares them; null for a value that is not a
 * moment. The fraction of a second is taken from the value itself, since a
 * JavaScript date keeps only thousandths and India's offset is whole minutes.
 */
export function momentInIndia(moment: string): string | null {
  const at = new Date(moment);
  if (Number.isNaN(at.getTime())) return null;
  const parts = Object.fromEntries(MOMENT.formatToParts(at).map((p) => [p.type, p.value]));
  const fraction = (/T\d{2}:\d{2}:\d{2}\.(\d+)/.exec(moment)?.[1] ?? "").slice(0, 6).padEnd(6, "0");
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${fraction}`;
}

/** Minutes since midnight, for comparing two times. */
function minutes(value: string): number {
  const [h, m] = shortTime(value).split(":").map(Number) as [number, number];
  return h * 60 + m;
}

/** How long a period lasts, in minutes. */
export function lengthInMinutes(startsAt: string, endsAt: string): number {
  return minutes(endsAt) - minutes(startsAt);
}

/** True when the second time is after the first. */
export function endsAfter(startsAt: string, endsAt: string): boolean {
  return minutes(endsAt) > minutes(startsAt);
}

/**
 * The first period that shares a minute with the one given, or null. One
 * period may end as the next begins (8:40 and 8:40), as the guard allows.
 */
export function overlapping<P extends { id: string; startsAt: string; endsAt: string }>(
  period: { id?: string; startsAt: string; endsAt: string },
  others: readonly P[],
): P | null {
  return (
    others.find(
      (o) =>
        o.id !== period.id &&
        minutes(o.startsAt) < minutes(period.endsAt) &&
        minutes(period.startsAt) < minutes(o.endsAt),
    ) ?? null
  );
}
