/**
 * The words for a member of staff's last day on their page in School set-up
 * (docs/recheck.md, "A person's last day"; #921): what still stands on them after
 * it, each with who takes it on (staff_leaving_stands(), migration
 * 20261123120000; a bus left without its driver or marshal,
 * bus_jobs_left_by(), 20261223120000), and, when the admin moves the day later or clears it,
 * what came back (staff_left_back(), the same migration).
 *
 * Each thing moves on by itself the day after their last day, by the rules
 * that already move it: the list says where it goes, and where nobody would
 * take it, what the admin can do. Nothing here calls anything off.
 *
 * Pure: no Supabase, no React.
 */

import type { CrewJob } from "@/lib/transport/form";
import { dayInWords, dayWithWeekday } from "./dates";
import { KEPT_OUT, ONE_AT_A_TIME } from "./departments";
import type { StudentGroupKind } from "./student-groups";

/** A library book someone who is leaving still has: its title, the copy's accession number, when it has one, and the day it is due. */
export type LibraryBookItem = { kind: "book"; title: string; number: string | null; due: string };

/** One thing that stands on a person after their last day, with names already read. */
export type StandItem =
  | { kind: "substitution"; on: string; lesson: string; takers: readonly string[] }
  | { kind: "meeting"; next: string; until: string | null; title: string }
  | { kind: "leave"; person: string; from: string; to: string; takers: readonly string[] }
  /** `dept`: where it goes when no person takes it on, "the office" unless a salary question goes to Finance (#1561). */
  | { kind: "request"; title: string; takers: readonly string[]; dept?: string }
  | { kind: "handling"; title: string; dept: string }
  | { kind: "job"; title: string; dept: string; takers: readonly string[] }
  | { kind: "head"; dept: string; takers: readonly string[] }
  /** A class she teaches: handed over with Apply (to `handedTo`, from `from`), or not, when it needs a substitute arranged by `takers`. */
  | { kind: "lesson"; lesson: string; handedTo: string | null; from: string | null; takers: readonly string[] }
  | { kind: "classTeacher"; section: string; takers: readonly string[] }
  /** A house, a club or a team in her charge; `takers` are in charge of it the day after (migration 20261223190000). */
  | { kind: "studentGroup"; name: string; of: StudentGroupKind; takers: readonly string[] }
  /** The bus they drive, or are the marshal of: from `from` to `to` (open when null) it has nobody, and then `after`, if anyone. */
  | { kind: "bus"; bus: string; job: CrewJob; from: string; to: string | null; after: string | null }
  | { kind: "signature"; title: string; takers: readonly string[] }
  /** A notice of hers still collecting answers after the day; `takers` hold it besides the admin. */
  | { kind: "notice"; title: string; due: string; takers: readonly string[] }
  /** A library book they still have (library_leaving_books(), docs/library.md). */
  | LibraryBookItem
  /** Her working files, counted, with whom a file with no part passes to. */
  | { kind: "files"; count: number; takers: readonly string[] };

/** The order the list shows them in: what is dated first, then what is open, then what they hold, then what passes on. */
export const STAND_ORDER: readonly StandItem["kind"][] = [
  "substitution",
  "meeting",
  "leave",
  "request",
  "handling",
  "lesson",
  "classTeacher",
  "studentGroup",
  "bus",
  "job",
  "head",
  "signature",
  "notice",
  "book",
  "files",
];

/** What waits on the person today and may be settled by them before they go: leave to decide, a request, work they handle. */
const WAITING_NOW: readonly StandItem["kind"][] = ["leave", "request", "handling"];

/** How many days before the last day the list stops setting today's waiting items apart. */
const WAITING_NOW_DAYS = 7;

/**
 * Whether a last day is more than a week after `today`: then what waits on the person now is set apart on the
 * admin's list, and the person's own home page reminds them to settle it (#988 item 1; lib/leaving/before-last-day.ts).
 */
