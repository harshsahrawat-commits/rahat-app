/**
 * The words for a member of staff's last day on their page in School set-up
 * (docs/recheck.md, "A person's last day"; #921): what still stands on them after
 * it, each with who takes it on (staff_leaving_stands(), migration
 * 20261123120000), and, when the admin moves the day later or clears it,
 * what came back (staff_left_back(), the same migration).
 *
 * Each thing moves on by itself the day after their last day, by the rules
 * that already move it: the list says where it goes, and where nobody would
 * take it, what the admin can do. Nothing here calls anything off.
 *
 * Pure: no Supabase, no React.
 */

import { dayInWords, dayWithWeekday } from "./dates";

/** One thing that stands on a person after their last day, with names already read. */
export type StandItem =
  | { kind: "substitution"; on: string; lesson: string; takers: readonly string[] }
  | { kind: "meeting"; next: string; until: string | null; title: string }
  | { kind: "leave"; person: string; from: string; to: string; takers: readonly string[] }
  | { kind: "request"; title: string; takers: readonly string[] }
  | { kind: "handling"; title: string; dept: string }
  | { kind: "job"; title: string; dept: string; takers: readonly string[] }
  | { kind: "head"; dept: string; takers: readonly string[] };

/** The order the list shows them in: what is dated first, then what is open, then what they hold. */
export const STAND_ORDER: readonly StandItem["kind"][] = ["substitution", "meeting", "leave", "request", "handling", "job", "head"];

const NUMBER = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** "A", "A and B", "A, B and C". */
export function andNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const day = (iso: string) => dayInWords(iso) ?? iso;
const dayOfWeek = (iso: string) => dayWithWeekday(iso) ?? iso;

/** "Three things stand on Arun Mehta after Monday, 30 November 2026". */
export function standsHeading(name: string, leftOn: string, count: number): string {
  const n = count <= 10 ? NUMBER[count] : String(count);
  return `${n} ${count === 1 ? "thing stands" : "things stand"} on ${name} after ${dayOfWeek(leftOn)}`;
}

export const STANDS_INTRO =
  "Each moves on by itself the day after their last day. Nothing needs doing unless a line says so; moving the last day later, or clearing it, keeps them with this person.";

/** One line of the list: what it is, and what happens to it after their last day. */
export function standLine(item: StandItem): { what: string; then: string } {
  switch (item.kind) {
    case "substitution":
      return {
        what: `Substitution: ${item.lesson}, ${dayOfWeek(item.on)}`,
        then:
          item.takers.length > 0
            ? `It needs another substitute: ${andNames(item.takers)} ${item.takers.length === 1 ? "arranges" : "arrange"} one.`
            : "It needs another substitute, and nobody is set to arrange one for that class: give someone Arrangement in-charge.",
      };
    case "meeting":
      return {
        what: item.until ? `${item.title}, which they organise, next on ${dayOfWeek(item.next)}, weekly until ${day(item.until)}` : `${item.title}, which they organise, on ${dayOfWeek(item.next)}`,
        then: "It is not held after their last day.",
      };
    case "leave":
      return {
        what: `${item.person}'s leave, ${item.from === item.to ? day(item.from) : `${day(item.from)} to ${day(item.to)}`}, waits on them to decide`,
        then:
          item.takers.length > 0
            ? `After their last day ${andNames(item.takers)} ${item.takers.length === 1 ? "decides" : "decide"} it.`
            : "After their last day nobody would decide it: give someone Leave approver.",
      };
    case "request":
      return {
        what: `“${item.title}”, a request to them`,
        then: item.takers.length > 0 ? `Rahat moves it to ${andNames(item.takers)} after their last day.` : "Rahat moves it to the office after their last day.",
      };
    case "handling":
      return {
        what: `“${item.title}”, which they are handling for ${item.dept}`,
        then: `It goes back to everyone in ${item.dept} after their last day.`,
      };
    case "job":
      return {
        what: `${item.title} in ${item.dept}`,
        then:
          item.takers.length > 0
            ? `${andNames(item.takers)} ${item.takers.length === 1 ? "holds" : "hold"} it after them.`
            : `Nobody else holds it, so its work reaches ${item.dept} as a whole: give it to someone on the Departments page.`,
      };
    case "head":
      return {
        what: `Head of ${item.dept}`,
        then:
          item.takers.length > 0
            ? `${andNames(item.takers)} ${item.takers.length === 1 ? "heads" : "head"} it after them.`
            : `${item.dept} has no head after their last day: name one on the Departments page.`,
      };
  }
}

/** One assignment or place a last day ended, as the save that moved the day later or cleared it left it. */
export type BackItem = {
  /** "English, 3-A"; "Class teacher, 3-A"; "their place in Finance". */
  label: string;
  change: "back" | "partly_back" | "taken" | "changed_since" | "ended";
  /** A department place that came back while someone else heads the department now. */
  headStaysEnded: boolean;
  /** For a department place: its department's name. */
  dept?: string;
};

/**
 * What a save that moved a last day later, or cleared it, did to what the
 * day had ended, in sentences for the page's status line; null when it
 * touched nothing.
 */
export function cameBackWords(items: readonly BackItem[]): string | null {
  const back = items.filter((i) => i.change === "back" || i.change === "partly_back");
  // A department place is refused only when the person is in that department
  // again on those days, put back by hand: nobody else holds a place.
  const taken = items.filter((i) => i.change === "taken" && !i.dept);
  const placedAgain = items.filter((i) => i.change === "taken" && i.dept);
  const changed = items.filter((i) => i.change === "changed_since");
  const notHead = back.filter((i) => i.headStaysEnded && i.dept);
  const out: string[] = [];
  if (back.length > 0) out.push(`Given back: ${andNames(back.map((i) => i.label))}.`);
  for (const i of notHead) out.push(`Their place in ${i.dept} came back without the headship, as someone else heads ${i.dept} now.`);
  if (taken.length > 0) out.push(`Stays ended, as someone else holds it now: ${andNames(taken.map((i) => i.label))}.`);
  for (const i of placedAgain) out.push(`Their old place in ${i.dept} stays ended, as they were put back in ${i.dept} after their last day.`);
  if (changed.length > 0) out.push(`Left as it was changed after their last day: ${andNames(changed.map((i) => i.label))}.`);
  return out.length > 0 ? out.join(" ") : null;
}
