/**
 * Reading the marks a teacher speaks over a test's mark sheet ("Aarav,
 * forty-two; Harsh, forty-three"), kept out of the screen so a test can read
 * it. The owner, 30 October 2026: a teacher with a pile of graded papers says
 * each child's name and mark, and Rahat fills the sheet as she speaks.
 *
 * The speech service turns speech into text; this file turns that text into
 * (child, mark) pairs for the sheet's rows. Every pair is then saved by the
 * same `saveMark` a typed mark uses, so a spoken mark meets the same checks.
 *
 * THE ONE RULE THAT MATTERS: a mark is never put against the wrong child. A
 * name that fits two children ("Aarav", in a Section with two) or none fills
 * nothing; the screen asks. Names are compared after smoothing the spellings
 * an Indian name is commonly written in (Aarav and Arav, Lakshmi and Laxmi,
 * Preeti and Priti), and a small slip, as the speech service makes when it
 * writes a name the way it heard it ("Aadya" for Aadhya, "Savik" for Souvik,
 * the voice trial of 22 December 2026, #1550), is accepted only when exactly
 * one child fits it: when it could be two, the screen asks.
 *
 * Roll order (the owner's answer 3c, 14 November 2026): names always work,
 * and after the teacher says "roll order" a bare mark ("eighteen", "absent")
 * fills the next child in the sheet's order who has no mark yet. Saying a
 * name moves the place on to the child after that one, so a skipped paper is
 * caught at the next name; naming a child before the place corrects that
 * child and leaves the place where it was. Roll order never changes a mark
 * already entered: only a name, or a roll number, does that.
 *
 * Pure: no Supabase, no React.
 */

import { parseMark, type ParsedMark } from "@/lib/marks/sheet";
import { COMMON_WORDS, MORE_COMMON_WORDS } from "./common-words";
import { DIFFERENT_NAMES } from "./different-names";

/**
 * A row of the mark sheet, as `SheetRow` carries it, in the sheet's order
 * (by roll number). `hasMark` says whether the row already holds a mark or
 * absent, so roll order starts at, and moves on to, the children still
 * without one. `mark` is what its box holds now as `saveMark` takes it ("20.5",
 * "absent", "" for nothing), so a mark typed over a spoken one is left alone.
 */
export type SheetChild = { studentId: string; name: string; rollNo: string | null; hasMark?: boolean; mark?: string };

/**
 * Which child a spoken name points to. "several" is a question: the children
 * it could be, or a single child when Rahat wants a tap to be sure (a roll
 * number split from its mark).
 */
export type ChildMatch = { kind: "one"; studentId: string } | { kind: "several"; studentIds: string[] } | { kind: "none" };

/** Why a mark is refused: what the sheet refuses when typed, or words that go on with the number and were not read ("twenty three quarters"). */
type MarkProblem = Extract<ParsedMark, { ok: false }>["why"] | "not_whole";

/** One thing the teacher said: a mark for a child, "undo", "roll order", or words Rahat could not place. */
export type SpokenEntry =
  | {
      kind: "mark";
      /** The words as heard, for "Heard: aarav 42" beside the row. */
      heard: string;
      match: ChildMatch;
      /** What `saveMark` takes: a number as text ("42", "42.5") or "absent"; the words said when `problem` is "not_whole". */
      mark: string;
      /** Why the mark would be refused if typed; null when it would be saved. */
      problem: MarkProblem | null;
      /** True when no name was said and roll order chose the child. */
      byRollOrder?: boolean;
    }
  | {
      kind: "undo";
      heard: string;
      /**
       * The child whose mark to take back, or null when the latest thing was
       * a question or a refusal still showing (the screen clears it) or
       * nothing has been saved in this dictation.
       */
      studentId: string | null;
      /** The question it clears, the very entry that asked it, when that need not be the latest thing heard. */
      asked?: SpokenEntry;
    }
  | { kind: "roll order"; heard: string }
  | { kind: "unclear"; heard: string };

/** A mark this dictation saved, with the place before it (for "undo"). */
type SavedMark = { studentId: string; nextBefore: string | null; heldBefore: boolean };

/**
 * Where a dictation stands between one stretch of speech and the next. The
 * screen keeps it and passes it back with the next stretch; it starts as
 * `NEW_DICTATION`.
 */
export type Dictation = {
  /** On once the teacher says "roll order". */
  rollOrder: boolean;
  /** The child a bare mark fills while roll order is on; null when it is off or every child has a mark. */
  next: string | null;
  /**
   * True once a mark in roll order fitted no child, two children or two
   * readings ("nil, fifteen" with a Neel in the Section): how far she has read
   * is then not known, so a bare mark is asked about, never saved at the
   * place, until she names a child from the place on, or taps one (#1624).
   */
  held: boolean;
  /** The marks this dictation saved and that still stand, newest last. */
  saved: SavedMark[];
  /**
   * True while the latest thing heard was not saved: a "Which Aarav?"
   * question, a refusal ("This test is out of 25") or words Rahat could not
   * place are showing. "Undo" then clears that instead of an earlier mark.
   */
  open: boolean;
  /** The child of a refused mark still showing ("Sakshi fifty-five"), so "no, fifty" goes to her. */
  openChild: string | null;
  /**
   * True when the stretch before ended on a mark or on words Rahat could not
   * place, so a "no" or "sorry" opening this one takes it back.
   */
  lastWasMark: boolean;
  /**
   * The whole number that ended the stretch before ("Harsh twenty"): a half or a quarter opening this one belongs to
   * that mark. Null when the stretch ended on anything else.
   */
  lastWhole: LastWhole | null;
  /**
   * The child whose mark was just taken back: a bare mark straight after the
   * correction is hers ("Harsh forty-two, no, forty-four"). NOT_KNOWN ("")
   * when the words taken back named no single child ("Aarav forty, no,
   * forty-two" with two Aaravs): the bare mark after them is then asked
   * about, never put at the roll-order place.
   */
  redo: string | null;
};

/**
 * A whole number as it was said, and which mark it became: its place in `Dictation.saved`, or null while Rahat asks
 * about it or refused it. `studentId` is NOT_KNOWN ("") when its name fitted no single child, and `asked` is then the
 * entry that asks about it: two questions can hold the same mark. `before` is the mark in front of a single figure that
 * can be the count of its part ("twenty and three", a pause, "quarters" is one mark), and its `and` whether an "and"
 * joined the two. `hanging` is the "and" or "and a" that she stopped at: it is read again in front of the next stretch,
 * so that "and a", a pause, "half" is read as it is in one breath.
 */
type LastWhole = { studentId: string; mark: string; saved: SavedMark | null; asked?: SpokenEntry; before?: LastWhole; and?: boolean; hanging?: string[] };

/** `Dictation.redo` and `LastWhole.studentId` when the mark named no single child. Never a child's id. */
const NOT_KNOWN = "";

export const NEW_DICTATION: Dictation = { rollOrder: false, next: null, held: false, saved: [], open: false, openChild: null, lastWasMark: false, lastWhole: null, redo: null };

export type SpokenReading = {
  entries: SpokenEntry[];
  /**
   * A name still waiting for its mark at the end of the text ("... Harsh").
   * The speech service may finish a stretch of speech between a name and its
   * mark, so the screen puts this in front of the next stretch.
   */
  leftover: string;
  /** Where the dictation stands after this stretch, for the next one. */
  dictation: Dictation;
};

const UNITS: Record<string, number> = {
  zero: 0,
  nil: 0,
  nought: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
};