export function farLastDay(leftOn: string, today: string): boolean {
  return (Date.parse(`${leftOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000 > WAITING_NOW_DAYS;
}

/**
 * The list in STAND_ORDER, split in two when the last day is more than a week after `today` (#988 item 1,
 * the coordinator's choice (a), 16 December 2026): what waits on the person now goes under its own line,
 * as they may settle it before they leave. With a nearer last day everything stays in one list.
 */
export function splitStands(items: readonly StandItem[], leftOn: string, today: string): { after: StandItem[]; now: StandItem[] } {
  const sorted = [...items].sort((a, b) => STAND_ORDER.indexOf(a.kind) - STAND_ORDER.indexOf(b.kind));
  if (!farLastDay(leftOn, today)) return { after: sorted, now: [] };
  return {
    after: sorted.filter((i) => !WAITING_NOW.includes(i.kind)),
    now: sorted.filter((i) => WAITING_NOW.includes(i.kind)),
  };
}

/** The line above what waits on the person now, on their page: "Waiting on Arun Mehta now: …". */
export function waitingNowLine(name: string): string {
  return `Waiting on ${name} now: they may settle these before they leave.`;
}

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

/** A library book on either list: it never refuses the save, and stays the library's to ask for. */
const bookLine = (item: LibraryBookItem) => ({
  what: `“${item.title}”, ${item.number ? `library copy ${item.number}` : "a library book with no number"}, is still out, due back on ${dayOfWeek(item.due)}`,
  then: "Nobody takes it over, so ask for it back. The last day can be saved all the same, and the book stays on the library's list until it comes back.",
});

/** One line of the list: what it is, and what happens to it after their last day. */
export function standLine(item: StandItem): { what: string; then: string } {
  switch (item.kind) {
    case "substitution":
      return {
        what: `Substitution: ${item.lesson}, ${dayOfWeek(item.on)}`,
        then:
          item.takers.length > 0
            ? `It needs another substitute: ${andNames(item.takers)} ${item.takers.length === 1 ? "arranges" : "arrange"} one.`
            : "It needs another substitute, and nobody is set to arrange one for that class: give someone Substitution in Charge.",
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
        then:
          item.takers.length > 0 ? `Rahat moves it to ${andNames(item.takers)} after their last day.` : `Rahat moves it to ${item.dept ?? "the office"} after their last day.`,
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
    case "lesson":
      if (item.handedTo) {
        return {
          what: `${item.lesson}, which they teach`,
          then: item.from ? `Handed over: ${item.handedTo} teaches it from ${dayOfWeek(item.from)}.` : `Handed over: ${item.handedTo} teaches it after them.`,
        };
      }
      return {
        what: `${item.lesson}, which they teach, not handed over`,
        then:
          item.takers.length > 0
            ? `After their last day it needs a substitute each time it runs: ${andNames(item.takers)} ${item.takers.length === 1 ? "arranges" : "arrange"} them. To give it to a colleague instead, use the plan for their notice period.`
            : "After their last day it needs a substitute each time it runs, and nobody is set to arrange one for that class: give someone Substitution in Charge, or hand it over with the plan for their notice period.",
      };
    case "classTeacher":
      return {
        what: `Class teacher of ${item.section}`,
        then:
          item.takers.length > 0
            ? `${andNames(item.takers)} ${item.takers.length === 1 ? "is" : "are"} ${item.section}'s Class teacher after them.`
            : `${item.section} has no Class teacher after their last day: choose one, or hand it over with the plan for their notice period.`,
      };
    case "studentGroup":
      return {
        what: `${item.name}, a ${item.of} they are in charge of`,
        then:
          item.takers.length > 0
            ? `${andNames(item.takers)} ${item.takers.length === 1 ? "is" : "are"} in charge of it after them.`
            : "Nobody is in charge of it after their last day: add someone in Clubs, houses and teams, in School set-up.",
      };
    case "bus": {
      const days = item.to === null ? `from ${dayOfWeek(item.from)}` : item.to === item.from ? `on ${dayOfWeek(item.from)}` : `from ${dayOfWeek(item.from)} to ${dayOfWeek(item.to)}`;
      return {
        what: `${item.job === "driver" ? "Driver" : "Marshal"} of ${item.bus}`,
        then: `${item.bus} has no ${item.job} ${days}: choose one on the bus's page, under Transport.${item.after ? ` After that ${item.after} is its ${item.job}.` : ""}`,
      };
    }
    case "signature":
      return {
        what: `“${item.title}”, waiting for their signature`,
        then:
          item.takers.length > 0
            ? `${andNames(item.takers)} ${item.takers.length === 1 ? "signs" : "sign"} it in their place after their last day, and whoever sent it is told.`
            : "Nobody could sign it in their place after their last day: the school has no admin to take it.",
      };
    case "notice":
      return {
        what: `“${item.title}”, a notice of theirs still collecting answers until ${day(item.due)}`,
        then:
          item.takers.length > 0
            ? `After their last day ${andNames(item.takers)} and the admin can remind about it or withdraw it.`
            : "After their last day the admin can remind about it or withdraw it.",
      };
    case "files":
      return {
        what: item.count === 1 ? "One working file in their Workspace" : `${item.count} working files in their Workspace`,
        then:
          item.takers.length > 0
            ? // F-068 (Harsh, 12 December 2026): each file follows the part of their work it belongs to; the receiver gets only a file with no part.
              item.count === 1
              ? `The day after their last day Rahat sends it to whoever takes the part of their work it belongs to, or to ${andNames(item.takers)} if it has none. Their diary and their chats with Rahat never pass.`
              : `The day after their last day Rahat sends each to whoever takes the part of their work it belongs to, and any with no part to ${andNames(item.takers)}. Their diary and their chats with Rahat never pass.`
            : `Nobody is there to receive ${item.count === 1 ? "it" : "them"}: the school has no admin.`,
      };
    case "book":
      return bookLine(item);
  }
}

