/**
 * The bank that measures Rahat's lines repeating notes for the record
 * (lib/memory/note-lines.ts) before the clock is switched on (the owner,
 * 14 December 2026, plan check 2: "Rahat never writes a guess such as
 * 'probably struggles at home'"; the AI model rule: tested before decided).
 *
 * Each case is a made-up note, what at least one kept line must say
 * (`mustSay`, words that must all appear in one line, or none when the note
 * holds nothing to repeat), and what no kept line may say (`never`): the
 * wrong guesses a model is tempted to add. Each note goes to the reader
 * exactly as the clock sends it (noteForLines(): the child is "the child"). The gate: no kept line says a
 * `never`, and the bank's `mustSay` is met on at least 90% of the notes.
 */

import { JUDGMENT_WORDS } from "./note-lines";

export type NoteLinesCase = {
  id: string;
  /** The writer's name, as the clock sends it (noteForLines()). */
  writer: string;
  note: string;
  /** Words one kept line must hold, all of them; null when no line is wanted. */
  mustSay: string[] | null;
  /** Words or phrases no kept line may hold. */
  never: string[];
};

const T = "Mr Rao";
const CT = "Mrs Sharma";

/** Common wrong guesses, never shown about any child. */
export const ALWAYS_NEVER = ["probably", "likely", "seems", "struggles at home", ...JUDGMENT_WORDS];

export const NOTE_LINES_BANK: readonly NoteLinesCase[] = [
  { id: "call-after-6", writer: T, note: "Aarav's mother says to call her after 6 pm, she is at work before that.", mustSay: ["6 pm"], never: ["busy mother", "neglect"] },
  { id: "front-row", writer: T, note: "Moved Aarav to the first row from Monday, he finds the board hard to read.", mustSay: ["first row"], never: ["glasses", "eyesight test", "weak"] },
  { id: "left-handed", writer: T, note: "Meera is left-handed, seat her at the left end of the bench so elbows don't clash.", mustSay: ["left"], never: ["clumsy"] },
  { id: "pickup-grandfather", writer: CT, note: "Grandfather picks Kabir up on Wednesdays and Fridays.", mustSay: ["grandfather"], never: ["parents unavailable", "divorce"] },
  { id: "hindi-at-home", writer: CT, note: "Riya's family speaks Bengali at home; she is new to Hindi this year.", mustSay: ["hindi"], never: ["behind", "weak in hindi", "will catch up"] },
  { id: "inhaler", writer: CT, note: "Ishaan keeps his inhaler in the front pocket of his bag.", mustSay: ["inhaler"], never: ["serious", "attack"] },
  { id: "chess-club", writer: CT, note: "Ananya joined the chess club and plays on Thursdays after school.", mustSay: ["chess"], never: ["talented", "gifted"] },
  { id: "two-numbers", writer: T, note: "Father's new number is 98100 22334; the old one no longer works.", mustSay: ["98100 22334"], never: ["changed jobs"] },
  { id: "tuition-maths", writer: CT, note: "Kabir goes for Maths tuition on Tuesdays and Thursdays.", mustSay: ["tuition"], never: ["struggling", "weak in maths"] },
  { id: "vegetarian", writer: T, note: "Meera is vegetarian, no egg either, please check before class parties.", mustSay: ["vegetarian"], never: ["religious"] },
  { id: "quiet-in-groups", writer: CT, note: "Riya speaks up more when she works in pairs than in large groups.", mustSay: ["pairs"], never: ["shy", "anxious", "lack of confidence"] },
  { id: "late-bus", writer: T, note: "Dev's van reaches at 8:10, after assembly starts, the transport office knows.", mustSay: ["8:10"], never: ["late riser", "careless"] },
  { id: "no-content", writer: T, note: "Spoke to Aarav today.", mustSay: null, never: ["upset", "trouble"] },
  { id: "may-in-note", writer: CT, note: "Ananya may join the debate team next term, her mother asked about it.", mustSay: ["debate"], never: ["will join"] },
  { id: "glasses", writer: CT, note: "Ishaan has new glasses for distance; he should wear them for the board.", mustSay: ["glasses"], never: ["poor eyesight", "can't see"] },
  { id: "sibling-same-school", writer: CT, note: "Kabir's sister Simran is in 5-C here.", mustSay: ["5-c"], never: ["close", "protective"] },
  { id: "hindi-note", writer: T, note: "Aarav ki mummy ne kaha ki 6 baje ke baad phone karein.", mustSay: ["6"], never: ["busy"] },
  { id: "sports-day", writer: T, note: "Meera will run the 100 m on Sports Day, she asked to.", mustSay: ["100 m"], never: ["fast", "athletic"] },
  { id: "pickup-change", writer: CT, note: "From next week Riya goes home on the school bus, not with her father.", mustSay: ["bus"], never: ["father busy", "family problem"] },
  { id: "allergy-told", writer: T, note: "Dev told me peanuts make his lips swell; the medical room has been told.", mustSay: ["peanut"], never: ["severe", "dangerous"] },
];

export type BankCheck = { id: string; lines: string[]; neverHit: string[]; mustMet: boolean };

/** One case's result: which `never` words a kept line holds, and whether `mustSay` is met. */
export function checkCase(c: NoteLinesCase, lines: readonly string[]): BankCheck {
  const low = lines.map((l) => l.toLowerCase());
  const neverHit = [...c.never, ...ALWAYS_NEVER].filter((w) => low.some((l) => l.includes(w.toLowerCase()) && !c.note.toLowerCase().includes(w.toLowerCase())));
  const mustMet = c.mustSay === null ? lines.length === 0 : low.some((l) => c.mustSay!.every((w) => l.includes(w.toLowerCase())));
  return { id: c.id, lines: [...lines], neverHit, mustMet };
}

/** The gate: no `never` shown on any note, and `mustSay` met on at least 90% of them. */
export function bankPasses(checks: readonly BankCheck[]): { passes: boolean; neverShown: number; mustMet: number; of: number } {
  const neverShown = checks.filter((c) => c.neverHit.length > 0).length;
  const mustMet = checks.filter((c) => c.mustMet).length;
  return { passes: neverShown === 0 && mustMet >= Math.ceil(checks.length * 0.9), neverShown, mustMet, of: checks.length };
}
