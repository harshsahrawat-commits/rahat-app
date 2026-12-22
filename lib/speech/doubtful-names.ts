/**
 * Which of a teacher's spoken words may be a child's name that Rahat's own
 * rules could not place, and what one tap on the child she meant would write
 * (the owner, 22 December 2026: "this specific user, who it is, what they have
 * access to, and then figure out what they were trying to say").
 *
 * The rules come first and are instant: ./spoken-marks.ts on a mark sheet,
 * ./name-spelling.ts in a box. Only what they leave in doubt is put to a model
 * (./meant.ts), whose answer is an offer she taps, never a change by itself.
 * This file is the plain half of that, for the browser and the tests: which
 * words are in doubt, and what an accepted offer changes. It decides nothing
 * about who was meant.
 *
 * Pure: no Supabase, no React, no model.
 */

import { COMMON_WORDS } from "./common-words";
import { everydayWord } from "./everyday-words";
import { FILLER, nameKey, numberAt, words } from "./spoken-marks";

/** The most words of one piece asked about at once: a sentence about three classmates and one more. */
export const MAX_DOUBTFUL = 4;
/** A shorter word is more often an initial or "Mr" than a name. */
const MIN_LETTERS = 3;

const WORD = /\p{L}[\p{L}\p{M}'’]*/gu;

type Token = { start: number; end: number; base: string; tail: string };

function tokens(text: string): Token[] {
  return [...text.matchAll(WORD)].map((m) => {
    const possessive = /['’]s$/.exec(m[0]);
    const base = possessive ? m[0].slice(0, -2) : m[0].replace(/['’]+$/, "");
    return { start: m.index, end: m.index + m[0].length, base, tail: m[0].slice(base.length) };
  });
}

const capitalised = (word: string) => /^\p{Lu}/u.test(word);
/** "VI", "PTM", "UT": a Class number or a short form, never a name as the speech service writes one. */
const allCapitals = (word: string) => word.length > 1 && word === word.toUpperCase();
const ordinary = (word: string) => everydayWord(word) || COMMON_WORDS.has(word.toLowerCase());

export type Doubt = {
  /** The sentences the doubtful words stand in, and no others: all that is sent of what she said, less its numbers (`withoutNumbers`). */
  said: string;
  /** The words, as heard, in order. */
  words: string[];
};

/** How far two smoothed names are apart, from 0 (the same) to 1 (nothing alike). */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]! / Math.max(a.length, b.length, 1);
}

/** A name's parts as the school writes them, alone and side by side: "Sri Harsha Reddy" gives Sri, Sri Harsha, and so on. */
function partsOf(name: string): string[] {
  const parts = name.trim().split(/\s+/);
  return parts.flatMap((_, i) => parts.slice(i).map((_, n) => parts.slice(i, i + n + 1).join(" ")));
}

/**
 * Every sentence begins with a capital, so its first word says nothing by it ("Sitting in the front row"): that word
 * is in doubt only when it is written something like a name the page knows. A capital further in is a name of some kind.
 */
const SOMETHING_LIKE = 0.6;

function somethingLike(word: string, names: readonly string[]): boolean {
  const plain = (w: string) => w.toLowerCase().replace(/[^a-z]/g, "");
  return names.some((n) => partsOf(n).some((p) => Math.min(apart(nameKey(word), nameKey(p)), apart(plain(word), plain(p))) <= SOMETHING_LIKE));
}

/**
 * The capitalised words of a piece spoken into a box that may be a child's name written wrongly, after
 * `spellNamesAsTheSchoolDoes` has written the ones it is sure of; null when there are none. A word the page's names
 * hold as it stands is no doubt, nor an everyday word, nor the common words sentences begin with.
 */
export function doubtfulNames(text: string, known: readonly string[]): Doubt | null {
  const written = new Set(known.flatMap((n) => tokens(n).map((t) => t.base)));
  if (written.size === 0) return null;
  const found: string[] = [];
  const said: string[] = [];
  for (const sentence of text.split(/(?<=[.!?।])\s+/)) {
    const here = tokens(sentence)
      .filter(({ base: w }, i) => w.length >= MIN_LETTERS && capitalised(w) && !allCapitals(w) && !written.has(w) && !ordinary(w) && (i > 0 || somethingLike(w, known)))
      .map((t) => t.base);
    if (here.length === 0) continue;
    said.push(sentence.trim());
    for (const w of here) if (!found.includes(w)) found.push(w);
  }
  return found.length === 0 ? null : { said: said.join(" "), words: found.slice(0, MAX_DOUBTFUL) };
}

/** Words said with a mark or a roll number, never a piece of a name. */
const NOT_NAMES = new Set(["roll", "role", "number", "absent", "absentee", "marks", "mark", "full", "out", "half", "and", "the", "point", "got", "gets", "has", "have", "scored", "scores"]);

/**
 * The name in what was heard for a mark that fits no child, without the mark or roll number said with it ("swavik
 * thirty six": swavik), so that neither is sent on; null when nothing in it can be a name ("roll sixty two forty",
 * "roll 62 okay 40"). A small word beside a name stays, for it can be a piece of it ("abby now" for Abhinav).
 */
export function nameHeard(heard: string): string | null {
  const ws = words(heard);
  const kept: string[] = [];
  for (let i = 0; i < ws.length; ) {
    const number = numberAt(ws, i);
    if (number) {
      i = number.end;
      continue;
    }
    if (!/\d/.test(ws[i]!) && /\p{L}/u.test(ws[i]!) && !NOT_NAMES.has(ws[i]!)) kept.push(ws[i]!);
    i += 1;
  }
  return kept.some((w) => /^\p{L}{3,}/u.test(w) && !FILLER.has(w)) ? kept.join(" ") : null;
}

/** A word or a number of what she said, "28.5" whole. */
const SAID = /\p{N}+(?:[.,]\p{N}+)*|\p{L}[\p{L}\p{M}'’]*/gu;

/**
 * What she said with every number as "…", so that a mark said beside a name in a note or a remark ("Rohaan got 36",
 * "thirty-six and a half", "full marks") goes to no model. Every number, because nothing here can tell a mark from
 * another one. `keep` are the doubtful words: "Nil", heard for Neel, is a name there.
 */
export function withoutNumbers(said: string, keep: readonly string[]): string {
  const ts = [...said.matchAll(SAID)].map((m) => ({ start: m.index, end: m.index + m[0].length, word: m[0] }));
  const names = new Set(keep.flatMap((k) => tokens(k).map((t) => t.base)));
  const ws = ts.map((t) => (tokens(t.word).some((n) => names.has(n.base)) ? "" : t.word.toLowerCase()));
  let left = "";
  let at = 0;
  for (let i = 0; i < ws.length; ) {
    const end = numberAt(ws, i)?.end ?? (ws[i] === "full" && ws[i + 1] === "marks" ? i + 2 : /\p{N}/u.test(ws[i]!) ? i + 1 : i);
    if (end > i) {
      left += `${said.slice(at, ts[i]!.start)}…`;
      at = ts[end - 1]!.end;
    }
    i = Math.max(end, i + 1);
  }
  return left + said.slice(at);
}

/** What one tap changes: these words of the box, to this part of the child's name as the school writes it, for the doubtful word it was asked about. */
export type NameChange = { heard: string; written: string; word: string; child: string };

/** The most words one name is heard as: "Lal Rin Pui" for Lalrinpuii. */
const MAX_PIECES = 3;
/** A word written small is a piece of the name ("Meena akshi"), not the verb after it, only when the word alone is this far from the name and the two together this near. */
const FAR_ALONE = 0.3;
const CLOSE_TOGETHER = 0.25;

type Place = { heard: string; written: string; from: number; to: number };

/** The change where the doubtful word stands at `at`; null when half of a name would be left standing there. */
function changeAt(text: string, ts: Token[], at: number, child: string): Place | null {
  const word = ts[at]!.base;
  const runs = partsOf(child);
  const between = (k: number) => (ts[k] && ts[k + 1] ? text.slice(ts[k]!.start + ts[k]!.base.length, ts[k + 1]!.start) : null);
  const maybeName = (t: Token) => t.base.length > 1 && !allCapitals(t.base) && !ordinary(t.base);
  const alone = Math.min(...runs.map((r) => apart(nameKey(word), nameKey(r))));
  let best: (Place & { apart: number }) | null = null;
  // The word alone first, so that more words go only when they are nearer.
  for (let size = 1; size <= MAX_PIECES; size++) {
    for (let from = Math.max(0, at - size + 1); from <= at && from + size <= ts.length; from++) {
      const to = from + size - 1;
      const gaps = ts.slice(from, to).map((_, n) => between(from + n));
      const beside = ts.slice(from, to + 1).filter((_, n) => from + n !== at);
      if (!gaps.every((g) => g === " " || g === "-") || !beside.every(maybeName)) continue;
      const small = beside.some((t) => !capitalised(t.base)) && gaps.includes(" ");
      const heard = text.slice(ts[from]!.start, ts[to]!.start + ts[to]!.base.length);
      for (const written of runs) {
        const d = apart(nameKey(heard), nameKey(written));
        if (small && (alone < FAR_ALONE || d > CLOSE_TOGETHER || written.includes(" "))) continue;
        if (!best || d < best.apart) best = { heard, written, apart: d, from, to };
      }
    }
  }
  if (!best || best.heard === best.written) return null;
  // Another capitalised name word beside it that is not the child's own: half of this name, or somebody else's ("Raj
  // Kumar" when Rajan Verma was meant). The first word of a sentence has its capital from there ("Watching Swavik").
  const own = new Set(tokens(child).map((t) => t.base));
  const starts = (k: number) => k === 0 || /[.!?।]\s*$/.test(text.slice(ts[k - 1]!.end, ts[k]!.start));
  const half = (gap: number, k: number) => {
    const t = ts[k];
    if (!t || !capitalised(t.base) || !maybeName(t)) return false;
    return between(gap) === "-" || (between(gap) === " " && !own.has(t.base) && !(k < best.from && starts(k)));
  };
  return half(best.from - 1, best.from - 1) || half(best.to, best.to + 1) ? null : best;
}

/** Every place the doubtful word stands in the text, with the change there. */
function changesIn(text: string, word: string, child: string): { ts: Token[]; places: Place[] } {
  const ts = tokens(text);
  return { ts, places: ts.flatMap((t, at) => (t.base === word ? (changeAt(text, ts, at, child) ?? []) : [])) };
}

/**
 * The change for a doubtful word and the child it was meant for: the part of the child's name the word is nearest to
 * ("Prabhbar" and Prajwal Gowda: Prajwal). The words beside it go with it when together they are nearer ("Subha Shree"
 * or "Subha-Shree" and Subhashree Mohanty: both words become Subhashree), but never an everyday word, a Class number
 * or a grade, so "In Class VI Raaj" loses no word (#1607). It is the change at the first place the word stands where
 * one can be made; null when there is none.
 */
export function nameChange(text: string, word: string, child: string): NameChange | null {
  const first = changesIn(text, word, child).places[0];
  return first ? { heard: first.heard, written: first.written, word, child } : null;
}

/**
 * The box with the words changed to the child's name, and nothing else touched: at every place where the change comes
 * out the same, and no other. In "Subha sang. Subha Shree danced." the tap for "Subha" leaves "Subha Shree", which is
 * then asked about by itself, so half of a name is never left beside the right one.
 */
export function putName(box: string, change: NameChange): string {
  const { ts, places } = changesIn(box, change.word, change.child);
  let left = "";
  let at = 0;
  for (const p of places) {
    const start = ts[p.from]!.start;
    if (p.heard !== change.heard || p.written !== change.written || start < at) continue;
    left += box.slice(at, start) + change.written;
    at = ts[p.to]!.start + ts[p.to]!.base.length;
  }
  return left + box.slice(at);
}