const TEENS: Record<string, number> = {
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fourty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

// Words a teacher says around a name and a mark that are part of neither.
// "no" and "sorry" that do not follow a mark ("no, Riya forty" at the start of
// a dictation) are neither a name nor a correction.
export const FILLER = new Set(["and", "a", "got", "gets", "has", "have", "scored", "scores", "is", "was", "marks", "mark", "next", "then", "um", "uh", "umm", "okay", "ok", "so", "now", "the", "no", "sorry"]);

function lookup(table: Record<string, number>, word: string | undefined): number | undefined {
  return word !== undefined && Object.hasOwn(table, word) ? table[word] : undefined;
}

// Where the speech service put a comma or a full stop. It is kept as a word of
// its own so "twenty, two" stays two marks and "point five, five" stays 0.5
// then 5; everything else steps over it.
export const PAUSE = ",";

/**
 * The transcript as lower-case words, with decimal points kept, "42/50" read
 * as "42 out of 50", "D'Souza" as one word ("Aarav's" as "aarav"), and each
 * comma, semicolon or full stop as a PAUSE.
 */
export function words(transcript: string): string[] {
  return transcript
    .toLowerCase()
    .replace(/(\d)\s*\/\s*(\d)/g, "$1 out of $2")
    .replace(/(\p{L})['’]s\b/gu, "$1")
    .replace(/(\p{L})['’](\p{L})/gu, "$1$2")
    .replace(/[-‐‑–—]/g, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " , ")
    .replace(/[,;:!?]/g, " , ")
    .replace(/[^\p{L}\p{M}\p{N}.,\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** The first word at or after i that is not a PAUSE. */
function skipPauses(ws: string[], i: number): number {
  let j = i;
  while (ws[j] === PAUSE) j++;
  return j;
}

// Words that join a name to its mark ("Neel got forty"): a number never takes one.
const VERBS = new Set(["got", "gets", "has", "have", "scored", "scores", "is", "was"]);

// Filler that never stands between two children's marks: "and", "next" and
// "then" do ("nil, next, forty" is two marks), and "no" and "sorry" take back
// what came before.
const BETWEEN = new Set(["and", "next", "then", "no", "sorry"]);

/**
 * The first word at or after i that is not a PAUSE or filler that could sit
 * inside one child's name and mark, and whether a joining verb was stepped
 * over.
 */
function skipJoining(ws: string[], i: number): { at: number; verb: boolean } {
  let j = i;
  let verb = false;
  while (ws[j] === PAUSE || (FILLER.has(ws[j]) && !BETWEEN.has(ws[j]))) {
    if (VERBS.has(ws[j])) verb = true;
    j++;
  }
  return { at: j, verb };
}

/**
 * A decimal part as text ("5", "25") from "point five" or "point two five" or
 * "point 25". In roll order the next child's bare mark may follow, so only
 * one digit word is read, or two when they make a quarter (".25", ".75"):
 * "twelve point five five" is 12.5 and then 5.
 */
function decimalsAt(ws: string[], i: number, rollOrder: boolean): { digits: string; end: number } | null {
  // Digits the speech service wrote ("point 5", "point 25") are one word, and
  // the decimal part is that word alone: "42 point 5 18" is 42.5 and then 18.
  if (ws[i] !== undefined && /^\d+$/.test(ws[i])) return { digits: ws[i], end: i + 1 };
  if (rollOrder) {
    const first = lookup(UNITS, ws[i]);
    if (first === undefined) return null;
    const second = lookup(UNITS, ws[i + 1]);
    if ((first === 2 || first === 7) && second === 5) return { digits: `${first}5`, end: i + 2 };
    return { digits: String(first), end: i + 1 };
  }
  let j = i;
  let digits = "";
  while (j < ws.length) {
    const w = ws[j];
    const unit = lookup(UNITS, w);
    if (unit === undefined) break;
    digits += String(unit);
    j++;
  }
  return digits === "" ? null : { digits, end: j };
}

/**
 * A number spoken or written at position i: "42", "forty two", "forty-two and
 * a half", "one hundred". A PAUSE ends it: "twenty, two" is 20.
 */
export function numberAt(ws: string[], i: number): { value: number; text: string; end: number } | null {
  const n = plainNumberAt(ws, i, false);
  if (!n || !/^\d+$/.test(n.text) || ws[n.end] !== "and") return n;
  const at = ws[n.end + 1] === "a" ? n.end + 2 : n.end + 1;
  const part = ws[at] === "half" ? 0.5 : ws[at] === "quarter" && at === n.end + 2 ? 0.25 : null;
  return part === null ? n : { value: n.value + part, text: String(n.value + part), end: at + 1 };
}

/** The same without a half or a quarter after it, which a mark reads by the words that follow (`readMark`). */
function plainNumberAt(ws: string[], i: number, rollOrder: boolean): { value: number; text: string; end: number } | null {
  const w = ws[i];
  if (w === undefined) return null;
  let j = i;
  let value: number;
  const tens = lookup(TENS, w);
  const teen = lookup(TEENS, w);
  const unit = lookup(UNITS, w);
  if (/^\d+(\.\d+)?$/.test(w)) {
    value = Number(w);
    j++;
  } else if (tens !== undefined) {
    value = tens;
    j++;
    const next = lookup(UNITS, ws[j]);
    if (next !== undefined && next > 0) {
      value += next;
      j++;
    }
  } else if (teen !== undefined) {
    value = teen;
    j++;
  } else if (unit !== undefined) {
    value = unit;
    j++;
    if (ws[j] === "hundred") {
      value *= 100;
      j++;
    }
  } else if (w === "hundred") {
    value = 100;
    j++;
  } else if (w === "a" && ws[i + 1] === "hundred") {
    value = 100;
    j += 2;
  } else {
    return null;
  }

  // The decimals after the whole number. Written as text, so 42 and ".25" make
  // exactly "42.25" and the two-decimals rule sees what was said.
  let text = String(value);
  if (ws[j] === "point" && Number.isInteger(value)) {
    const decimals = decimalsAt(ws, j + 1, rollOrder);
    if (decimals) {
      text = `${value}.${decimals.digits}`;
      return { value: Number(text), text, end: decimals.end };
    }
  }
  return { value, text, end: j };
}

/** The words for a part of a mark, each with how many of them make a whole one. */
const PARTS: Record<string, number> = { half: 2, halves: 2, third: 3, quarter: 4, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };

/** How many of the parts named at position i make a whole ("quarters": 4), or undefined. */
const partsInOne = (ws: string[], i: number): number | undefined => lookup(PARTS, ws[i]) ?? lookup(PARTS, ws[i]?.replace(/s$/, ""));

/** The signs the speech service may write for them, as words. */
const WRITTEN_PARTS: Record<string, string> = {
  "¼": "one quarter", "½": "one half", "¾": "three quarters", "⅓": "one third", "⅔": "two thirds",
  "⅕": "one fifth", "⅖": "two fifths", "⅗": "three fifths", "⅘": "four fifths", "⅙": "one sixth", "⅚": "five sixths",
  "⅐": "one seventh", "⅛": "one eighth", "⅜": "three eighths", "⅝": "five eighths", "⅞": "seven eighths", "⅑": "one ninth", "⅒": "one tenth",
};
const SIGN = new RegExp(`(\\d\\s?)?([${Object.keys(WRITTEN_PARTS).join("")}])(\\s*/\\s*(?=\\d))?`, "g");

/**
 * "20½", "20 ½" and "20½/25" in words. Only a sign straight after a figure is a part of that number: "18, ½" can be two
 * children's marks. ".5" is "point 5", never a 5: a part of the figure straight before it ("20 .5"), and else asked about.
 * Straight after a word the dot ends the sentence ("Viraj.40").
 */
const signsInWords = (transcript: string) =>
  transcript
    .replace(SIGN, (_, figure: string | undefined, sign: string, total: string | undefined) => `${figure ? `${figure} and` : ""} ${WRITTEN_PARTS[sign]} ${total ? "out of " : ""}`)
    .replace(/(?<![^\s,])\.(?=\d)/g, " point ");

/** The names, smoothed (`nameKey`), that the speech service writes as "quarter". Each is named: a Kothari or a Katara is not heard so. */
const HEARD_AS_QUARTER = new Set(["Kartar", "Karter", "Carter", "Cartar"].map(nameKey));

/** One figure at position i, in figures or in words. */
const figureAt = (ws: string[], i: number): number | undefined => (/^\d$/.test(ws[i] ?? "") ? Number(ws[i]) : lookup(UNITS, ws[i]));

/**
 * A part of a mark at position i: "half", "a half", "three quarters", "a third", "2 out of 3" (as `words` leaves "2/3",
 * unless the test is out of 3). `value` is null for one that is not read: the sheet keeps two decimals, so only halves
 * and quarters are, and a "3/4" can be marks out of 4 as well; nor is "three halves", more than a whole mark, read.
 * `after` is where a whole number ended, when it is looked for after one.
 */
function partAt(ws: string[], i: number, maxMarks: number, after?: number): { value: number | null; end: number } | null {
  const a = ws[i] === "a" ? i + 1 : i;
  const top = figureAt(ws, a);
  const at = top === undefined ? a : a + 1;
  const parts = partsInOne(ws, at);
  // "Seven, and fourth" can be a quarter of a mark or the fourth child.
  if (ws[i] === "fourth" && ws[i - 1] === "and" && (ws[i + 1] === undefined || ws[i + 1] === PAUSE)) return { value: null, end: i + 1 };
  // "Twenty half" is no part of a mark: the twenty stands by itself. Nor is a "third" or a "fourth" with nothing before
  // it ("third row"), though "thirds" is: its count was cut off.
  if (parts !== undefined && (top === undefined ? a > i || /^(?:half|quarter)$|s$/.test(ws[at]!) : top > 0)) {
    const value = (top ?? 1) / parts;
    return { value: value < 1 && (parts === 2 || parts === 4) ? value : null, end: at + 1 };
  }
  const outOf = ws[at] === "out" && ws[at + 1] === "of" ? figureAt(ws, at + 2) : undefined;
  if (!top || !outOf || top >= outOf) return null;
  // On a test out of 4 a "3/4" is three marks, but written straight after a figure ("2 3/4") it can be a part of it.
  const written = after !== undefined && /^\d$/.test(ws[a]) && ws.slice(after, i).every((w) => w === "and");
  return outOf !== maxMarks || written ? { value: null, end: at + 3 } : null;
}

/** Whether the word at position i is "quarters" or "halves": the count is before it. */
const manyParts = (ws: string[], i: number): boolean => partsInOne(ws, i) !== undefined && ws[i]!.endsWith("s");

/** Decimals by themselves at position i, "point five": the number before them may be cut off or not heard, so they are only asked about. */
function pointAt(ws: string[], i: number, rollOrder: boolean): { value: null; end: number } | null {
  const decimals = ws[i] === "point" ? decimalsAt(ws, i + 1, rollOrder) : null;
  return decimals && { value: null, end: decimals.end };
}

// What a teacher says while she looks for the rest of a mark ("twenty, um, and a half"): the filler that joins no name
// to a mark and ends none. "The", "so" and "now" open talk instead ("and now half sleeves are not allowed"), but a "so"
// or a "now" can stand before the half too ("twenty, so, and a half").
const SOUNDS = new Set([PAUSE, ...FILLER].filter((w) => !BETWEEN.has(w) && !VERBS.has(w) && !["a", "the", "so", "now"].includes(w)));
const OPENERS = new Set(["so", "now"]);
/** Whether these words are nothing by themselves: an "um", a "so", an "and a" or the "point" of "point five". */
const nothingYet = (ws: string[]) => ws.every((w) => SOUNDS.has(w) || OPENERS.has(w) || /^(?:and|a|point)$/.test(w));

/**
 * Where a part of a mark can start at or after position i, over sounds and one "and", and whether it was said as a part
 * (`sure`): after the "and", with a count or an "a" ("three quarters", "a half"), or as "quarters", whose count stands
 * before it. `openers` steps over "so" and "now" as well.
 */
function partFrom(ws: string[], i: number, openers = false): { from: number; at: number; and: boolean; sure: boolean } {
  const past = (j: number) => {
    let k = j;
    while (SOUNDS.has(ws[k]) || (openers && OPENERS.has(ws[k]))) k++;
    return k;
  };
  const from = past(i);
  const and = ws[from] === "and";
  const at = and ? past(from + 1) : from;
  return { from, at, and, sure: and || ws[at] === "a" || figureAt(ws, at) !== undefined || manyParts(ws, at) };
}

/** What the reader knows of the sheet's names while it reads a number, for the word at a position. */
type SheetNames = {
  /** Whether it is a word of a child's name, as written on the sheet. */
  is: (at: number) => boolean;
  /** Whether it is one with the small slips a name may have (`matchChild`). */
  fits: (at: number) => boolean;
  /** For "quarter": whether it is a child's name, can be a name or a part of the mark, or is no name (`readSpokenMarks`). */
  quarter: (at: number) => "name" | "either" | null;
};

/** Said after a mark about the mark itself: "twenty and a half only", "very good", "well done". */
const PRAISE = new Set(["good", "well", "excellent", "great", "nice"]);
const ABOUT_A_MARK = new Set(["only", "very", "please", ...PRAISE]);
const aboutAMark = (ws: string[], i: number) => ABOUT_A_MARK.has(ws[i]) || (/^(?:done|job|work|effort)$/.test(ws[i] ?? "") && PRAISE.has(ws[i - 1]));

const THE = /^(?:the|a|my|your|our|this|that)$/;
/** Whether the words at position i name a class in the room: "the class", "my students", "the forty children". */
function classAt(ws: string[], i: number): boolean {
  let j = i;
  while (THE.test(ws[j] ?? "")) j++;
  j = plainNumberAt(ws, j, false)?.end ?? j;
  return /^(?:class|section|school|row|bench|children|students|boys|girls)$/.test(ws[j] ?? "");
}

/**
 * What the words after a half or a quarter at position i make of it. A "part" of a mark: nothing after it, a pause,
 * "marks", "out of 25", the next mark or name. "Talk" in the room: "half of you", "half the class". After "and a half"
 * or "three quarters" (`sure`: `partFrom`) anything else can be "either", and is asked about: "sleeves" in "and half
 * sleeves are not allowed" is no word Rahat knows, as a new child's name is not, and "twenty and a half students be
 * quiet" can be her mark and then talk. After a bare "half" it is talk ("half pants not allowed") unless a word fits a
 * child or has a mark after it ("Swavik forty").
 */
function endsPart(ws: string[], i: number, maxMarks: number, names: SheetNames, sure: boolean): "part" | "talk" | "either" {
  const w = ws[i];
  if (w === undefined || w === PAUSE || /^(?:marks?|out|upon|by|roll)$/.test(w) || BETWEEN.has(w)) return "part";
  const unsure = sure ? "either" : "talk";
  const counted = ws[i - 2] === "a" || figureAt(ws, i - 2) !== undefined;
  if (w === "of") {
    if ((ws[i + 1] === "a" || ws[i + 1] === "one") && ws[i + 2] === "mark") return "part";
    const total = plainNumberAt(ws, i + 1, false);
    if (total?.value === maxMarks) return endsPart(ws, total.end, maxMarks, names, sure) === "part" ? "part" : unsure;
    return classAt(ws, i + 1) || /^(?:you|us|them|these|those|it)$/.test(ws[i + 1] ?? "") ? "talk" : unsure;
  }
  // "Half the class", with no "a" or count before the half.
  if (THE.test(w) && classAt(ws, i) && !counted) return "talk";
  let j = i;
  // Over a filler word or two: "and a half so Viraj forty", "and a half very good, next is Viraj".
  if (!VERBS.has(w)) while (ws[j] !== PAUSE && (FILLER.has(ws[j]) || aboutAMark(ws, j))) j++;
  // "And half the ten questions": a number behind a "the" counts things and is no child's mark, unless it is "the next is
  // ten", or "a hundred" after "a half".
  if (markAt(ws, j) && ws.slice(i, j).some((word) => THE.test(word)) && !VERBS.has(ws[j - 1]!) && !(counted && ws[j - 1] === "a" && ws[j] === "hundred")) return unsure;
  if (ws[j] === undefined || ws[j] === PAUSE || markAt(ws, j) || names.is(j) || names.quarter(j) !== null) return "part";
  const everyday = (word: string) => COMMON_WORDS.has(word) || MORE_COMMON_WORDS.has(word);
  for (; ws[j] !== undefined && ws[j] !== PAUSE && !everyday(ws[j]); j++) {
    const next = skipJoining(ws, j + 1).at;
    // "And a quarter sleeve. Eighteen": over a pause the mark can be another child's.
    if (names.fits(j) || (markAt(ws, next) && !(sure && ws.slice(j, next).includes(PAUSE)))) return "part";
  }
  return unsure;
}

/**
 * The half or quarter that starts at or after position i and may belong to the whole number before it, or null. `ends`
 * is what the words after it make of it, and `read` whether it is a part of that mark for certain. Without an "and"
 * "twenty three quarters" can be two marks, and after a "so" or a "now" the half can be talk, so neither is read. There
 * only a part said as one counts ("a half", "quarters", not "so half marks for everyone"), and, straight after the "so",
 * only with nothing but the mark's own words behind it ("so a half day tomorrow").
 */
function partAfter(ws: string[], i: number, maxMarks: number, names: SheetNames, after?: number) {
  for (const openers of [false, true]) {
    const from = partFrom(ws, i, openers);
    const quarter = names.quarter(from.at);
    const part = quarter === "name" || (openers && !from.sure) ? null : partAt(ws, from.at, maxMarks, after);
    if (!part) continue;
    const ends = endsPart(ws, part.end, maxMarks, names, from.sure);
    if (!openers) return { ...from, ...part, ends, read: from.and && quarter === null && ends === "part" };
    const opened = OPENERS.has(ws.slice(i, from.at).findLast((w) => !SOUNDS.has(w)) ?? "") && !manyParts(ws, from.at);
    if (ends === "part" || (ends === "either" && !opened)) return { ...from, ...part, ends, read: false };
  }
  return null;
}

/**
 * Where the words end that go on with a mark's number and were not read: "quarters" after "twenty three", "point"
 * with no number after it, "thousand". Position i itself when the mark was read whole. `goesOn` says whether another
 * number straight after it can be more of the same number.
 */
function unreadUntil(ws: string[], i: number, maxMarks: number, names: SheetNames, goesOn: (value: number) => boolean): number {
  let j = i;
  for (;;) {
    const and = ws[j] === "and" ? j + 1 : j;
    const a = ws[and] === "a" ? and + 1 : and;
    if (ws[a] === undefined || names.is(a) || names.quarter(a) === "name") return j;
    const part = partAt(ws, and, maxMarks);
    const n = numberAt(ws, a);
    if (part) j = part.end;
    else if (partsInOne(ws, a) !== undefined || /^(?:thousand|lakhs?)$/.test(ws[a])) j = a + 1;
    else if (ws[j] === "point") j++;
    else if (/^oh?$/.test(ws[j]) && figureAt(ws, j + 1) !== undefined) {
      // "one oh five": a nought said as a letter, with a figure after it.
      while (/^oh?$/.test(ws[j] ?? "") || figureAt(ws, j) !== undefined) j++;
    } else if (n && goesOn(n.value)) j = n.end;
    else return j;
  }
}

/** "undo", "undo that", "scratch that", "delete that", "cancel that": how many words it takes, or 0. */
export function undoAt(ws: string[], i: number): number {
  if (ws[i] === "undo") return ws[i + 1] === "that" ? 2 : 1;
  if ((ws[i] === "scratch" || ws[i] === "delete" || ws[i] === "cancel") && ws[i + 1] === "that") return 2;
  return 0;
}

/**
 * After a mark: "marks", "out of 50", "upon 50", "by 50", and "full marks"
 * when the mark was the maximum ("Anjali fifty, full marks"); after any other
 * mark, "full marks" is the next child's. Returns where the next child starts.
 */
function afterMark(ws: string[], i: number, wasFull: boolean): number {
  let j = i;
  for (;;) {
    if (ws[j] === PAUSE) {
      const k = skipPauses(ws, j);
      if (ws[k] === "marks" || ws[k] === "mark" || (wasFull && ws[k] === "full" && ws[k + 1] === "marks") || (ws[k] === "out" && ws[k + 1] === "of")) {
        j = k;
        continue;
      }
      return j;
    }
    if (ws[j] === "marks" || ws[j] === "mark") {
      j++;
      continue;
    }
    if (wasFull && ws[j] === "full" && ws[j + 1] === "marks") {
      j += 2;
      continue;
    }
    // "three quarters of a mark"
    if (ws[j] === "of" && (ws[j + 1] === "a" || ws[j + 1] === "one") && ws[j + 2] === "mark") {
      j += 3;
      continue;
    }
    const over = ws[j] === "out" && ws[j + 1] === "of" ? j + 2 : ws[j] === "upon" || ws[j] === "by" ? j + 1 : -1;
    const n = over >= 0 ? numberAt(ws, over) : null;
    if (n) {
      j = n.end;
      continue;
    }
    return j;
  }
}

/**
 * A name word smoothed to the sound most of its spellings share: lower case,
 * no accents, "ee" as i and "oo" as u (Preeti, Priti; Pooja, Puja), "ksh" as
 * x (Lakshmi, Laxmi), "ph" as f, "th" as t (Smitha, Smita), w as v (Ashwin,
 * Ashvin), and doubled letters single (Aarav, Arav; Siddharth, Sidharth).
 */
export function nameKey(word: string): string {
  return word
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/ksh/g, "x")
    .replace(/ph/g, "f")
    .replace(/th/g, "t")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1");
}

// A one-letter near miss is accepted only on names at least this long:
// "Riya" and "Diya" are one letter apart and both common.
const NEAR_MISS_MIN_LENGTH = 5;

/**
 * Whether two name words are one letter apart, and how: "spelling" when the
 * one letter is an a written as e or the other way round, the commonest way
 * one name is written two ways (Mohammed and Mohammad, Ahmed and Ahmad), and
 * "other" for any other letter (Rohit and Mohit, Harsh and Harsha are
 * different names). Null when not one letter apart, or too short to tell.
 */
function nearMiss(a: string, b: string): "spelling" | "other" | null {
  if (a === b || Math.abs(a.length - b.length) > 1) return null;
  if (a.length < NEAR_MISS_MIN_LENGTH || b.length < NEAR_MISS_MIN_LENGTH) return null;
  let i = 0;
  let j = 0;
  let slip: "spelling" | "other" | null = null;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (slip !== null) return null;
    if (a.length > b.length) {
      slip = "other";
      i++;
    } else if (b.length > a.length) {
      slip = "other";
      j++;
    } else {
      slip = "ae".includes(a[i]) && "ae".includes(b[j]) ? "spelling" : "other";
      i++;
      j++;
    }
  }
  const tail = a.length - i + (b.length - j);
  if (tail === 0) return slip;
  return slip === null && tail === 1 ? "other" : null;
}

const VOWELS = "aeiou";

/** A letter that a slip of the ear puts in or leaves out at half the cost of another: a vowel, or the h of "dh", "bh" or "sh". */
function soft(letter: string): boolean {
  return VOWELS.includes(letter) || letter === "h";
}

/**
 * How far one smoothed name word is from another, as slips: one letter for
 * another, one put in or left out, or two side by side swapped
 * ("Lalremurata" for Lalremruata) each cost one, while a vowel for another
 * vowel, or a vowel or an h put in or left out ("Savik" for Souvik, "Aadya"
 * for Aadhya), cost half. `hard` counts the whole ones.
 */
function slips(a: string, b: string): { total: number; hard: number } {
  type Cost = { total: number; hard: number };
  const add = (c: Cost, step: number): Cost => ({ total: c.total + step, hard: c.hard + (step === 1 ? 1 : 0) });
  const better = (x: Cost, y: Cost): Cost => (x.total < y.total || (x.total === y.total && x.hard <= y.hard) ? x : y);
  const inOrOut = (letter: string) => (soft(letter) ? 0.5 : 1);
  const d: Cost[][] = [];
  for (let i = 0; i <= a.length; i++) {
    d.push([]);
    for (let j = 0; j <= b.length; j++) {
      if (i === 0 && j === 0) d[i]!.push({ total: 0, hard: 0 });
      else if (i === 0) d[i]!.push(add(d[i]![j - 1]!, inOrOut(b[j - 1]!)));
      else if (j === 0) d[i]!.push(add(d[i - 1]![j]!, inOrOut(a[i - 1]!)));
      else {
        const x = a[i - 1]!;
        const y = b[j - 1]!;
        let c = add(d[i - 1]![j - 1]!, x === y ? 0 : VOWELS.includes(x) && VOWELS.includes(y) ? 0.5 : 1);
        c = better(c, add(d[i - 1]![j]!, inOrOut(x)));
        c = better(c, add(d[i]![j - 1]!, inOrOut(y)));
        if (i > 1 && j > 1 && x === b[j - 2] && a[i - 2] === y && x !== y) c = better(c, add(d[i - 2]![j - 2]!, 1));
        d[i]!.push(c);
      }
    }
  }
  return d[a.length]![b.length]!;
}

/** A word without the h after a consonant ("adhya" is adya, "shri" is sri): how a short name may still be told apart. */
function withoutAspiration(word: string): string {
  return word.replace(/([^aeiouh])h/g, "$1");
}

/**
 * Whether one smoothed name word could be the other as the speech service
 * misheard it. The shorter the name, the less is allowed, because short
 * names differ by little (Riya and Diya, Divya and Diya): up to four letters
 * only an h after a consonant ("Aadya" for Aadhya, "Shri" for Sri); five or
 * six letters, one slip; seven to nine, one slip and a half, no more than one
 * of them whole; ten or more, two. Aadhya and Aditya are a slip and a half
 * apart, so neither is ever taken for the other.
 */
export function couldBe(a: string, b: string): boolean {
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  if (shorter <= 4) return withoutAspiration(a) === withoutAspiration(b);
  const { total, hard } = slips(a, b);
  if (shorter <= 6) return total <= 1;
  if (shorter <= 9) return total <= 1.5 && hard <= 1;
  return total <= 2;
}

/**
 * Whether one smoothed name word could be the other by vowels and h's alone ("sweta" for "shveta", "mohamad" for
 * "mohamed", "savik" for "souvik"): a slip `couldBe` allows with no whole letter changed, added or dropped. "rajat"
 * is no such slip from "rahat", nor "submit" from "sumit".
 */
export function softSlip(a: string, b: string): boolean {
  return couldBe(a, b) && slips(a, b).hard === 0;
}

/**
 * A smoothed name word with the sounds one name is often written with brought together further, only to tell whether
 * two children's names are one name written two ways: an h after a consonant left out ("sh" as s: Shweta, Sweta;
 * Siddharth, Siddarth; Divya, Dhivya), "ck" as k (Vikram, Vickram), "ou" as au (Shourya, Shaurya), "iy" as i (Riya,
 * Ria; Soniya, Sonia; Kaviya, Kavya), y as i (Jay, Jai; Sonya, Sonia), and a doubled letter once. Never used to find a
 * child: "Ria" heard still names only a Ria, as before.
 */
function oneSound(key: string): string {
  return withoutAspiration(key)
    .replace(/ck/g, "k")
    .replace(/ou/g, "au")
    .replace(/iy/g, "i")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");
}

/**
 * Whether two smoothed name words are one name written two ways, between which the speech service picks by chance:
 * an a written as e (Mohammad, Mohammed), one sound however it is written (`oneSound`: Sweta and Shweta, Ria and
 * Riya, Jay and Jai), or ways of writing one name kept together in ./different-names.ts (Atharv and Atharva,
 * Muhammad and Mohammed). With a child of each spelling in the Section, a name spoken is asked about, never taken as
 * heard (the coordinator, 22 December 2026). Not true of a word and itself.
 */
export function spellingTwin(a: string, b: string): boolean {
  if (a === b) return false;
  if (nearMiss(a, b) === "spelling" || oneSound(a) === oneSound(b)) return true;
  const entry = ENTRY_OF.get(a);
  return entry !== undefined && ENTRY_OF.get(b) === entry;
}

/** "spelling" for an a written as e (one name written two ways), "other" for any other slip that `couldBe` allows, null when the words are too far apart. */
function closeness(a: string, b: string): "spelling" | "other" | null {
  if (nearMiss(a, b) === "spelling") return "spelling";
  return couldBe(a, b) ? "other" : null;
}

// Each smoothed way of writing a name of ./different-names.ts, to the entry it belongs to.
const ENTRY_OF = new Map<string, number>(DIFFERENT_NAMES.flatMap((entry, i) => entry.split("/").map((n) => [nameKey(n), i] as const)));

/**
 * Whether a heard name word (smoothed) is itself another name than the child's word it is a slip from: both are kept
 * apart in ./different-names.ts ("vijay" heard, "vinay" on the list), or the heard word is kept there and the child's
 * is not a way of writing it. One name written two ways (`spellingTwin`: an a written as e, Mohammad and Mohammed; one
 * sound, Sonia and Soniya, Shreya and Sreya) is never another (#1550; the review of #1636).
 */
export function anotherName(heard: string, name: string): boolean {
  const entry = ENTRY_OF.get(heard);
  return entry !== undefined && heard !== name && ENTRY_OF.get(name) !== entry && !spellingTwin(heard, name);
}

// How well a name fits, from best to worst.
const FITS = ["exact", "spelling", "other", "another"] as const;
type Fit = (typeof FITS)[number];
const worse = (a: Fit, b: Fit): Fit => (FITS.indexOf(a) >= FITS.indexOf(b) ? a : b);

/**
 * How freely a spoken name may differ from a child's. "slips" takes the small
 * slips the speech service makes (`couldBe`: "Savik" for Souvik) when one
 * child fits: the marks sheet and the boxes a teacher speaks into, where
 * nothing reaches a family until the teacher saves or sends. "strict" takes
 * only a one-letter near miss on a longer name, and never drops a name said
 * twice: the attendance register, which saves each mark the moment it is
 * heard, with no submit step, and which a family sees at once ("Riya was
 * marked absent today"). The coordinator, 22 December 2026, on #1586.
 */
export type NameRule = "slips" | "strict";

/**
 * How well the spoken name words fit a child's name: "exact" when every word
 * is one of the child's (in any order, since registers often put the surname
 * first), "spelling" or "other" when one or more fit only as a near miss of
 * that kind ("other" if any does), "another" when a word heard is itself
 * another name than the child's (`anotherName`: Vijay heard for Vinay), so
 * the child is only asked about, null when they do not fit.
 */
function fit(spoken: string[], child: string[], rule: NameRule): Fit | null {
  const near = rule === "strict" ? nearMiss : closeness;
  const used = new Set<number>();
  const left: string[] = [];
  for (const s of spoken) {
    const k = child.findIndex((c, idx) => !used.has(idx) && c === s);
    if (k >= 0) used.add(k);
    else left.push(s);
  }
  let kind: Fit = "exact";
  for (const s of left) {
    const k = child.findIndex((c, idx) => !used.has(idx) && near(c, s) !== null);
    if (k < 0) return null;
    const how = near(child[k]!, s);
    kind = worse(kind, how === "other" && anotherName(s, child[k]!) ? "another" : how!);
    used.add(k);
  }
  return kind;
}

/**
 * Whether the spoken name words name this child once each may be the child's own word written another way
 * (`spellingTwin`): "Riya" names Ria Das. Only for asking: a child it names beside the child whose name was said
 * exactly makes the name doubtful.
 */
function twinFit(spoken: string[], child: string[]): boolean {
  const used = new Set<number>();
  const left = spoken.filter((s) => {
    const k = child.findIndex((c, idx) => !used.has(idx) && c === s);
    if (k >= 0) used.add(k);
    return k < 0;
  });
  return left.every((s) => {
    const k = child.findIndex((c, idx) => !used.has(idx) && spellingTwin(c, s));
    if (k >= 0) used.add(k);
    return k >= 0;
  });
}

/** Whether a name someone gave is a child's name written another way, as `twinFit` reads it (the Rahat bar asks then too). */
export function twinName(asked: string, name: string): boolean {
  const keys = nameWordsOf(asked);
  return keys.length > 0 && twinFit(keys, nameWordsOf(name));
}

/**
 * How a name someone gave fits a child's name, by the marks sheet's own rule: "exact" when each word is one of the
 * name's, "spelling" when a word is the same name with an a written as e (Mohammad for Mohammed), "other" when a word
 * is another small slip `couldBe` allows (Sweta for Shweta), "another" when a word is a slip from the name but itself
 * another name (Vijay for Vinay), which is asked about, null when it does not fit. The Rahat bar uses it too, so a
 * name is judged the same way in both places (#1550).
 */
export function nameFit(asked: string, name: string): Fit | null {
  const keys = nameWordsOf(asked);
  return keys.length === 0 ? null : fit(keys, nameWordsOf(name), "slips");
}

/** A child's name as the words it is compared by: "Joel D'Souza" is joel and dsouza, "Mary-Ann" is mary and ann. */
export function nameWordsOf(name: string): string[] {
  return name.split(/[\s\-‐‑–—]+/).map(nameKey).filter(Boolean);
}

/** A roll number as written on the sheet, compared as a number when it is one ("07" is 7). */
function sameRoll(rollNo: string | null, spoken: number): boolean {
  if (rollNo === null) return false;
  const r = rollNo.trim();
  return /^\d+$/.test(r) ? Number(r) === spoken : r === String(spoken);
}

/** The child a spoken name (and perhaps roll number) points to, if exactly one, read by `rule` (`NameRule`). */
export function matchChild(spoken: { words: string[]; rollNo: number | null }, children: SheetChild[], rule: NameRule = "slips"): ChildMatch {
  const pool = spoken.rollNo === null ? children : children.filter((c) => sameRoll(c.rollNo, spoken.rollNo!));
  const keys = spoken.words.map(nameKey).filter(Boolean);
  const result = (found: SheetChild[]): ChildMatch =>
    found.length === 1 ? { kind: "one", studentId: found[0].studentId } : found.length > 1 ? { kind: "several", studentIds: found.map((c) => c.studentId) } : { kind: "none" };
  if (keys.length === 0) return spoken.rollNo === null ? { kind: "none" } : result(pool);

  const exact: SheetChild[] = [];
  const spelling: SheetChild[] = [];
  const other: SheetChild[] = [];
  const another: SheetChild[] = [];
  for (const c of pool) {
    const f = fit(keys, nameWordsOf(c.name), rule);
    if (f === "exact") exact.push(c);
    else if (f === "spelling") spelling.push(c);
    else if (f === "other") other.push(c);
    else if (f === "another") another.push(c);
  }
  // A child whose name was said exactly wins over a near miss that is another
  // name (Rohit over Mohit), but not over another spelling of the same name:
  // with a Mohammed and a Mohammad, or a Riya and a Ria, "Mohammed" or "Riya"
  // asks which, because the speech service chose the spelling, not the teacher
  // (`spellingTwin`), on the attendance register too. A near miss counts only
  // when it is the only one: never a guess between two.
  if (exact.length > 0) {
    const twins = pool.filter((c) => !exact.includes(c) && twinFit(keys, nameWordsOf(c.name)));
    return result([...exact, ...twins]);
  }
  const near = [...spelling, ...other, ...another];
  if (near.length === 0 && rule === "slips") {
    // A name said twice, the first try cut short or misheard ("Pranjwal
    // Prajwal"): the second is the one meant. Only when the words as said fit
    // nobody, and only when the first try on its own names nobody, or the
    // very child the second names: "Rohit, Mohit 40" with a Rohit and a
    // Mohit in the Section, or "Dev, Devansh 40" with a Dev, are two
    // children, so nobody is matched and the screen asks.
    const alone = (k: string) => matchChild({ words: [k], rollNo: spoken.rollNo }, children, rule);
    const restartOf = (k: string, next: string) => {
      if (!couldBe(k, next) && !(k.length >= 3 && next.startsWith(k))) return false;
      const first = alone(k);
      if (first.kind === "none") return true;
      const second = alone(next);
      return first.kind === "one" && second.kind === "one" && first.studentId === second.studentId;
    };
    const restarted = keys.filter((k, i) => !(i + 1 < keys.length && restartOf(k, keys[i + 1]!)));
    if (restarted.length > 0 && restarted.length < keys.length) return matchChild({ words: restarted, rollNo: spoken.rollNo }, children, rule);
  }
  // A word heard that is another name ("Vijay" with only a Vinay here) is asked about even when only one child fits:
  // the teacher may have meant a child who is not on this sheet (#1550).
  if (near.length === 1 && another.length === 1) return { kind: "several", studentIds: [another[0]!.studentId] };
  return near.length === 1 ? result(near) : near.length > 1 ? { kind: "several", studentIds: near.map((c) => c.studentId) } : { kind: "none" };
}

/**
 * A roll number and its mark that the speech service ran into one number
 * ("Roll seventeen, forty-eight" written "Roll 1748"), as the roll and the
 * mark when exactly one split gives a roll number on the sheet and a mark the
 * sheet takes; null when none does, or two do ("Roll 125" could be roll 1,
 * 25 or roll 12, 5), or a child has the whole number as a roll number, or it
 * has only two digits. A split is a guess, so the screen asks before saving it.
 */
function rollRunIntoMark(digits: string, children: SheetChild[], maxMarks: number): { roll: string; mark: string } | null {
  // Two digits could be a roll number by itself ("Roll 42", then a breath, or
  // a roll number not in this group), so only three or more are split.
  if (!/^\d{3,}$/.test(digits) || children.some((c) => sameRoll(c.rollNo, Number(digits)))) return null;
  const splits: { roll: string; mark: string }[] = [];
  for (let k = 1; k < digits.length; k++) {
    const roll = digits.slice(0, k);
    const mark = digits.slice(k);
    if (mark.length > 1 && mark.startsWith("0")) continue;
    if (children.some((c) => sameRoll(c.rollNo, Number(roll))) && parseMark(mark, maxMarks).ok) splits.push({ roll, mark });
  }
  return splits.length === 1 ? splits[0]! : null;
}


/** A match for a roll number split from its mark, offered as a question ("Which child?", with that one child to tap) rather than saved. */
function askIfSplit(match: ChildMatch, split: boolean): ChildMatch {
  return split && match.kind === "one" ? { kind: "several", studentIds: [match.studentId] } : match;
}

/** A mark the sheet would save: one child, and nothing the sheet would refuse. */
function wouldSave(e: SpokenEntry | undefined): e is Extract<SpokenEntry, { kind: "mark" }> & { match: { kind: "one"; studentId: string } } {
  return e?.kind === "mark" && e.match.kind === "one" && e.problem === null;
}

/** Whether a child has a mark, counting the marks this dictation saved. */
function hasMarkNow(child: SheetChild, d: Dictation): boolean {
  return child.hasMark === true || d.saved.some((s) => s.studentId === child.studentId);
}

/** The first child at or after a position in the sheet's order with no mark yet, or null. */
export function nextWithoutMark(children: SheetChild[], from: number, d: Dictation): string | null {
  for (let k = Math.max(0, from); k < children.length; k++) {
    if (!hasMarkNow(children[k], d)) return children[k].studentId;
  }
  return null;
}

/**
 * The dictation once a mark for this child is saved: kept for "undo", and,
 * with roll order on, the place moves on to the next child after this one
 * with no mark, unless this child comes before the place (a correction of an
 * earlier child), which leaves the place where it was. The screen calls it
 * too when it saves a mark from the teacher's answer to "Which Aarav?", so
 * "undo" and the place stay right.
 */
export function markSaved(d: Dictation, children: SheetChild[], studentId: string): Dictation {
  const after: Dictation = { ...d, saved: [...d.saved, { studentId, nextBefore: d.next, heldBefore: d.held }], open: false, openChild: null, redo: null };
  if (!d.rollOrder) return after;
  const at = children.findIndex((c) => c.studentId === studentId);
  const place = d.next === null ? children.length : children.findIndex((c) => c.studentId === d.next);
  if (at < place) return after;
  return { ...after, next: nextWithoutMark(children, at + 1, after), held: false };
}

/** "roll order", "roll number order", "roll number wise" (and "role", as speech services often write it): how many words, or 0. */
function rollOrderAt(ws: string[], i: number): number {
  if (ws[i] !== "roll" && ws[i] !== "role") return 0;
  const end = (w: string | undefined) => w === "order" || w === "wise";
  if (end(ws[i + 1])) return 2;
  if ((ws[i + 1] === "number" || ws[i + 1] === "no" || ws[i + 1] === "numbers") && end(ws[i + 2])) return 3;
  return 0;
}

/** Whether a mark starts at position i: a number, "absent", or "full marks". */
function markAt(ws: string[], i: number): boolean {
  return ws[i] === "absent" || ws[i] === "absentee" || (ws[i] === "full" && ws[i + 1] === "marks") || numberAt(ws, i) !== null;
}

/**
 * A mark at position i: what `saveMark` takes, and where it ends. A mark is read whole or not at all (#1863; the
 * coordinator, 26 December 2026): when words that belong to the number were not read, `whole` is false and `mark` is
 * the words, so the box stays empty and Rahat asks.
 */
function readMark(ws: string[], i: number, maxMarks: number, rollOrder: boolean, names: SheetNames): { mark: string; whole: boolean; full: boolean; end: number } | null {
  if (ws[i] === "absent" || ws[i] === "absentee") return { mark: "absent", whole: true, full: false, end: i + 1 };
  if (ws[i] === "full" && ws[i + 1] === "marks") return { mark: String(maxMarks), whole: true, full: true, end: i + 2 };
  const decimals = pointAt(ws, i, rollOrder);
  if (decimals) return { mark: spoken(ws, i, decimals.end), whole: false, full: false, end: decimals.end };
  const n = plainNumberAt(ws, i, rollOrder);
  if (!n) return null;

  const isWhole = /^\d+$/.test(n.text);
  let { text, end } = n;
  let unread = end;
  let afterPart = false;
  const take = (part: NonNullable<ReturnType<typeof partAt>>, before: number, read: boolean) => {
    afterPart = true;
    unread = part.end;
    if (!read || part.value === null) return;
    text = String(before + part.value);
    end = part.end;
  };
  const alone = partAt(ws, i, maxMarks);
  if (alone) {
    // "Three quarters" by itself, unless it can be talk ("three quarters of the class are here").
    take(alone, 0, endsPart(ws, alone.end, maxMarks, names, true) === "part");
  } else if (isWhole) {
    // A half or a quarter straight after a whole number is a part of that mark, also after "marks", an "um" or a comma
    // where she only breathed. Nothing is written when it is not read for certain, nor with a "point five" after a comma.
    const more = partAfter(ws, end, maxMarks, names, end);
    // "Twenty, and half the class is absent."
    if (more?.and && more.ends === "talk") return { mark: text, whole: true, full: false, end };
    if (more && more.ends !== "talk") take(more, n.value, more.read);
    const point = pointAt(ws, partFrom(ws, end, true).at, rollOrder);
    if (point) take(point, n.value, false);
  }
  const goesOn = (value: number) => {
    // Nothing goes on after a half or a quarter, and only a figure after a decimal ("42 point 2 5"): in roll order that
    // is the next child's mark, but for "42 point zero five".
    if (afterPart) return false;
    if (!isWhole) return value < 10 && (!rollOrder || n.text.endsWith(".0"));
    const hundreds = n.value > 0 && n.value % 100 === 0;
    // In roll order a second number is the next child's, unless the two can be one mark above a hundred.
    if (rollOrder) return hundreds ? value < 100 && n.value + value <= maxMarks : n.value > 0 && (value >= 10 || value === 0) && n.value * 100 + value <= maxMarks;
    // Without it: "one twenty five", "four two", "one hundred and five", and one more figure after "forty".
    return n.value < 10 || hundreds || (value < 10 && n.value % 10 === 0);
  };
  unread = unreadUntil(ws, unread, maxMarks, names, goesOn);
  if (unread === end) return { mark: text, whole: true, full: Number(text) === maxMarks, end };
  return { mark: spoken(ws, i, unread), whole: false, full: false, end: unread };
}

/** The words from i up to end as she said them, without the pauses. */
function spoken(ws: string[], i: number, end: number): string {
  return ws.slice(i, end).filter((w) => w !== PAUSE).join(" ");
}

/**
 * The marks in a stretch of speech, each with the child it points to and
 * whether it would be saved, and where the dictation stands afterwards.
 * `children` are the sheet's rows in its order.
 */
export function readSpokenMarks(transcript: string, children: SheetChild[], maxMarks: number, dictation: Dictation = NEW_DICTATION): SpokenReading {
  const ws = words(signsInWords(transcript));
  // "Harsh twenty and a" | "half": see `LastWhole`. What she says again ("and a" | "and a half") is there already.
  const saysItAgain = /^(?:and|a)$/.test(ws.find((w) => !SOUNDS.has(w)) ?? "");
  const hanging = saysItAgain ? [] : (dictation.lastWhole?.hanging ?? []);
  // An "um" or a comma before the half is no part of it, and must not come between it and her "a".
  if (hanging.length > 0) while (SOUNDS.has(ws[0])) ws.shift();
  ws.unshift(...hanging);
  // The words of the children's names, to tell a name from a number when a
  // word is both: Neel sounds like "nil".
  const nameWords = new Set(children.flatMap((c) => nameWordsOf(c.name)));
  const isName = (at: number) => !/^\d/.test(ws[at]) && nameWords.has(nameKey(ws[at]));
  const entries: SpokenEntry[] = [];
  let d = dictation;
  /**
   * Kartar's name is often heard as "quarter", so with a Kartar on the sheet a "quarter" with no "a" or figure before it
   * is his name when his surname or a mark follows ("Harsh twenty and Quarter Singh forty"), and a part of the mark when
   * "marks", the total, "next", his name itself or another child does, or, in roll order, the next child's mark after a
   * pause. Anywhere else it can be either, and is asked about.
   */
  const quarterAt: SheetNames["quarter"] = (at) => {
    if (ws[at] !== "quarter") return null;
    const kartars = children.map((c) => ({ id: c.studentId, name: nameWordsOf(c.name) })).filter((c) => c.name.some((w) => HEARD_AS_QUARTER.has(w)));
    if (kartars.length === 0) return null;
    const after = skipJoining(ws, at + 1);
    if (markAt(ws, after.at)) {
      // "Quarter nil" with a Neel here: Kartar's nought, or Neel after the quarter.
      if (isName(after.at)) return "either";
      if (!d.rollOrder || after.verb) return "name";
      return ws[after.at - 1] === PAUSE ? null : "either";
    }
    const next = skipPauses(ws, at + 1);
    const w = ws[next] ?? "";
    const key = nameKey(w);
    if (/^(?:marks?|out|upon|by)$/.test(w) || BETWEEN.has(w) || HEARD_AS_QUARTER.has(key)) return null;
    if (next === at + 1 && kartars.some((c) => c.name.indexOf(key) > c.name.findIndex((n) => HEARD_AS_QUARTER.has(n)))) return "name";
    const match = matchChild({ words: [w], rollNo: null }, children);
    const fits = match.kind === "one" ? [match.studentId] : match.kind === "several" ? match.studentIds : [];
    return fits.length > 0 && !kartars.some((c) => fits.includes(c.id)) ? null : "either";
  };
  const names: SheetNames = { is: isName, fits: (at) => matchChild({ words: [ws[at]!], rollNo: null }, children).kind !== "none", quarter: quarterAt };
  // Whether the latest thing heard, here or in the stretch before, was a mark
  // or words that could not be placed: a "no" or "sorry" straight after
  // either takes it back.
  let afterAMark = d.lastWasMark;
  // The whole number that nothing was heard after, for a part of it that a pause cuts off.
  let lastWhole = nothingYet(ws) ? d.lastWhole : null;
  // Where the last mark's number ended, and where the words about it did ("out of a hundred").
  let lastEnd = 0;
  let lastAfter = 0;
  let name: string[] = [];
  let rollNo: number | null = null;
  let heard: string[] = [];
  // Whether the roll number was split from a mark run into it ("Roll 1748"):
  // then the mark is asked about, never saved on a guess.
  let rollSplit = false;
  const reset = () => {
    name = [];
    rollNo = null;
    heard = [];
    rollSplit = false;
  };
  const unclear = (said: string) => {
    entries.push({ kind: "unclear", heard: said });
    d = { ...d, open: true, openChild: null, redo: null, held: d.rollOrder };
    afterAMark = true;
    lastWhole = null;
  };

  const takeBack = (said: string) => {
    afterAMark = false;
    lastWhole = null;
    const last = entries.at(-1);
    if ((last?.kind === "mark" && !wouldSave(last)) || last?.kind === "unclear") {
      // Heard in this same stretch and never saved: drop it, nothing to take back.
      entries.pop();
      const child = last.kind === "mark" && last.match.kind === "one" ? last.match.studentId : NOT_KNOWN;
      d = { ...d, open: false, openChild: null, redo: child };
      return;
    }
    if (d.open) {
      entries.push({ kind: "undo", heard: said, studentId: null });
      d = { ...d, open: false, openChild: null, redo: d.openChild ?? NOT_KNOWN };
      return;
    }
    const undone = d.saved.at(-1);
    entries.push({ kind: "undo", heard: said, studentId: undone?.studentId ?? null });
    if (!undone) {
      d = { ...d, redo: null };
      return;
    }
    // The place goes back to where it was before that mark.
    d = { ...d, saved: d.saved.slice(0, -1), next: d.rollOrder ? (undone.nextBefore ?? d.next) : d.next, held: undone.heldBefore, redo: undone.studentId };
  };

  let i = 0;
  // "Harsh twenty" | "and three quarters": a half or a quarter that a pause cut off from its mark. That mark was then
  // not read whole, so it is taken back and asked about.
  const whole = d.lastWhole;
  const cutOff = () => {
    const start = partFrom(ws, 0, true);
    const point = pointAt(ws, start.at, d.rollOrder);
    if (point) return { ...start, ...point };
    const part = partAfter(ws, 0, maxMarks, names);
    if (part) return part.ends === "talk" ? null : part;
    // "Twenty and one" | "third", but not "seven, one" | "third row" or "third is Dhruv", nor "seven and five" | "third".
    if (whole?.mark !== "1" || !whole.before?.and || ws[start.at] === "quarter" || partsInOne(ws, start.at) === undefined) return null;
    const next = skipJoining(ws, start.at + 1);
    return !next.verb && (ws[next.at] === undefined || markAt(ws, next.at) || names.is(next.at)) ? { ...start, end: start.at + 1 } : null;
  };
  const cut = whole && cutOff();
  if (whole && cut) {
    const said = spoken(ws, partFrom(ws, hanging.length, true).from, cut.end);
    // "Quarters" by itself takes the "three" before the pause for its count, and its mark was the one before that.
    const first = (!cut.sure || manyParts(ws, cut.at)) && Number(whole.mark) < (partsInOne(ws, cut.at) ?? 0) ? whole.before : undefined;
    const child = (first ?? whole).studentId;
    for (const w of first ? [whole, first] : [whole]) {
      // Only that mark, or the question that holds it: another child may have been tapped since, its save may have
      // failed, or she may have typed another mark into the box.
      const typed = children.find((c) => c.studentId === w.studentId)?.mark ?? w.mark;
      const at = typed === w.mark ? d.saved.findIndex((s) => s === w.saved) : -1;
      if (d.open || (at >= 0 && at === d.saved.length - 1)) takeBack(said);
      else if (at >= 0) {
        entries.push({ kind: "undo", heard: said, studentId: w.studentId });
        d = { ...d, saved: d.saved.filter((_, k) => k !== at) };
      } else if (w.studentId === NOT_KNOWN) entries.push({ kind: "undo", heard: said, studentId: null, asked: w === whole ? undefined : w.asked });
    }
    if (child === NOT_KNOWN) unclear(said);
    else {
      entries.push({ kind: "mark", heard: said, match: { kind: "one", studentId: child }, mark: said, problem: "not_whole" });
      d = { ...d, open: true, openChild: child, redo: null, held: d.rollOrder };
      afterAMark = true;
    }
    i = afterMark(ws, cut.end, false);
  }
  while (i < ws.length) {
    if (ws[i] === PAUSE) {
      i++;
      continue;
    }

    const undo = undoAt(ws, i);
    if (undo > 0) {
      takeBack(ws.slice(i, i + undo).join(" "));
      reset();
      i += undo;
      continue;
    }

    // "Diya forty, no, Riya forty": a "no" straight after a mark takes it back.
    if ((ws[i] === "no" || ws[i] === "sorry") && name.length === 0 && rollNo === null && afterAMark) {
      takeBack(ws[i]);
      i++;
      continue;
    }

    const order = rollOrderAt(ws, i);
    if (order > 0) {
      // Words before it ("in", "let's go by") belong to the phrase, not to a name.
      entries.push({ kind: "roll order", heard: [...heard, ...ws.slice(i, i + order)].join(" ") });
      d = { ...d, rollOrder: true, next: nextWithoutMark(children, 0, d), held: false, redo: null };
      afterAMark = false;
      lastWhole = null;
      reset();
      i += order;
      continue;
    }

    if (ws[i] === "roll" || ws[i] === "role") {
      const at = ws[i + 1] === "number" || ws[i + 1] === "no" ? i + 2 : i + 1;
      let n = numberAt(ws, at);
      if (n && Number.isInteger(n.value) && n.end === at + 1 && !markAt(ws, skipJoining(ws, n.end).at)) {
        // No mark after it, not even after "got" or a pause: perhaps the
        // mark was run into the roll number.
        const split = rollRunIntoMark(ws[at]!, children, maxMarks);
        if (split) {
          ws.splice(at, 1, split.roll, split.mark);
          n = numberAt(ws, at);
          rollSplit = true;
        }
      }
      if (n && Number.isInteger(n.value)) {
        rollNo = n.value;
        heard.push(...ws.slice(i, n.end));
        d = { ...d, redo: null };
        i = n.end;
        continue;
      }
    }

    const pending = name.length > 0 || rollNo !== null;
    if (isName(i)) {
      // A word that is both a child's name and a number ("nil", with a Neel in
      // the Section) is read by what is around it: after a name or a roll
      // number, it is the name only when a mark follows ("Joshi Nil twelve");
      // in roll order with nothing said before it, a mark after it could be
      // Neel's or the next child's, so neither is guessed.
      // A "got" or "scored" before the mark ("nil got forty") makes it a name
      // in any case; other filler ("nil, umm, forty") is stepped over.
      const asNumber = numberAt(ws, i) !== null;
      const after = skipJoining(ws, i + 1);
      const markNext = markAt(ws, after.at);
      if (!asNumber || (!pending && !d.rollOrder) || (markNext && (pending || after.verb))) {
        name.push(ws[i]);
        heard.push(ws[i]);
        d = { ...d, redo: null };
        i++;
        continue;
      }
      if (!pending && d.rollOrder && markNext) {
        const m = readMark(ws, after.at, maxMarks, true, names)!;
        unclear(spoken(ws, i, m.end));
        reset();
        i = afterMark(ws, m.end, m.full);
        continue;
      }
    }

    const m = readMark(ws, i, maxMarks, d.rollOrder, names);
    if (m) {
      const said = [...heard, spoken(ws, i, m.end)].join(" ");
      // Who the mark is for: the child named; else the child whose mark was
      // just taken back; else, in roll order, the child at the place, if known.
      const target = pending ? null : (d.redo ?? (d.rollOrder && !d.held ? d.next : null));
      // "Twenty and three": the three can be the count of a part that a pause cuts off.
      const joined = partFrom(ws, lastEnd, true);
      const number = lastEnd === 0 ? whole : lastWhole;
      const before = number && joined.at === i && /^[1-9]$/.test(m.mark) ? { ...number, before: undefined, and: joined.and } : undefined;
      if (!pending && (target === null || target === NOT_KNOWN)) {
        unclear(said);
        if (before) lastWhole = { studentId: NOT_KNOWN, mark: m.mark, saved: null, asked: entries.at(-1), before };
      } else {
        const parsed = m.mark === "absent" || !m.whole ? null : parseMark(m.mark, maxMarks);
        const entry: SpokenEntry = {
          kind: "mark",
          heard: said,
          match: pending ? askIfSplit(matchChild({ words: name, rollNo }, children), rollSplit) : { kind: "one", studentId: target! },
          mark: m.mark,
          problem: !m.whole ? "not_whole" : parsed && !parsed.ok ? parsed.why : null,
          ...(!pending && d.redo === null ? { byRollOrder: true } : {}),
        };
        entries.push(entry);
        if (wouldSave(entry)) d = markSaved(d, children, entry.match.studentId);
        else d = { ...d, open: true, openChild: entry.match.kind === "one" ? entry.match.studentId : null, redo: null };
        // Nor is the place known when the words not read may hold the next child's mark.
        if (d.rollOrder && (entry.match.kind !== "one" || !m.whole)) d = { ...d, held: true };
        afterAMark = true;
        lastWhole =
          /^\d+$/.test(m.mark) && ws[i] !== "full"
            ? { studentId: entry.match.kind === "one" ? entry.match.studentId : NOT_KNOWN, mark: m.mark, saved: wouldSave(entry) ? d.saved.at(-1)! : null, asked: entry, before }
            : null;
      }
      lastEnd = m.end;
      reset();
      i = lastAfter = afterMark(ws, m.end, m.full);
      continue;
    }

    if (!FILLER.has(ws[i])) {
      name.push(ws[i]);
      d = { ...d, redo: null };
    }
    // "and" or "next" between two children belongs to neither.
    if (name.length > 0 || rollNo !== null) heard.push(ws[i]);
    i++;
  }

  // The words left over are read again in front of the next ones, so a "half" among them ("Harsh twenty, half pants" |
  // "Diya forty") must not find the 20 still waiting for its part, unless they are only the "point" of "point five".
  const leftover = name.length > 0 || rollNo !== null ? heard.join(" ") : "";
  // Only an "and" or an "a" that she stopped at hangs: not the one of "out of a hundred", nor of "and next".
  const rest = ws.slice(lastAfter);
  const hangs = nothingYet(rest) ? ["and", "a"].filter((w) => rest.includes(w)) : [];
  if (lastWhole) lastWhole = leftover && leftover !== "point" ? null : { ...lastWhole, hanging: hangs };
  return { entries, leftover, dictation: { ...d, lastWasMark: afterAMark, lastWhole } };
}
