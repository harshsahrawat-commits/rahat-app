/**
 * Cover: asking a colleague to take a Section's attendance (requests,
 * capability 3, R8; docs/communication.md, section 3, "Cover": "Can you
 * take 8-B's attendance today?" between a teacher and a colleague, opening
 * the register on Accept and closing the request when the register is
 * marked).
 *
 * A cover request is something to do, sent to one colleague, about one
 * Section's register on one day, needed by that day, and it closes by the
 * register (closes_by = 'register', migration 20261110150000): Rahat's clock
 * marks it done within the hour once every child placed in the Section that
 * day has a mark (requests_upkeep(), lib/requests/clock.ts), and either side
 * may still press Done. The register's "Ask a colleague to take it" opens
 * New message as a cover request; on the conversation, the recipient's Accept
 * opens the register.
 *
 * A Section's Class teacher and the admin take its register (audit F-046,
 * the owner, 5 and 8 December 2026), so only they are offered "Ask a
 * colleague to take it". The picker offers teachers only, the same teachers
 * who may be named for a day (NAMED_ROLES: the Teacher and Principal kinds
 * of account), and never the office, accounts, the counsellor or the admin
 * (Harsh, 8 December 2026, in place of #718's "anyone on staff, even the
 * office" of 10 November). The teacher who presses Accept on the Class
 * teacher's or the admin's request takes that register on that day only,
 * even if she doesn't normally take it; anyone else who says it takes
 * nothing (the database's registers_i_cover(), migration 20261208190000).
 * For a cover on a later day, the register opens to her on that day.
 *
 * Pure: no Supabase, no React.
 */

import { NAMED_ROLES } from "@/lib/attendance/naming";
import { addDays } from "@/lib/attendance/register";
import { isValidISODate } from "@/lib/dates";
import { dayWithWeekday } from "@/lib/school/dates";
import { REQUEST_LIMITS } from "./compose";

/** How far ahead a cover request may be for: the next two weeks. */
export const COVER_DAYS_AHEAD = 14;

/** "today", or "on Thursday, 12 November 2026": the day as a sentence says it. */
export function coverWhen(day: string, today: string): string {
  return day === today ? "today" : `on ${dayWithWeekday(day) ?? day}`;
}

/**
 * A substitution request's title as it reads on `today`. Its title is fixed when it is sent, so one sent for its own
 * day says "today" (COVER_WORDS.title); once that day has passed it reads by its day instead, "Take 4-A's attendance
 * on Monday, 9 November 2026", so an untaken one left open is never mistaken for today's (#753). Only a request
 * that closes by the register is one, only one sent on its own day, and only a title still ending in "today"
 * changes: one sent for a later day already names its day, and a "today" its sender wrote into it then means the
 * day it was sent, not the day it is for. The day's words are longer than "today", so a long title gives up the end
 * of its start, never its day, to stay within a message title's length: Rahat's bar puts the title on a reply's card,
 * which holds no more. It is cut between whole characters, so an emoji at the cut is dropped, never broken.
 */
export function coverTitleOn(
  r: { title: string; closesBy: "register" | null; aboutOn: string | null; sentOn: string | null },
  today: string,
): string {
  const said = " today";
  if (r.closesBy !== "register" || r.aboutOn === null || r.aboutOn !== r.sentOn || r.aboutOn >= today || !r.title.endsWith(said)) return r.title;
  const start = r.title.slice(0, -said.length);
  const day = ` ${coverWhen(r.aboutOn, today)}`;
  const room = REQUEST_LIMITS.title - day.length;
  return start.length <= room ? `${start}${day}` : `${wholeCharacters(start, room - 1).trimEnd()}…${day}`;
}

/** The longest start of `text` that fits `units` (a string's length, as a title's limit counts it) without cutting a character in two. */
function wholeCharacters(text: string, units: number): string {
  let kept = "";
  for (const { segment } of new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)) {
    if (kept.length + segment.length > units) break;
    kept += segment;
  }
  return kept;
}

