/**
 * A child's name spoken into a box (a remark, the note beside a mark) is
 * written the way the school writes it (#1550). The speech service writes a
 * name the way it heard it ("Aadya" for Aadhya, "Savik" for Souvik, "Shri
 * Harsha" for Sri Harsha, the voice trial of 22 December 2026), and the
 * owner asked Rahat to settle that from what it already knows (22 December
 * 2026): the children the teacher can already open on that page.
 *
 * Close to the marks reader's rule (./spoken-marks.ts): a heard name word is
 * rewritten only when exactly one name the page knows fits it, by the same
 * smoothing, and a smaller allowance for a slip, because a remark is free
 * text full of other capitalised words. A word that is a
 * child's name as it stands is kept, however close it is to another's (Riya
 * and Diya); a word that could be two children is left as heard, for the
 * teacher to fix, because the box is read before it is saved and a guess
 * would hide the doubt. Only capitalised words are looked at, so "harsh" or
 * "sing" in a sentence are never taken for Harsh or Singh; only a slip of
 * vowels and h's is taken (`softSlip`: "Aadya", "Savik"), never a whole
 * letter changed ("Sunday" is no Sundar, "Rohit" no Mohit); and a day, a
 * month, a language, a subject, a place or another everyday word listed in
 * ./everyday-words.ts is never a name ("Marathi" is no Maruti).
 *
 * Pure: no Supabase, no React.
 */

import { everydayWord } from "./everyday-words";
import { anotherName, couldBe, nameKey, softSlip } from "./spoken-marks";

export type Respelt = {
  /** The words, with each name the page knows written as the school writes it. */
  text: string;
  /** Each name written differently from how it was heard, in order. */
  changed: { heard: string; written: string }[];
};

type Known = { key: string; written: string };

/** A name word too short to tell from an ordinary word ("I", "Mr") is never looked at. */
const MIN_LETTERS = 3;

