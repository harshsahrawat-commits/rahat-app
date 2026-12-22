/**
 * Children's names as the speech service may spell them, for the Rahat bar
 * (#1536): Sarvam wrote Kabir as "Kabeer" in the Mac check of 15 November
 * 2026, and the bar's register card and its search for a child compared
 * names only as written, while marks dictation already took the two as one
 * name. These use marks dictation's own smoothing (`nameKey` in
 * ./spoken-marks: "ee" as i, "oo" as u, "ksh" as x, "ph" as f, "th" as t, w
 * as v, doubled letters single), so a name said to the bar is found as a name
 * said to a mark sheet is. Two children whose names sound the same are both
 * found, so Rahat asks which, never chooses.
 */

import { nameKey } from "./spoken-marks";

/** A name's words as they sound ("Kabeer Test" is kabir and test), or null when a word has letters the smoothing cannot read, such as Devanagari, so the name is compared only as written. */
export function soundWords(name: string): string[] | null {
  const words = name.normalize("NFC").split(/[\s\-‐‑–—]+/).filter(Boolean);
  const keys = words.map(nameKey);
  return keys.length === 0 || keys.some((k) => k === "") ? null : keys;
}

/** Whether every word asked sounds like a different one of the name's words, in any order: "Kabeer" and "Test Kabeer" sound like Kabir Test. */
export function soundsLike(asked: string, name: string): boolean {
  const said = soundWords(asked);
  const has = soundWords(name);
  if (said === null || has === null) return false;
  const left = [...has];
  for (const word of said) {
    const at = left.indexOf(word);
    if (at < 0) return false;
    left.splice(at, 1);
  }
  return true;
}

// The spellings each sound of a smoothed word may have been written with.
const WRITTEN: Record<string, string> = { i: "[ie]+", u: "[uo]+", x: "(x|ksh)+", f: "(f|ph)+", t: "(t|th)+", v: "[vw]+" };

/**
 * A regular expression, for PostgreSQL's case-insensitive `~*` (and
 * JavaScript's with the i flag), that a name holding a word with this
 * smoothed sound matches: every spelling the smoothing turns into it, as a
 * whole word, with an apostrophe or a full stop allowed between letters
 * ("D'Souza"). It is wider than the smoothing, which then decides
 * (`soundsLike`), so it narrows the rows read and never loses a spelling.
 */
export function soundPattern(key: string): string {
  const letters = [...key].map((c) => WRITTEN[c] ?? `${c}+`);
  return `(^|[^a-zA-Z])${letters.join("['’.]?")}([^a-zA-Z]|$)`;
}
