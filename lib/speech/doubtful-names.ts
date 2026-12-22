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
import { nameKey, numberAt, words } from "./spoken-marks";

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
  /** The sentences the doubtful words stand in, and no others: all that is sent of what she said. */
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

/** Words that say which roll number, or that a child was absent: never a name. */
const NOT_NAMES = new Set(["roll", "role", "number", "absent", "marks", "mark", "full", "out", "half", "and", "the", "point"]);

/**
 * The name in what was heard for a mark that fits no child, without the mark or roll number said with it ("swavik
 * thirty six": swavik), so that neither is sent on; null when nothing in it can be a name ("roll sixty two forty").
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
  return kept.some((w) => /^\p{L}{3,}/u.test(w)) ? kept.join(" ") : null;
}

/** What one tap changes: these words of the box, to this part of the child's name as the school writes it. */
export type NameChange = { heard: string; written: string };

/**
 * The change for a doubtful word and the child it was meant for: the part of the child's name the word is nearest to
 * ("Prabhbar" and Prajwal Gowda: Prajwal). The word beside it goes with it when the two together are nearer ("Subha
 * Shree" and Subhashree Mohanty: both words become Subhashree), but never an everyday word, a Class number or a
 * grade, so "In Class VI Raaj" loses no word (#1607). Null when the word is not in the text.
 */
export function nameChange(text: string, word: string, child: string): NameChange | null {
  const ts = tokens(text);
  const at = ts.findIndex((t) => t.base === word);
  if (at < 0) return null;
  const runs = partsOf(child);
  const joins = (a: Token | undefined, b: Token | undefined, beside: Token | undefined) =>
    !!a && !!b && a.tail === "" && text.slice(a.end, b.start) === " " && beside!.base.length > 1 && capitalised(beside!.base) && !allCapitals(beside!.base) && !ordinary(beside!.base);
  const spans = [[at, at]];
  if (joins(ts[at - 1], ts[at], ts[at - 1])) spans.push([at - 1, at]);
  if (joins(ts[at], ts[at + 1], ts[at + 1])) spans.push([at, at + 1]);
  let best: (NameChange & { apart: number }) | null = null;
  for (const [from, to] of spans) {
    const heard = text.slice(ts[from!]!.start, ts[to!]!.start + ts[to!]!.base.length);
    for (const written of runs) {
      const d = apart(nameKey(heard), nameKey(written));
      if (!best || d < best.apart) best = { heard, written, apart: d };
    }
  }
  return best && best.heard !== best.written ? { heard: best.heard, written: best.written } : null;
}

const whole = (heard: string) => new RegExp(`(?<![\\p{L}\\p{M}])${heard.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{M}])`, "gu");

/** Whether the box still holds the words as heard: once she has changed them herself, the offer goes away. */
export function stillSays(box: string, heard: string): boolean {
  return whole(heard).test(box);
}

/** The box with the words changed to the child's name, wherever they stand, and nothing else touched. */
export function putName(box: string, change: NameChange): string {
  return box.replace(whole(change.heard), () => change.written);
}
