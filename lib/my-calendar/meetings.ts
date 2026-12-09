/**
 * A member of staff's meetings and online classes as My calendar draws them
 * (the My calendar plan, pull request 3; the database is migration
 * 20261107150000_meetings.sql, read through staff_meetings()). The database
 * keeps each meeting once, as a series: its first day, its start time and
 * length, and, for a weekly one, its days of the week (1 Monday to 7 Sunday)
 * and last day. This file works out the days it falls on inside the days a
 * view shows, by meeting_falls_on()'s rule written again, and which of them
 * are cancelled: one day the organiser cancelled ("Cancel Sat 14 Nov only"),
 * or every day after the organiser cancelled the whole of it. Nothing is
 * erased: a cancelled day stays on the calendar, marked.
 *
 * It also names the joining link's service, so everyone invited sees "Join
 * on Google Meet" (the owner's answer (a) to the plan's question 2, 7
 * November 2026): the organiser pastes the link, and Rahat makes none.
 *
 * Pure: no Supabase, no React.
 */

import { clockWords, dateWords, inIndia } from "@/lib/agent/schedule";
import { addDays } from "@/lib/calendar/days";

/** One meeting or class, as staff_meetings() answers it. */
export type MeetingSeries = {
  id: string;
  title: string;
  note: string;
  link: string | null;
  place: string | null;
  /** Its first day, YYYY-MM-DD. */
  startsOn: string;
  /** Its start in India, "HH:MM". */
  startsAt: string;
  minutes: number;
  /** For a weekly one, its days of the week, 1 Monday to 7 Sunday; empty when it is held once. */
  weekdays: number[];
  /** A weekly one's last day; null when it is held once. */
  untilOn: string | null;
  organiserName: string;
  /** The person set it up. */
  mine: boolean;
  /** The organiser's last day at the school; the meeting is not held after it. */
  organiserLeftOn: string | null;
  /** When it reached the person: set up, for their own; the first invitation that reaches them, for anyone else's. */
  invitedAt: string;
  changedAt: string | null;
  cancelledAt: string | null;
  /** The days the organiser cancelled one by one. */
  daysOff: { on: string; at: string }[];
  /** The days the person said "I can't come". */
  myCantCome: string[];
  /** For their own: whom they invited, in the words they saw. */
  invited: { audience: string; targets: string[]; label: string }[] | null;
  /** For their own: each "I can't come", by day: a child's name for a family's, a colleague's own name; empty for anyone else's. */
  cantCome: { on: string; name: string; family: boolean; at: string }[];
};

/** A row of staff_meetings(), as the database types have it. */
export type StaffMeetingRow = {
  meeting_id: string;
  title: string;
  note: string;
  link: string | null;
  place: string | null;
  starts_on: string;
  starts_at: string;
  minutes: number;
  weekdays: number[];
  until_on: string | null;
  organiser_name: string;
  mine: boolean;
  organiser_left_on: string | null;
  invited_at: string;
  changed_at: string | null;
  cancelled_at: string | null;
  days_off: unknown;
  my_cant_come: string[];
  invited: unknown;
  /** Only for the organiser's own; the parent's rows have none. */
  cant_come?: unknown;
};

function list<T>(value: unknown, keep: (v: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const v of value) {
    if (v && typeof v === "object") {
      const kept = keep(v as Record<string, unknown>);
      if (kept !== null) out.push(kept);
    }
  }
  return out;
}

const text = (v: unknown) => (typeof v === "string" ? v : null);

/** A row of staff_meetings() in the calendar's own shape. */
export function meetingFromRow(r: StaffMeetingRow): MeetingSeries {
  return {
    id: r.meeting_id,
    title: r.title,
    note: r.note ?? "",
    link: r.link,
    place: r.place,
    startsOn: r.starts_on,
    startsAt: r.starts_at.slice(0, 5),
    minutes: r.minutes,
    weekdays: [...(r.weekdays ?? [])].sort((a, b) => a - b),
    untilOn: r.until_on,
    organiserName: r.organiser_name,
    mine: r.mine,
    organiserLeftOn: r.organiser_left_on,
    invitedAt: r.invited_at,
    changedAt: r.changed_at,
    cancelledAt: r.cancelled_at,
    daysOff: list(r.days_off, (d) => {
      const on = text(d.on);
      const at = text(d.at);
      return on && at ? { on, at } : null;
    }),
    myCantCome: r.my_cant_come ?? [],
    invited: r.mine
      ? list(r.invited, (i) => {
          const audience = text(i.audience);
          const label = text(i.label);
          const targets = Array.isArray(i.targets) ? i.targets.filter((t): t is string => typeof t === "string") : [];
          return audience && label ? { audience, targets, label } : null;
        })
      : null,
    cantCome: r.mine
      ? list(r.cant_come, (c) => {
          const on = text(c.on);
          const at = text(c.at);
          const family = c.family === true;
          const name = text(c.name)?.trim() || (family ? "A family" : "A colleague");
          return on && at ? { on, name, family, at } : null;
        })
      : [],
  };
}