// A word: letters, with an apostrophe inside it (D'Souza) and an "'s" after it.
const WORD = /\p{L}[\p{L}\p{M}'’]*/gu;

type Token = { start: number; end: number; base: string; tail: string };

function tokens(text: string): Token[] {
  return [...text.matchAll(WORD)].map((m) => {
    const raw = m[0];
    const possessive = /['’]s$/.exec(raw);
    const base = possessive ? raw.slice(0, -2) : raw.replace(/['’]+$/, "");
    return { start: m.index!, end: m.index! + raw.length, base, tail: raw.slice(base.length) };
  });
}

/**
 * The names' words as the school writes them, and each two words of one name run together ("Sri Harsha", heard as
 * "Sriharsha"). A name is cut into words the way the spoken words are (`tokens`), at anything that is not a letter,
 * so "Mohd. Faiz", "S.Priya" and "Karthik.R" give Mohd and Faiz, S and Priya, Karthik and R; an initial is too
 * short to be looked at, and two words make one only when the school writes them a space apart and neither is an
 * initial: "Kabir R" would otherwise give a second way of writing Kabir, "Kabir R", which sounds the same, so a heard
 * "Kabeer" fitted two and stayed as heard, and the check on two heard words below lost its child (review of #1586).
 */
function knownWords(names: readonly string[]): { words: Known[]; asWritten: Set<string> } {
  const words = new Map<string, Known>();
  const asWritten = new Set<string>();
  for (const name of names) {
    const parts = tokens(name);
    parts.forEach((part, i) => {
      asWritten.add(part.base);
      words.set(part.base, { key: nameKey(part.base), written: part.base });
      const next = parts[i + 1];
      const pair = next && part.base.length > 1 && next.base.length > 1;
      if (pair && part.tail === "" && name.slice(part.end, next.start) === " ") {
        words.set(`${part.base} ${next.base}`, { key: nameKey(part.base + next.base), written: `${part.base} ${next.base}` });
      }
    });
  }
  return { words: [...words.values()].filter((w) => w.key.length >= MIN_LETTERS), asWritten };
}

/** The one way of writing the page's names that the heard word fits, or null when none or more than one does. */
function onlyFit(heard: string, known: Known[]): string | null {
  const key = nameKey(heard);
  if (key.length < MIN_LETTERS) return null;
  // The same sound (Kabeer and Kabir) wins over a near one.
  const same = known.filter((k) => k.key === key);
  // A word that is itself another name (Vijay, with a Vinay on the page) is never respelt into it (./different-names.ts).
  const fits = same.length > 0 ? same : known.filter((k) => couldBe(key, k.key) && !anotherName(key, k.key));
  const written = new Set(fits.map((k) => k.written));
  if (written.size !== 1) return null;
  // Taken only when the one near name differs by vowels and h's ("Aadya" for Aadhya, "Savik" for Souvik): a
  // whole letter changed is more often another word than a slip ("Sunday" is no Sundar, "Tamil" no Kamil). A word
  // near two names is left as heard even when only one of them is that near ("Adiya": Aadhya or Aditya).
  return same.length > 0 || fits.every((k) => softSlip(key, k.key)) ? [...written][0]! : null;
}

const capitalised = (word: string) => /^\p{Lu}/u.test(word);

/** The spoken words with each child's name written as the school writes it, where only one child fits. */
export function spellNamesAsTheSchoolDoes(words: string, names: readonly string[]): Respelt {
  const { words: known, asWritten } = knownWords(names);
  if (known.length === 0) return { text: words, changed: [] };
  const ts = tokens(words);
  const changed: Respelt["changed"] = [];
  let text = "";
  let at = 0;
  const put = (from: number, to: number, written: string, tail: string) => {
    text += words.slice(at, from) + written + tail;
    at = to;
  };
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]!;
    // Two words heard side by side are never joined into one name (the coordinator, 22 December 2026, after the review of
    // #1586: joining swallowed the teacher's word, "In Class VI Raaj" became Viraj; #1607 brings it back). When the
    // two together fit one child or more and either alone fits another name, both stay as heard, because a wrong child in
    // a remark is worse than a name left as heard: "Shri Harsha" beside a Harsh, "Om Prakaash" beside a Prakash and an
    // Om, or "San Geeta" beside a Gita names none of them. This is asked before a school's own word or an everyday word
    // is skipped, and across a hyphen or several spaces; only one- and two-letter everyday words ("As", "In") stay out.
    // The two together need only be a slip from the child's name, not a soft one: "Jai Laxmi" beside a Jayalakshmi and
    // a Lakshmi, "Jay Deep" beside a Jaideep and a Dip, also name none of them (review of #1586).
    const n = ts[i + 1];
    const short = (w: string) => w.length < 3 && everydayWord(w);
    if (
      n && capitalised(t.base) && capitalised(n.base) && t.base.length > 1 && n.base.length > 1 && t.tail === "" &&
      /^(\s+|-)$/.test(words.slice(t.end, n.start)) && !short(t.base) && !short(n.base)
    ) {
      const key = nameKey(t.base + n.base);
      const same = known.filter((k) => k.key === key);
      const pool = same.length > 0 ? same : known.filter((k) => couldBe(key, k.key));
      const theirs = pool.length > 0
        ? new Set(pool.flatMap((k) => k.written.split(" ")))
        : null;
      const another = (heard: string) =>
        !everydayWord(heard) && !asWritten.has(heard) &&
        (onlyFit(heard, known)?.split(" ").some((w) => !theirs!.has(w)) ?? false);
      if (theirs && (another(t.base) || another(n.base))) {
        i++;
        continue;
      }
    }
    // A day, a subject, a place or another everyday word is never a name, however close ("Sunday", "Marathi").
    if (!capitalised(t.base) || asWritten.has(t.base) || everydayWord(t.base)) continue;
    const one = onlyFit(t.base, known);
    if (one && one !== t.base) {
      changed.push({ heard: t.base, written: one });
      put(t.start, t.end, one, t.tail);
    }
  }
  return { text: text + words.slice(at), changed };
}
