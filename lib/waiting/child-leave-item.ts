/**
 * A child's leave in the Class teacher's "For your information"
 * (./information.ts; docs/children-leave.md): "Sunita Mehta says Aarav will
 * be away 20 to 22 November", with the reason and the family's words, when a
 * parent tells the school; the same when the office or the admin recorded it
 * for a parent who phoned; "the reason will follow" for a leave told on its
 * first day without one, and the reason when it comes ("Sunita Mehta gave the
 * reason for Aarav's leave of 20 November"); then a leave taken back, and a
 * child back sooner than first told. What the Class teacher did herself is
 * no news to her. Each stays 30 days from when it happened, or until cleared, and opens the
 * leave on the child's page.
 *
 * Told on the day itself, after the register marked the child absent: the
 * telling's item opens that register instead, as "Change today's mark to
 * Approved leave", while the leave stands and the mark is still absent. The
 * change is the teacher's press on the register; Rahat changes no saved mark.
 * That is the one time she is shown a leave she recorded herself (a parent
 * phoned her after the register was taken): the mark still waits for her.
 *
 * Only the child's Class teacher is told (lib/children-leave/read.ts,
 * readMyClassLeaves); the principal, the office and the admin read every
 * leave on the child's page without an item for each.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { REASON_WORDS, leaveDays, reasonWords, type ChildLeave } from "@/lib/children-leave/leave";
import { firstNameOf } from "@/lib/requests/absence";
import { dayNoYearInWords } from "@/lib/school/dates";
import type { InfoItem } from "./information";

/** A leave of a child in the person's class, as the news reads it. */
export type LeaveNews = ChildLeave & { studentId: string; childName: string; takenBackByMe: boolean; reasonGivenByMe: boolean };

export const CHILD_LEAVE_NEWS = {
  says: (who: string, child: string, days: string) => `${who} says ${child} will be away ${days}`,
  recorded: (who: string, child: string, days: string) => `${who} recorded that ${child} will be away ${days}`,
  tookBack: (who: string, child: string, days: string) => `${who} took back ${child}'s leave of ${days}`,
  isBack: (who: string, child: string, day: string) => `${who} says ${child} is back from ${day}`,
  gaveReason: (who: string, child: string, days: string) => `${who} gave the reason for ${child}'s leave of ${days}`,
  /** A leave told on its first day without its reason. */
  reasonFollows: "The reason will follow",
  wasToBeAway: (days: string) => `Was to be away ${days}`,
  theFamily: "The family",
  theSchool: "The school",
  action: "See leave",
  /** On a telling whose child the register has marked absent today: opens that register, where the press is. */
  changeToday: "Change today's mark to Approved leave",
  /** Her own telling, shown only while the register still marks the child absent today. */
  youRecorded: (child: string, days: string) => `You recorded that ${child} will be away ${days}`,
  youTold: (child: string, days: string) => `You told the school ${child} will be away ${days}`,
  markedAbsent: (child: string) => `${child} is marked absent today.`,
} as const;

const N = CHILD_LEAVE_NEWS;
const withWords = (reason: string, words: string | null) => (words ? `${reason}: ${words}` : reason);
const after = (at: string | null, since: string): at is string => at !== null && Date.parse(at) >= Date.parse(since);

/**
 * The items for the leaves of the person's class. What she told or took
 * back herself is left out, by her sign-in and never her name: a colleague
 * of the same name taking a leave back is still news to her.
 */