/** One thing that already depends on a child after the day being typed, with names already read. */
export type ChildStandItem =
  | { kind: "group"; group: string }
  /** A house, a club or a team (student_group_members, 20261223080000). */
  | { kind: "studentGroup"; name: string; of: StudentGroupKind }
  /** A test the person may not open comes with no name or day (assessments_read). */
  | { kind: "test"; title: string | null; group: string; on: string | null }
  | { kind: "notice"; title: string; due: string }
  | { kind: "signing"; title: string }
  | { kind: "meeting"; title: string; next: string }
  | { kind: "request"; title: string }
  | LibraryBookItem;

/** The order the child's list shows them in: what refuses the save first, then what ends, then what goes on. */
export const CHILD_STAND_ORDER: readonly ChildStandItem["kind"][] = ["test", "group", "studentGroup", "book", "notice", "signing", "meeting", "request"];

/** "Three things depend on Aarav after Monday, 30 November 2026". */
export function childStandsHeading(first: string, lastDay: string, count: number): string {
  const n = count <= 10 ? NUMBER[count] : String(count);
  return `${n} ${count === 1 ? "thing depends" : "things depend"} on ${first} after ${dayOfWeek(lastDay)}`;
}

/** One line of the child's list: what it is, and what happens to it after his last day. */
export function childStandLine(item: ChildStandItem): { what: string; then: string } {
  switch (item.kind) {
    case "test":
      return {
        what:
          item.title === null
            ? `A test in ${item.group} has a mark for them`
            : item.on
              ? `${item.title} in ${item.group}, held ${dayOfWeek(item.on)}, has a mark for them`
              : `${item.title} in ${item.group}, not yet dated, has a mark for them`,
        then: "Rahat refuses this last day while the mark stands: choose a later day, or ask the teacher about the mark.",
      };
    case "group":
      return { what: item.group, then: "Their place in it ends on their last day." };
    case "studentGroup":
      return { what: `${item.name}, their ${item.of}`, then: "Their place in it ends on their last day." };
    case "notice":
      return { what: `“${item.title}”, a notice waiting for their family until ${day(item.due)}`, then: "It stays open, and the sender still sees it as not done." };
    case "signing":
      return { what: `“${item.title}”, being signed`, then: "The signing carries on after their last day." };
    case "meeting":
      return { what: `${item.title}, next on ${dayOfWeek(item.next)}, invites them by name`, then: "Their family stays invited." };
    case "request":
      return { what: `“${item.title}”, an open request`, then: "It stays open after their last day." };
    case "book":
      return bookLine(item);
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
  /** For a department place that stays ended because their kind of account can't be in that department (keptOutByKind()). */
  keptOut?: "teacher" | "admin";
  /** For one that stays ended because they are in another of the Office, Finance, HR and IT: that one, in words. */
  inOther?: string;
  /** For a charge of a house, a club or a team: it has closed, so nobody can hold it. */
  groupClosed?: true;
};

/**
 * What a save that moved a last day later, or cleared it, did to what the
 * day had ended, in sentences for the page's status line; null when it
 * touched nothing.
 */
export function cameBackWords(items: readonly BackItem[]): string | null {
  const back = items.filter((i) => i.change === "back" || i.change === "partly_back");
  // A charge of a house, a club or a team that has closed stays ended for that alone.
  const closed = items.filter((i) => i.groupClosed && (i.change === "taken" || i.change === "changed_since"));
  // Nobody else holds a department place: it is refused when the person is in
  // that department again on those days, put back by hand, or by the rule on
  // the Office, Finance, HR and IT (migration 20261226140000).
  const taken = items.filter((i) => i.change === "taken" && !i.dept && !i.groupClosed);
  const placedAgain = items.filter((i) => i.change === "taken" && i.dept);
  const changed = items.filter((i) => i.change === "changed_since" && !i.groupClosed);
  const notHead = back.filter((i) => i.headStaysEnded && i.dept);
  const out: string[] = [];
  if (back.length > 0) out.push(`Given back: ${andNames(back.map((i) => i.label))}.`);
  for (const i of notHead) out.push(`Their place in ${i.dept} came back without the headship, as someone else heads ${i.dept} now.`);
  if (taken.length > 0) out.push(`Stays ended, as someone else holds it now: ${andNames(taken.map((i) => i.label))}.`);
  if (closed.length > 0) out.push(`Stays ended, as that house, club or team has closed: ${andNames(closed.map((i) => i.label))}.`);
  for (const i of placedAgain) {
    const why = i.keptOut
      ? `${i.keptOut === "teacher" ? "a" : "the"} ${KEPT_OUT[i.keptOut]}`
      : i.inOther
        ? `they have a place in ${i.inOther} and ${ONE_AT_A_TIME}`
        : `they were put back in ${i.dept} after their last day`;
    out.push(`Their old place in ${i.dept} stays ended, as ${why}.`);
  }
  if (changed.length > 0) out.push(`Left as it was changed after their last day: ${andNames(changed.map((i) => i.label))}.`);
  return out.length > 0 ? out.join(" ") : null;
}

/** The words of the list before Save (L7b) and of the admin's choice of who receives a leaver's files. */
export const LEAVING_LIST_WORDS = {
  /** "If Monday, 30 November 2026 is their last day, three things stand on them". */
  staffHeading: (lastDay: string, count: number) =>
    count === 0
      ? `If ${dayOfWeek(lastDay)} is their last day, nothing stands on them after it.`
      : `If ${dayOfWeek(lastDay)} is their last day, ${count <= 10 ? NUMBER[count].toLowerCase() : String(count)} ${count === 1 ? "thing stands" : "things stand"} on them after it:`,
  childHeading: (first: string, lastDay: string, count: number) =>
    count === 0
      ? `If ${dayOfWeek(lastDay)} is ${first}'s last day, nothing depends on them after it.`
      : `If ${dayOfWeek(lastDay)} is ${first}'s last day, ${count <= 10 ? NUMBER[count].toLowerCase() : String(count)} ${count === 1 ? "thing depends" : "things depend"} on them after it:`,
  beforeSave: "Nothing has moved yet. This is what saving would leave, and where each goes.",
  /** Above what waits on them today, when the typed last day is more than a week away (#988). */
  waitingNow: "Waiting on them now: they may settle these before they leave.",
  reading: "Reading what stands after that day…",
  tryAgain: "Rahat couldn't read the list just now. Try again in a moment.",
  signIn: "Your sign-in has ended. Sign in again, then try once more.",
  notAllowed: "Only whoever admits children (the office) sees what depends on a child before recording their leaving.",
  notAdmin: "Only the school's admin chooses who receives a person's working files.",
  receiverNotColleague: "Working files pass to a colleague with no last day, who is not the admin.",
  filesPassed: "Their working files have passed already.",
  /** On a leaving admin's own page: she does not choose for her own files (Harsh, 16 December 2026). */
  filesOwn:
    "You don't choose who receives your own working files: the next admin, whom the principal names, chooses once made admin. Until then they pass to the next Class teacher of your Section, else to another admin; with no other admin, they wait with you.",
  /** On a leaving admin's own page, once another admin has chosen for her files. */
  filesOwnChosen: (name: string) => `Another admin chose ${name} to receive your working files with no part.`,
  filesHeading: "Who receives their working files",
  filesIntro:
    "Rahat sends each of their working files with the part of their work it belongs to (Working files, below). The day after their last day, a file with no part, such as one Rahat is not sure of, passes to the colleague chosen here, else to the next Class teacher of their Section, else to the admin. Their diary and their chats with Rahat never pass.",
  filesLabel: "Receiving colleague",
  filesNobody: "Nobody chosen (the next Class teacher, else the admin)",
  filesEarlier: (name: string) => `${name} (chosen before; no longer on offer)`,
  filesEarlierStays: (name: string) => `${name} stays chosen, but receives the files only if still at the school, signing in, the day after this person's last day. Choose someone else to be sure.`,
  filesSave: "Save",
  filesSaved: (name: string | null) =>
    name ? `Their files with no part will pass to ${name}.` : "Their files with no part will pass to the next Class teacher of their Section, else to the admin.",
  filesPassedTo: (name: string, on: string) => `Their files with no part passed to ${name} on ${day(on)}.`,
} as const;
