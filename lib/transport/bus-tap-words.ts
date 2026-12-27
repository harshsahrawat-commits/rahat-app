/**
 * The words of the marshal's taps on Your bus (docs/transport.md, "The
 * marshal's page"), apart from the page so a test can read every one of them.
 * Buttons are one or two words, because they are read at a bus stop with a
 * child in the other hand; what a tap does stands in the line beside it.
 */

import { clockInIndia, clockInWords } from "@/lib/timetable/times";
import type { ChildTap, RiderState, TapWhat } from "./bus-day";
import type { Trip } from "./form";

/** "7:06 am" of a moment in milliseconds, in India. */
export const timeOf = (moment: number) => clockInWords(clockInIndia(new Date(moment)));

const taps = (n: number) => (n === 1 ? "1 tap is" : `${n} taps are`);

/** Up to five names; the rest as their number, so that the line stays readable before the bus is full. */
export function namesOf(names: readonly string[]): string {
  const shown = names.slice(0, 5);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} and ${rest} more` : shown.join(", ");
}

export const BUS_TAP_WORDS = {
  tap: {
    on: "On board",
    not_here: "Not here",
    off: "Got off",
    handed: "Hand over",
    nobody_came: "Nobody came",
    // button-words-allow: "At school" would not say that the child was brought back
    back_at_school: "Back at school",
  } satisfies Record<ChildTap, string>,
  start: "Start",
  startNote: {
    to_school: "Tap when the bus sets out for the first stop.",
    to_home: "Tap when the children begin to get on at the school.",
  } satisfies Record<Trip, string>,
  left: "Set off",
  leftNote: "Tap when the bus leaves the school.",
  empty: "Bus empty",
  emptyNote: "Walk to the back and look at every seat first.",
  allOff: "All off",
  allOffNote: (n: number) => `Tap when ${n === 1 ? "the child" : `all ${n}`} got off at the school.`,
  oneByOne: "Each child",
  undo: "Undo",
  undoWhat: (child: string, what: string) => `Undo ${what} for ${child}`,
  tapWhat: (child: string, what: string) => `${what}: ${child}`,
  notListed: "Not listed",
  notListedNote: "For a child who gets on and is not on this list.",
  onBoard: "On board",
  child: "Child",
  childNote: "Name and Class, as the child says them.",
  save: "Save",
  cancel: "Cancel",
  ok: "OK",
  call: "Call",
  callWhom: (name: string) => `Call ${name}`,
  stop: "Stop",
  whichStop: "Choose stop",
  elsewhere: "Other stop",
  why: "Why",
  whom: "With whom",
  whomNote: "Who at the school took the child in.",
  toWhom: "Tap the person who took the child.",
  /** "Meena Verma (grandmother)": the family types the word as it likes, and every page of the bus shows it the same way. */
  person: (name: string, relation: string | null) => (relation ? `${name} (${relation.toLowerCase()})` : name),
  collectorsLater: "The people who may collect show when the signal is back. If you do not know the person, call the school.",
  nobodyMayCollect: "Nobody is written down who may collect this child. Call the Transport in-charge.",
  otherStop: (child: string, stop: string) => `${child} gets off at ${stop}. Say why it is another stop today.`,
  notKnown: "Say where this child goes, because nobody knows it yet.",
  beforeSchool: (child: string) => `${child} was going to the school. Say why it is here.`,
  atSchool: "At the school",
  theSchool: "The school",
  nobodyOnBoard: "Nobody is on board.",
  others: "Not on the list",
  everyone: "All",
  toCome: (n: number) => `To come (${n})`,
  toComeDone: "Everyone has a tap.",
  // The three who are to be told (answer B) read it once their own pages show the record; until then nobody is, and this line must not say so.
  notHereNote: "Not here is saved with its time. Tell the school too, so that somebody looks for the child.",
  /** "12 on board, 3 with no tap yet, 1 not here". */
  counts: (on: number, none: number, notHere: number) =>
    [`${on} on board`, ...(none > 0 ? [`${none} with no tap yet`] : []), ...(notHere > 0 ? [`${notHere} not here`] : [])].join(", "),
  waitsFor: {
    left: (names: string) => `The bus can leave when each of these has a tap: ${names}.`,
    empty: (names: string) => `Not yet: ${names}.`,
  },
  started: (at: string) => `Started ${at}`,
  leftAt: (at: string) => `left the school ${at}`,
  finished: (at: string) => `finished ${at}`,
  blood: "Blood group",
  allergies: "Allergies",
  noneWritten: "Not written down",
  phones: "Phones",
  noPhones: "No phone is written down.",
  whenStarted: "Blood group, allergies and phones show once the journey has started.",
  whenSignal: "Blood group, allergies and phones show when the signal is back.",
  whenFinished: "Blood group, allergies and phones are shut once the bus is empty.",
  unknownChild: "Nobody has said yet who this child is.",
  reason: (note: string) => `Why: ${note}`,
  whyNot: {
    not_riding: "Not riding",
    other_bus: "On another bus",
    absent: "Absent today",
    on_leave: "On leave",
    collected: "Collected early",
    not_today: "Not today",
  } as Readonly<Record<string, string>>,
  noSignal: "No signal.",
  listFrom: (at: string) => `The list is from ${at}.`,
  waiting: (n: number) => `${taps(n)} not sent. ${n === 1 ? "It goes" : "They go"} by ${n === 1 ? "itself" : "themselves"} when the signal is back.`,
  notSent: "Not sent",
  signedOut: "You are signed out.",
  kept: (n: number) => `${taps(n)} safe on this phone and will be sent after you sign in.`,
  signIn: "Sign in",
  dayOver: "This list is of a day gone by. You can tap again when today's is here.",
  refusedTitle: (n: number) => (n === 1 ? "Rahat did not save this tap" : `Rahat did not save these ${n} taps`),
  /** "Diya Test, Hand over: This person may not collect the child any more." */
  refused: (child: string | null, what: string, why: string) => `${child ? `${child}, ${what}` : what}: ${why}`,
  aChild: "A child",
} as const;

/** Where a child is now, as the line under the name says it: "Handed to Sunita Test, 2:41 pm at Sector 21 market". */
export function stateInWords(state: RiderState, { to, at, atStop }: { to: string | null; at: number | null; atStop: string | null }): string {
  const what = {
    on: "On board",
    not_listed: "On board",
    not_here: "Not here",
    off: "Got off",
    handed: to ? `Handed to ${to}` : "Handed over",
    nobody_came: "Nobody came, still on board",
    back_at_school: to ? `Back at school with ${to}` : "Back at school",
  }[state];
  return [what, ...(at === null ? [] : [`${timeOf(at)}${atStop ? ` at ${atStop}` : ""}`])].join(", ");
}

/** The name of a tap in the list of those Rahat refused. */
export function tapInWords(what: TapWhat): string {
  const own: Partial<Record<TapWhat, string>> = { start: BUS_TAP_WORDS.start, left: BUS_TAP_WORDS.left, empty: BUS_TAP_WORDS.empty, undo: BUS_TAP_WORDS.undo, not_listed: BUS_TAP_WORDS.notListed };
  return own[what] ?? BUS_TAP_WORDS.tap[what as ChildTap];
}

/** Why Rahat refused a tap (the hints of bus_tap(), migration 20261224030000). */
const REFUSED: Readonly<Record<string, string>> = {
  bus_tap_not_yours: "You are not the marshal of this bus on that day.",
  bus_tap_day: "It is from more than a day ago.",
  bus_route_no_bus: "No bus runs this route today.",
  bus_tap_not_started: "The journey was not started.",
  bus_tap_finished: "The journey was finished already.",
  bus_tap_not_left: "The bus had not left the school.",
  bus_tap_on_board: "A child is still on board.",
  bus_tap_unmarked: "A child who should be on the bus has no tap yet.",
  bus_tap_undo: "Something newer is on the record for this child.",
  bus_tap_stop: "The stop is missing, or is not on this route any more.",
  bus_tap_note: "The reason, or the child's name, is missing.",
  bus_tap_not_on_list: "The child is not on this bus's list any more.",
  bus_tap_collected: "The child was collected early from the school.",
  bus_tap_rode: "The child has got off this bus already.",
  bus_tap_not_on_board: "The child is not on board.",
  bus_tap_who: "The person who took the child is missing.",
  bus_tap_person: "This person may not collect the child any more.",
  bus_tap_not_known: "Nobody has said yet who this child is.",
  bus_tap_nobody_came: "Nobody came for this child, who is handed to a person or goes back to the school.",
  bus_tap_needs_person: "This child is only handed to a named person.",
};

export const refusedWhy = (answer: string) => REFUSED[answer] ?? "Rahat could not read it. Tap again.";

/** Every hint with a sentence of its own, for the test that holds them against the database's. */
export const REFUSED_HINTS = Object.keys(REFUSED);
