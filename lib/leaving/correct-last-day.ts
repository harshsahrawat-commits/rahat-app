/**
 * "Correct" beside a child's recorded last day (#1871; docs/leaving.md,
 * "Correcting a child's last day"): the words for what moves with the day,
 * read from correct_last_day() and preview_last_day() (migration
 * 20261226210000), for what could not come back, for what was already
 * printed, marked or sent with the old day, and for the line each correction
 * leaves on the child's page.
 *
 * Pure: no Supabase, no React.
 */

import { andNames } from "@/lib/school/leaving-stands";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { istDayOf } from "@/lib/admissions/status-view";
import { daysOver, familyReadsUntil } from "./leaver-days";
import { TRANSFER_WORDS, type PackageRow } from "./transfer-package";

/** What the database's list calls each thing a last day ends. */
export type LastDayItem = "place" | "group" | "student_group" | "post" | "bus" | "move";

export type LastDayChange = {
  /**
   * Each thing whose own last day moved, by name (a Section's label, a group's
   * name, a bus trip as the database writes it): null `was` came back,
   * null `now` is taken out, "infinity" had no end.
   */
  changes: { item: LastDayItem; name: string; was: string | null; now: string | null }[];
  /** What could not come back, and why; `on` is the first day of a Section move that stays called off. */
  missing: { item: LastDayItem; name: string; on: string | null; why: string | null }[];
};

const day = (iso: string) => dayInWords(iso) ?? iso;
const weekday = (iso: string) => dayWithWeekday(iso) ?? iso;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function thing(item: LastDayItem, name: string): string {
  if (item === "place") return `their place in ${name}`;
  if (item === "post") return `their post in ${name}`;
  if (item === "bus") return name === "to_school" ? "the bus to school" : "the bus home";
  return name;
}

function moved(was: string | null, now: string | null): string {
  if (now === null) return "Taken out: it was to begin after the new last day.";
  if (was === null) return `Comes back, until ${weekday(now)}.`;
  if (was === "infinity") return `Until ${weekday(now)}.`;
  return `Until ${weekday(now)}, not ${weekday(was)}.`;
}

function notBack(m: LastDayChange["missing"][number]): { what: string; then: string } {
  if (m.item === "move") {
    return { what: `the move to ${m.name}${m.on ? ` on ${day(m.on)}` : ""}`, then: "Stays called off. Plan it again if it is still to happen." };
  }
  const what = thing(m.item, m.name);
  if (m.item === "bus") {
    const why = m.why === "full" ? ": no seat is free now" : m.why === "gone" ? ": the bus no longer stops there" : "";
    return { what, then: `Not given back${why}. Ask Transport to place them again.` };
  }
  return { what, then: m.why === "closed" ? "Not given back: closed since." : "Not given back: their groups were changed since." };
}

const ORDER: readonly LastDayItem[] = ["place", "group", "student_group", "post", "bus", "move"];
/** By kind, then by name; the bus to school before the bus home. */
function inOrder<T extends { item: LastDayItem; name: string }>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => ORDER.indexOf(a.item) - ORDER.indexOf(b.item) || (a.item === "bus" ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)),
  );
}

/** The list before Save, and after it: what moves to the same day together on one line, then what can't come back, one line for each why. */
export function changeLines(change: LastDayChange): { what: string; then: string }[] {
  const said = [
    ...inOrder(change.changes).map((c) => ({ what: thing(c.item, c.name), then: moved(c.was, c.now) })),
    ...inOrder(change.missing).map(notBack),
  ];
  const together = new Map<string, Set<string>>();
  for (const { what, then } of said) together.set(then, (together.get(then) ?? new Set()).add(what));
  return [...together].map(([then, names]) => ({ what: capital(andNames([...names])), then }));
}

/** Until when the family reads the child after the new day, and that the fees follow it. */
export function familySees(first: string, lastDay: string, familyDays: number, today: string): string {
  const until = weekday(familyReadsUntil(lastDay, familyDays));
  const family = daysOver(lastDay, familyDays, today) ? `The family's days on Rahat ended on ${until}.` : `${first}'s family sees ${first} on Rahat until ${until}.`;
  return `${family} Any fees owed follow the new day too.`;
}

/** A certificate about the child outside the transfer package that prints the last day. */
export type PrintedCertificate = { title: string; number: string; issuedOn: string };

/** What was already printed, sent for signing, marked in UDISE+ or emailed, and whether a printed certificate or one being signed is among it. */
export type AlreadyDone = { lines: string[]; certificate: boolean; signing: boolean };

/**
 * What was printed, sent for signing, marked in UDISE+ or emailed while the
 * old day stood; a correction changes none of it. A certificate being signed
 * is not printed yet, but its words were fixed when it was sent.
 */
export function alreadyDone(done: {
  rows: readonly PackageRow[];
  characters: readonly PrintedCertificate[];
  udise: "waiting" | { on: string } | null;
  sends: readonly { toEmail: string; sentAt: string }[];
  signings: readonly { title: string; sentAt: string }[];
}): AlreadyDone {
  // Report cards carry no last day, so they are not named.
  const printed = (part: string) =>
    done.rows
      .filter((r) => r.part === part && r.applies && r.ready)
      .map((r) => [TRANSFER_WORDS.names[r.part], r.number, r.issued_on ? `of ${day(r.issued_on)}` : null].filter(Boolean).join(" "));
  const certificates = [...printed("transfer_certificate"), ...done.characters.map((c) => `${c.title} ${c.number} of ${day(c.issuedOn)}`)];
  const lines = [
    ...certificates,
    ...printed("progress_record"),
    ...printed("cover_page"),
    ...done.signings.map((s) => `${s.title}, being signed since ${day(istDayOf(s.sentAt))}`),
    ...(done.udise && done.udise !== "waiting" ? [TRANSFER_WORDS.udise.doneOn(done.udise.on)] : []),
    ...done.sends.map((s) => `Papers emailed to ${s.toEmail} on ${day(istDayOf(s.sentAt))}`),
  ];
  return {
    lines,
    certificate: certificates.length > 0,
    signing: done.signings.length > 0,
  };
}

/** One correction as the page keeps it. */
export type LastDayCorrection = { was: string; lastDay: string; why: string; byName: string | null; on: string };

export function correctionLine(c: LastDayCorrection): string {
  return `Changed from ${day(c.was)} to ${day(c.lastDay)}${c.byName ? ` by ${c.byName}` : ""} on ${day(c.on)}: ${c.why}`;
}
