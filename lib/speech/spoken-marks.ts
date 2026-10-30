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
 * Preeti and Priti), and a near miss of one letter is accepted only on longer
 * names and only when exactly one child fits.
 *
 * Pure: no Supabase, no React.
 */

import { parseMark, type ParsedMark } from "@/lib/marks/sheet";

/** A row of the mark sheet, as `SheetRow` carries it. */
export type SheetChild = { studentId: string; name: string; rollNo: string | null };

/** Which child a spoken name points to. */
export type ChildMatch = { kind: "one"; studentId: string } | { kind: "several"; studentIds: string[] } | { kind: "none" };

type MarkProblem = Extract<ParsedMark, { ok: false }>["why"];

/** One thing the teacher said: a mark for a child, "undo", or words Rahat could not place. */
export type SpokenEntry =
  | {
      kind: "mark";
      /** The words as heard, for "Heard: aarav 42" beside the row. */
      heard: string;
      match: ChildMatch;
      /** What `saveMark` takes: a number as text ("42", "42.5") or "absent". */
      mark: string;
      /** Why the mark would be refused if typed; null when it would be saved. */
      problem: MarkProblem | null;
    }
  | { kind: "undo"; heard: string }
  | { kind: "unclear"; heard: string };

export type SpokenReading = {
  entries: SpokenEntry[];
  /**
   * A name still waiting for its mark at the end of the text ("... Harsh").
   * The speech service may finish a stretch of speech between a name and its
   * mark, so the screen puts this in front of the next stretch.
   */
  leftover: string;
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
const FILLER = new Set(["and", "a", "got", "gets", "has", "have", "scored", "scores", "is", "was", "marks", "mark", "next", "then", "um", "uh", "okay", "ok", "so", "now", "the"]);

function lookup(table: Record<string, number>, word: string | undefined): number | undefined {
  return word !== undefined && Object.hasOwn(table, word) ? table[word] : undefined;
}

/** The transcript as lower-case words, with decimal points kept and "42/50" read as "42 out of 50". */
function words(transcript: string): string[] {
  return transcript
    .toLowerCase()
    .replace(/(\d)\s*\/\s*(\d)/g, "$1 out of $2")
    .replace(/[-‐‑–—]/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}.\s]/gu, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** A decimal part as text ("5", "25") from "point five" or "point two five" or "point 25". */
function decimalsAt(ws: string[], i: number): { digits: string; end: number } | null {
  let j = i;
  let digits = "";
  while (j < ws.length) {
    const w = ws[j];
    const unit = lookup(UNITS, w);
    if (unit !== undefined) digits += String(unit);
    else if (/^\d+$/.test(w)) digits += w;
    else break;
    j++;
  }
  return digits === "" ? null : { digits, end: j };
}

/** A number spoken or written at position i: "42", "forty two", "forty-two and a half", "one hundred". */
function numberAt(ws: string[], i: number): { value: number; text: string; end: number } | null {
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

  // A fraction after the whole number. Written as text, so 42 and ".25" make
  // exactly "42.25" and the two-decimals rule sees what was said.
  let text = String(value);
  if (ws[j] === "and" && ws[j + 1] === "a" && ws[j + 2] === "half") return { value: value + 0.5, text: String(value + 0.5), end: j + 3 };
  if (ws[j] === "and" && ws[j + 1] === "half") return { value: value + 0.5, text: String(value + 0.5), end: j + 2 };
  if (ws[j] === "and" && ws[j + 1] === "a" && ws[j + 2] === "quarter") return { value: value + 0.25, text: String(value + 0.25), end: j + 3 };
  if (ws[j] === "point" && Number.isInteger(value)) {
    const decimals = decimalsAt(ws, j + 1);
    if (decimals) {
      text = `${value}.${decimals.digits}`;
      return { value: Number(text), text, end: decimals.end };
    }
  }
  return { value, text, end: j };
}

/** "undo", "undo that", "scratch that", "delete that", "cancel that": how many words it takes, or 0. */
function undoAt(ws: string[], i: number): number {
  if (ws[i] === "undo") return ws[i + 1] === "that" ? 2 : 1;
  if ((ws[i] === "scratch" || ws[i] === "delete" || ws[i] === "cancel") && ws[i + 1] === "that") return 2;
  return 0;
}

/** After a mark: "marks", "full marks", "out of 50", "upon 50", "by 50". Returns where the next child starts. */
function afterMark(ws: string[], i: number): number {
  let j = i;
  for (;;) {
    if (ws[j] === "marks" || ws[j] === "mark") {
      j++;
      continue;
    }
    if (ws[j] === "full" && ws[j + 1] === "marks") {
      j += 2;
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

function oneLetterApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length < NEAR_MISS_MIN_LENGTH || b.length < NEAR_MISS_MIN_LENGTH) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * How well the spoken name words fit a child's name: 0 when every word is one
 * of the child's (in any order, since registers often put the surname first),
 * 1 when one or more fit only as a near miss, null when they do not fit.
 */
function fit(spoken: string[], child: string[]): 0 | 1 | null {
  const used = new Set<number>();
  const left: string[] = [];
  for (const s of spoken) {
    const k = child.findIndex((c, idx) => !used.has(idx) && c === s);
    if (k >= 0) used.add(k);
    else left.push(s);
  }
  for (const s of left) {
    const k = child.findIndex((c, idx) => !used.has(idx) && oneLetterApart(c, s));
    if (k < 0) return null;
    used.add(k);
  }
  return left.length === 0 ? 0 : 1;
}

/** A roll number as written on the sheet, compared as a number when it is one ("07" is 7). */
function sameRoll(rollNo: string | null, spoken: number): boolean {
  if (rollNo === null) return false;
  const r = rollNo.trim();
  return /^\d+$/.test(r) ? Number(r) === spoken : r === String(spoken);
}

/** The child a spoken name (and perhaps roll number) points to, if exactly one. */
export function matchChild(spoken: { words: string[]; rollNo: number | null }, children: SheetChild[]): ChildMatch {
  const pool = spoken.rollNo === null ? children : children.filter((c) => sameRoll(c.rollNo, spoken.rollNo!));
  const keys = spoken.words.map(nameKey).filter(Boolean);
  const result = (found: SheetChild[]): ChildMatch =>
    found.length === 1 ? { kind: "one", studentId: found[0].studentId } : found.length > 1 ? { kind: "several", studentIds: found.map((c) => c.studentId) } : { kind: "none" };
  if (keys.length === 0) return spoken.rollNo === null ? { kind: "none" } : result(pool);

  const exact: SheetChild[] = [];
  const near: SheetChild[] = [];
  for (const c of pool) {
    const f = fit(keys, c.name.split(/\s+/).map(nameKey).filter(Boolean));
    if (f === 0) exact.push(c);
    else if (f === 1) near.push(c);
  }
  // A child whose name was said exactly always wins over a near miss, and a
  // near miss counts only when it is the only one: never a guess between two.
  if (exact.length > 0) return result(exact);
  return near.length === 1 ? result(near) : near.length > 1 ? { kind: "several", studentIds: near.map((c) => c.studentId) } : { kind: "none" };
}

/** The marks in a stretch of speech, each with the child it points to and whether it would be saved. */
export function readSpokenMarks(transcript: string, children: SheetChild[], maxMarks: number): SpokenReading {
  const ws = words(transcript);
  // A word that is a child's name is read as a name when a child is due, even
  // if it is also a number: Neel sounds like "nil".
  const nameWords = new Set(children.flatMap((c) => c.name.split(/\s+/).map(nameKey)).filter(Boolean));
  const entries: SpokenEntry[] = [];
  let name: string[] = [];
  let rollNo: number | null = null;
  let heard: string[] = [];
  const reset = () => {
    name = [];
    rollNo = null;
    heard = [];
  };

  let i = 0;
  while (i < ws.length) {
    const undo = undoAt(ws, i);
    if (undo > 0) {
      entries.push({ kind: "undo", heard: ws.slice(i, i + undo).join(" ") });
      reset();
      i += undo;
      continue;
    }

    // "Diya forty, no, Riya forty": a "no" straight after a mark takes it back.
    if ((ws[i] === "no" || ws[i] === "sorry") && name.length === 0 && rollNo === null && entries.at(-1)?.kind === "mark") {
      entries.push({ kind: "undo", heard: ws[i] });
      i++;
      continue;
    }

    if (ws[i] === "roll") {
      const at = ws[i + 1] === "number" || ws[i + 1] === "no" ? i + 2 : i + 1;
      const n = numberAt(ws, at);
      if (n && Number.isInteger(n.value)) {
        rollNo = n.value;
        heard.push(...ws.slice(i, n.end));
        i = n.end;
        continue;
      }
    }

    if (name.length === 0 && rollNo === null && !/^\d/.test(ws[i]) && nameWords.has(nameKey(ws[i]))) {
      name.push(ws[i]);
      heard.push(ws[i]);
      i++;
      continue;
    }

    const absent = ws[i] === "absent" || ws[i] === "absentee";
    const full = ws[i] === "full" && ws[i + 1] === "marks";
    const n = absent || full ? null : numberAt(ws, i);
    if (absent || full || n) {
      const end = absent ? i + 1 : full ? i + 2 : n!.end;
      const said = [...heard, ...ws.slice(i, end)].join(" ");
      if (name.length === 0 && rollNo === null) {
        entries.push({ kind: "unclear", heard: said });
      } else {
        const mark = absent ? "absent" : full ? String(maxMarks) : n!.text;
        const parsed = absent ? null : parseMark(mark, maxMarks);
        entries.push({
          kind: "mark",
          heard: said,
          match: matchChild({ words: name, rollNo }, children),
          mark,
          problem: parsed && !parsed.ok ? parsed.why : null,
        });
      }
      reset();
      i = full || absent ? end : afterMark(ws, end);
      continue;
    }

    if (!FILLER.has(ws[i])) name.push(ws[i]);
    // "and" or "next" between two children belongs to neither.
    if (name.length > 0 || rollNo !== null) heard.push(ws[i]);
    i++;
  }

  return { entries, leftover: name.length > 0 || rollNo !== null ? heard.join(" ") : "" };
}