/** The later of two moments: a leave told earlier today is today's news from the start of today, one told later from when it was told. */
function laterOf(a: string, b: string): string {
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

export function childLeaveItems(
  slug: string,
  leaves: readonly LeaveNews[],
  since: string,
  /**
   * Today, and the children marked absent today in a register the person
   * takes, each with that Section and the time of the mark (start of today
   * when the mark has no time, as Rahat's own marks have none); none when not read. A register she may
   * not open is left out by the reader, so the button never leads to a refusal.
   */
  register: { today: string; absent: ReadonlyMap<string, string>; markedAt?: ReadonlyMap<string, string | null> } | null = null,
): InfoItem[] {
  return leaves.flatMap((l): InfoItem[] => {
    const child = firstNameOf(l.childName) || "a child";
    const href = `/${slug}/students/${l.studentId}#leave`;
    const base = { href, action: N.action };
    const items: InfoItem[] = [];
    const absentIn = register && l.withdrawnAt === null && l.startsOn <= register.today && register.today <= l.endsOn ? register.absent.get(l.studentId) : undefined;
    // While the register marks the child absent on a leave day, the telling comes back as a call to change
    // today's mark, under a key of that day: a teacher who cleared the news of the telling, or was told of it
    // long before, still learns that the mark waits for her.
    if (absentIn || (after(l.toldAt, since) && !l.toldByMe)) {
      // The days as first told, so the item reads the same after the child came back early.
      const days = leaveDays(l.startsOn, l.endsOnWas ?? l.endsOn);
      const who = l.toldByName.trim() || (l.source === "family" ? N.theFamily : N.theSchool);
      items.push({
        ...(absentIn ? { href: `/${slug}/sections/${absentIn}/attendance`, action: N.changeToday, keptByClearAll: true } : base),
        key: absentIn ? `child-leave:${l.id}:absent:${register!.today}` : `child-leave:${l.id}:told`,
        what: l.toldByMe ? (l.source === "family" ? N.youTold : N.youRecorded)(child, days) : (l.source === "family" ? N.says : N.recorded)(who, child, days),
        // As it was told: a reason that came later has an item of its own.
        detail: l.toldByMe ? N.markedAbsent(child) : withWords(l.reason === null || l.reasonGivenAt !== null ? N.reasonFollows : REASON_WORDS[l.reason], l.note),
        // The mark waits for her today, so the item is today's news whenever the leave was told (#972).
        arrivedAt: absentIn ? laterOf(l.toldAt, register!.markedAt?.get(l.studentId) ?? `${register!.today}T00:00:00+05:30`) : l.toldAt,
      });
    }
    if (l.reason !== null && after(l.reasonGivenAt, since) && !l.reasonGivenByMe) {
      const who = l.reasonGivenByName?.trim() || (l.reasonGivenSource === "school" ? N.theSchool : N.theFamily);
      items.push({
        ...base,
        key: `child-leave:${l.id}:reason`,
        what: N.gaveReason(who, child, leaveDays(l.startsOn, l.endsOnWas ?? l.endsOn)),
        detail: withWords(REASON_WORDS[l.reason], l.reasonNote),
        arrivedAt: l.reasonGivenAt,
      });
    }
    const mine = l.takenBackByMe;
    const who = l.takenBackByName?.trim() || (l.takenBackSource === "school" ? N.theSchool : N.theFamily);
    if (after(l.withdrawnAt, since) && !mine) {
      items.push({
        ...base,
        key: `child-leave:${l.id}:withdrawn`,
        what: N.tookBack(who, child, leaveDays(l.startsOn, l.endsOnWas ?? l.endsOn)),
        detail: null,
        arrivedAt: l.withdrawnAt,
      });
    } else if (l.withdrawnAt === null && l.endsOnWas !== null && after(l.shortenedAt, since) && !mine) {
      const back = addDays(l.endsOn, 1);
      items.push({
        ...base,
        // The day as well as the leave: back sooner still is new news.
        key: `child-leave:${l.id}:back:${back}`,
        what: N.isBack(who, child, dayNoYearInWords(back) ?? back),
        detail: N.wasToBeAway(leaveDays(l.startsOn, l.endsOnWas)),
        arrivedAt: l.shortenedAt,
      });
    }
    return items;
  });
}

/** "Away today" on Your Class: the children of the Section a leave keeps away on the day, by name, with the reason or "reason not given yet". */
export function awayToday<T extends Pick<ChildLeave, "startsOn" | "endsOn" | "withdrawnAt" | "reason"> & { studentId: string }>(
  leaves: readonly T[],
  children: readonly { studentId: string; name: string }[],
  day: string,
): { studentId: string; name: string; reason: string }[] {
  return children.flatMap((c) => {
    const leave = leaves.find((l) => l.studentId === c.studentId && l.withdrawnAt === null && l.startsOn <= day && day <= l.endsOn);
    return leave ? [{ studentId: c.studentId, name: firstNameOf(c.name), reason: reasonWords(leave.reason).toLowerCase() }] : [];
  });
}