/** A day's day of the week, 1 Monday to 7 Sunday, as Postgres's isodow. */
export function isoWeekday(day: string): number {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Whether the meeting falls on a day: its one day, or a day of its weeks between its first and last (meeting_falls_on()). */
export function fallsOn(m: Pick<MeetingSeries, "startsOn" | "weekdays" | "untilOn">, day: string): boolean {
  if (m.weekdays.length === 0) return day === m.startsOn;
  return m.untilOn !== null && day >= m.startsOn && day <= m.untilOn && m.weekdays.includes(isoWeekday(day));
}

/** The last day the meeting can be held: its own last day, or the organiser's last day at the school if that is earlier. */
export function lastDay(m: Pick<MeetingSeries, "startsOn" | "untilOn" | "organiserLeftOn">): string {
  const own = m.untilOn ?? m.startsOn;
  return m.organiserLeftOn !== null && m.organiserLeftOn < own ? m.organiserLeftOn : own;
}

/** The days the meeting falls on from one day to another, both included, up to the organiser's last day. */
export function meetingDays(m: MeetingSeries, from: string, to: string): string[] {
  const last = lastDay(m);
  const first = from > m.startsOn ? from : m.startsOn;
  const end = to < last ? to : last;
  const days: string[] = [];
  for (let d = first; d <= end; d = addDays(d, 1)) {
    if (fallsOn(m, d)) days.push(d);
  }
  return days;
}

/** When a day's meeting starts and ends. */
export function dayTimes(m: Pick<MeetingSeries, "startsAt" | "minutes">, day: string): { start: Date; end: Date } {
  const start = inIndia(day, m.startsAt);
  return { start, end: new Date(start.getTime() + m.minutes * 60_000) };
}

/** Why a day is off: the organiser cancelled that day, or the whole meeting before it began; null when it is on. */
export function dayCancelled(m: Pick<MeetingSeries, "daysOff" | "cancelledAt" | "startsAt" | "minutes">, day: string): "day" | "all" | null {
  if (m.daysOff.some((d) => d.on === day)) return "day";
  if (m.cancelledAt !== null && dayTimes(m, day).start.getTime() > Date.parse(m.cancelledAt)) return "all";
  return null;
}

/** Whether the whole meeting is over: its last day has ended. */
export function seriesOver(m: MeetingSeries, now: Date): boolean {
  return dayTimes(m, m.untilOn ?? m.startsOn).end.getTime() <= now.getTime();
}

/** The time of day a meeting ends, "HH:MM", and whether that is on the next day. */
export function endClock(startsAt: string, minutes: number): { at: string; nextDay: boolean } {
  const [h, m] = startsAt.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const wrapped = total % 1440;
  return { at: `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`, nextDay: total >= 1440 };
}

/** "4 pm to 5 pm", "11:30 pm to 12:30 am the next day". */
export function timesWords(startsAt: string, minutes: number): string {
  const end = endClock(startsAt, minutes);
  return `${clockWords(startsAt)} to ${clockWords(end.at)}${end.nextDay ? " the next day" : ""}`;
}

/** How long it lasts: "30 minutes", "1 hour", "1½ hours", "2 hours 15 minutes". */
export function lengthWords(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 30) return `${hours}½ hours`;
  const h = hours === 1 ? "1 hour" : `${hours} hours`;
  return rest === 0 ? h : `${h} ${rest} minutes`;
}

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** "Saturday", "Monday and Wednesday", "Monday, Wednesday and Friday". */
export function weekdaysWords(weekdays: readonly number[]): string {
  const names = [...weekdays].sort((a, b) => a - b).map((d) => DAY_NAMES[d] ?? "");
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** How often it is held: "Once, on Thursday, 12 November 2026", "Every Saturday until Saturday, 27 March 2027". */
export function repeatWords(m: Pick<MeetingSeries, "startsOn" | "weekdays" | "untilOn">): string {
  if (m.weekdays.length === 0 || m.untilOn === null) return `Once, on ${dateWords(m.startsOn)}`;
  return `Every ${weekdaysWords(m.weekdays)} until ${dateWords(m.untilOn)}`;
}

/** The services Rahat names from a joining link's address. */
export type LinkService = "Google Meet" | "Zoom" | "Microsoft Teams";

/** Which service a joining link is for, from its address; null for any other web address. */
export function linkService(link: string | null): LinkService | null {
  if (!link) return null;
  let host: string;
  try {
    host = new URL(link).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host === "meet.google.com") return "Google Meet";
  if (host === "zoom.us" || host.endsWith(".zoom.us")) return "Zoom";
  if (host === "teams.microsoft.com" || host === "teams.live.com") return "Microsoft Teams";
  return null;
}

/** What the Join button calls each service, so it stays two words. */
const JOIN_NAME: Record<LinkService, string> = { "Google Meet": "Meet", Zoom: "Zoom", "Microsoft Teams": "Teams" };

/** The Join button's words: "Join Meet", "Join Zoom" or "Join Teams", or "Join" for a link of another service. */
export function joinWords(link: string): string {
  const service = linkService(link);
  return service ? `Join ${JOIN_NAME[service]}` : "Join";
}
