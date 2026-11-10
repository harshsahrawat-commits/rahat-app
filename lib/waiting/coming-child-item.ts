/**
 * Rahat's note to a Class teacher the day before a new child starts in their
 * Section, as an item of "For your information" (./information.ts; capability
 * 3, R12, the owner's answer 18 of 9 November 2026): who comes, into which
 * Section and when, so they can get ready, tagged "From Rahat" because Rahat
 * prepared it ahead without being asked (lib/school/coming-to-my-class.ts).
 * Children starting in the same Section on the same day share one note, so
 * a new session's first day is one item, not twenty-five (decision 18: "each
 * lands as one item"). On the first day each child's own "joined" item takes
 * its place (./new-child-item.ts).
 *
 * Pure: no Supabase, no React.
 */

import { addDays, daysBetween } from "@/lib/calendar/days";
import { formatDate } from "@/lib/dates";
import type { ComingChild } from "@/lib/school/coming-to-my-class";
import type { InfoItem } from "./information";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export const COMING_CHILD_COPY = {
  /** "tomorrow", "on Monday" within the week, else "on 6 Jan 2027". */
  when: (firstDay: string, today: string) => {
    if (firstDay === addDays(today, 1)) return "tomorrow";
    if (daysBetween(today, firstDay) < 7) return `on ${WEEKDAYS[new Date(`${firstDay}T00:00:00Z`).getUTCDay()]}`;
    return `on ${formatDate(firstDay)}`;
  },
  joins: (name: string, section: string, when: string) => `${name} joins ${section || "your class"} ${when}`,
  moves: (name: string, section: string, when: string) => `${name} moves into ${section || "your class"} ${when}`,
  /** Several children: "3 children join 4-A tomorrow", "2 children move into 4-A on Monday", or "start in" for both. */
  several: (n: number, how: "joins" | "moves" | "both", section: string, when: string) =>
    `${n} children ${how === "joins" ? "join" : how === "moves" ? "move into" : "start in"} ${section || "your class"} ${when}`,
  firstDay: (date: string) => `First day ${date}`,
  midSession: "mid-session",
  from: (section: string) => `from ${section}`,
  admissionNo: (n: string) => `Admission no. ${n}`,
  recordOpens: "Their record opens to you that day",
  recordsOpen: "Their records open to you that day",
  action: (section: string) => (section ? `Open ${section}` : "Open your class"),
} as const;

/** How many names a note for several children lists before "and 3 more". */
const NAMES_SHOWN = 4;

function names(list: readonly string[]): string {
  const shown = list.slice(0, NAMES_SHOWN);
  const more = list.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  return shown.length === 1 ? shown[0]! : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

/** A short, stable fingerprint of the children in a note, so a note with another child in it is new news (FNV-1a). */
function fingerprint(ids: readonly string[]): string {
  let h = 0x811c9dc5;
  for (const c of [...ids].sort().join(",")) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

/** The note for one child coming to the person's Section, opening the Section. */
export function comingChildItem(slug: string, child: ComingChild, today: string): InfoItem {
  const when = COMING_CHILD_COPY.when(child.firstDay, today);
  const first = `${COMING_CHILD_COPY.firstDay(formatDate(child.firstDay))}${child.kind === "joins" && child.midSession ? `, ${COMING_CHILD_COPY.midSession}` : ""}${child.kind === "moves" && child.movedFrom ? `, ${COMING_CHILD_COPY.from(child.movedFrom)}` : ""}`;
  return {
    key: `coming-child:${child.studentId}:${child.kind}:${child.firstDay}`,
    what: (child.kind === "moves" ? COMING_CHILD_COPY.moves : COMING_CHILD_COPY.joins)(child.name, child.sectionLabel, when),
    detail: [first, child.admissionNo ? COMING_CHILD_COPY.admissionNo(child.admissionNo) : null, child.kind === "joins" ? COMING_CHILD_COPY.recordOpens : null].filter(Boolean).join(" · "),
    arrivedAt: child.arrivedAt,
    href: `/${slug}/classes/sections/${child.sectionId}`,
    action: COMING_CHILD_COPY.action(child.sectionLabel),
    fromRahat: true,
  };
}

/** The notes for the children coming to the person's Sections: one per Section and first day, by name, the earliest first day first. */
export function comingChildItems(slug: string, children: readonly ComingChild[], today: string): InfoItem[] {
  const groups = new Map<string, ComingChild[]>();
  for (const c of children) groups.set(`${c.sectionId}:${c.firstDay}`, [...(groups.get(`${c.sectionId}:${c.firstDay}`) ?? []), c]);
  return [...groups.values()]
    .sort((a, b) => a[0]!.firstDay.localeCompare(b[0]!.firstDay))
    .map((group) => {
      if (group.length === 1) return comingChildItem(slug, group[0]!, today);
      const [one] = group as [ComingChild, ...ComingChild[]];
      const sorted = [...group].sort((a, b) => a.name.localeCompare(b.name));
      const how = group.every((c) => c.kind === "joins") ? "joins" : group.every((c) => c.kind === "moves") ? "moves" : "both";
      return {
        key: `coming-children:${one.sectionId}:${one.firstDay}:${fingerprint(group.map((c) => c.studentId))}`,
        what: COMING_CHILD_COPY.several(group.length, how, one.sectionLabel, COMING_CHILD_COPY.when(one.firstDay, today)),
        detail: [COMING_CHILD_COPY.firstDay(formatDate(one.firstDay)), names(sorted.map((c) => c.name)), how === "moves" ? null : COMING_CHILD_COPY.recordsOpen].filter(Boolean).join(" · "),
        arrivedAt: group.map((c) => c.arrivedAt).sort().at(-1)!,
        href: `/${slug}/classes/sections/${one.sectionId}`,
        action: COMING_CHILD_COPY.action(one.sectionLabel),
        fromRahat: true,
      };
    });
}