/**
 * The same, for a list that holds only a request's title and its needed-by day: the admin's list of what stands on a
 * leaver (staff_leaving_stands()), who may not open a request between two colleagues (requests_i_see()). There the
 * title's own words are the sign: "Take 4-A's attendance today", word for word as the substitution form writes it,
 * is written only for its own day, whose needed-by day is that day (#753).
 */
export function coverTitleFromWords(title: string, neededBy: string | null, today: string): string {
  if (!OWN_DAY_TITLE.test(title)) return title;
  return coverTitleOn({ title, closesBy: "register", aboutOn: neededBy, sentOn: neededBy }, today);
}

/** "today", or "Thursday, 12 November 2026": the day after "the register for". */
export function registerDay(day: string, today: string): string {
  return day === today ? "today" : (dayWithWeekday(day) ?? day);
}

export const COVER_WORDS = {
  ask: "Ask colleague",
  askHint: "If you can't take it today, ask a colleague. Rahat closes the request once the register is taken.",
  title: (section: string, day: string, today: string) => `Take ${section}'s attendance ${coverWhen(day, today)}`,
  body: (section: string, day: string, today: string) => `Could you take ${section}'s attendance ${coverWhen(day, today)}?`,
  compose: {
    title: (section: string) => `Ask a colleague to take ${section}'s attendance`,
    intro: (section: string, day: string, today: string) =>
      `They see it in Messages and in their Waiting for you, and Accept opens the register. Rahat closes it once ${section}'s register for ${registerDay(day, today)} is taken.`,
    back: (section: string) => `Attendance, ${section}`,
    toLegend: "Who takes it?",
    toHint: "Only a teacher can be asked. Whoever you ask can take this register on that day once they press Accept.",
  },
  conversation: {
    /** The recipient's button that takes the request on: one word (Harsh, 8 December 2026). */
    accept: "Accept",
    openRegister: "Attendance register",
    closesByRegister: (section: string, day: string, today: string) =>
      `Rahat closes this by itself once ${section}'s register for ${registerDay(day, today)} is taken.`,
    /** To the teacher who pressed Accept on a cover for a later day, who doesn't normally take that register. */
    opensOnTheDay: (section: string, day: string, today: string) =>
      `${section}'s register opens to you ${coverWhen(day, today)}.`,
    /** To someone not a teacher whom a request reached anyway (sent before they moved to another kind of account), in place of Accept. */
    notATeacher: (section: string) =>
      `Only a teacher can take ${section}'s attendance, so its register won't open to you. Decline this, and whoever asked can ask a teacher.`,
    /** To a teacher who joins after that day or leaves before it: their days changed since the request reached them (#1616). */
    notThatDay: (section: string) =>
      `You don't work at this school on that day, so ${section}'s register won't open to you. Decline this, and whoever asked can ask someone else.`,
  },
  /**
   * On the register, for someone it is open to today only, by the way that
   * opened it (lib/attendance/takers.ts; audit F-046, F-266).
   */
  openToday: {
    named: (section: string) => `You were named to take ${section}'s attendance today, so this register is open to you until the end of the day.`,
    asked: (section: string) =>
      `You said you'd take ${section}'s attendance today, so this register is open to you until the end of the day.`,
    first_lesson: (section: string) =>
      `Nobody has taken ${section}'s attendance yet and you teach its first lesson today, so this register is open to you until the end of the day.`,
  },
  /** Beside Who takes it?, when the one chosen is not a teacher (a stale page, or a teacher moved to another kind of account). */
  teachersOnly: "Only a teacher can take a register. Choose a teacher.",
} as const;

/**
 * Whether someone of this kind of account takes a register they pressed
 * Accept on: the Teacher and Principal kinds only (Harsh, 8 December
 * 2026), as registers_open_on() decides (migration 20261208190000).
 */
export function takesRegisterWhenAsked(role: string): boolean {
  return (NAMED_ROLES as readonly string[]).includes(role);
}

/**
 * The colleagues "Ask a colleague to take it" offers: the school's teachers
 * in the address book (`teacherStaffIds`, read by the page from NAMED_ROLES),
 * never the office, a department, the asker herself (send_request() refuses
 * it) or anyone twice, in the address book's own order.
 */
export function colleaguesToAsk<T extends { kind: string; staffId: string | null }>(
  people: readonly T[],
  who: { meStaffId: string; teacherStaffIds: ReadonlySet<string> },
): T[] {
  const seen = new Set<string>();
  return people.filter(
    (p) => p.kind === "staff" && !!p.staffId && p.staffId !== who.meStaffId && who.teacherStaffIds.has(p.staffId) && !seen.has(p.staffId) && !!seen.add(p.staffId),
  );
}

/** Whether a day can be asked for: today, or a day in the next two weeks (needed by it, so never before today). */
export function coverDayOk(day: unknown, today: string): day is string {
  return typeof day === "string" && isValidISODate(day) && day >= today && day <= addDays(today, COVER_DAYS_AHEAD);
}

/** New message as a cover request for a Section's register on a day. */
export function coverHref(school: string, sectionId: string, day: string): string {
  return `/${school}/messages/new?register=${encodeURIComponent(sectionId)}&day=${encodeURIComponent(day)}`;
}

/** The register for a day: today's has no ?day (the register's own day buttons do the same); a day still to come opens on today's. */
export function registerHref(school: string, sectionId: string, day: string, today: string): string {
  const base = `/${school}/sections/${encodeURIComponent(sectionId)}/attendance`;
  return day < today ? `${base}?day=${encodeURIComponent(day)}` : base;
}

/** Whether the register offers "Ask a colleague to take it": today's register, with children on it and someone not marked yet. */
export function offersCover(day: string | null, today: string, marks: readonly (string | null)[]): boolean {
  return day === today && marks.length > 0 && marks.some((m) => m === null);
}

/**
 * Whether a cover request's recipient is offered its register: someone who
 * takes that register anyway, or, on the day itself, the teacher who pressed
 * Accept (she covers that register on that day only, #718; teachers
 * only, Harsh, 8 December 2026).
 */
export function opensRegister(o: { takesIt: boolean; accepted: boolean; teacher: boolean; day: string; today: string }): boolean {
  return o.takesIt || (o.teacher && o.accepted && o.day === o.today);
}

/**
 * Whether a cover request's recipient is offered Accept: a teacher, or
 * someone who takes that register anyway. Anyone else's Accept would
 * open nothing while the asker read it as taken on, so they are told why and
 * may decline (Harsh, 8 December 2026).
 */
export function offersIllDoIt(o: { takesIt: boolean; teacher: boolean }): boolean {
  return o.takesIt || o.teacher;
}

/**
 * What a register request's recipient is offered to press. Someone it is not
 * for (not a teacher, and not keeping that register anyway) is offered
 * neither Accept nor Done, which would close the request as if the register
 * were taken while nobody could take it; Reply and Decline stay, so they can
 * say why (#1263; Harsh, 8 December 2026). Everyone else keeps what they had.
 */
export function registerRequestActions<A extends { accept: boolean; done: boolean }>(actions: A, o: { takesIt: boolean; teacher: boolean }): A {
  return offersIllDoIt(o) ? actions : { ...actions, accept: false, done: false };
}

/**
 * Whether "Accept" goes on to the register: when the person can open it
 * at once (they take it anyway, or a teacher's cover is for today). A cover
 * for a later day, taken on by a teacher who doesn't normally take that
 * register, stays on the conversation until the day.
 */
export function goesToRegisterOnAccept(o: { takesIt: boolean; teacher: boolean; day: string; today: string }): boolean {
  return o.takesIt || (o.teacher && o.day === o.today);
}

/** A title word for word as COVER_WORDS.title writes it for a request's own day, whatever its Section. */
const OWN_DAY_TITLE = (() => {
  const [before, after] = COVER_WORDS.title("\u0000", "2026-01-01", "2026-01-01").split("\u0000");
  const exact = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${exact(before)}.+${exact(after)}$`);
})();
