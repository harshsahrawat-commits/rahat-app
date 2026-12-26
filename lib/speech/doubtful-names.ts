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

import { ALSO_NAMES, COMMON_WORDS, MORE_COMMON_WORDS } from "./common-words";
import { ASKS, DOERS, DOES, EVENTS, HOW_OFTEN, canMeet, everydayPiece, pieceBeforeSurname, isVerb, type Piece } from "./everyday-piece";
import { aTown, everydayWord, namesakeOfATown } from "./everyday-words";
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
/** "Nine", "thirty", and "thirtysix" run together. */
const isNumber = (word: string) => numberAt([word], 0) !== null || Array.from(word).some((_, i) => i > 0 && numberAt([word.slice(0, i), word.slice(i)], 0)?.end === 2);
/** A word that is never a piece of a misheard name, however it sounds: "meet" in "We will meet Ali", with Mitali meant. */
const ownWord = (word: string) => everydayWord(word) || COMMON_WORDS.has(word.toLowerCase()) || isNumber(word.toLowerCase());
/** An everyday word is never a name in doubt, nor is a number: "Nine out of ten for Rohaan" asks about no Neel. */
const ordinary = (word: string) => ownWord(word) || MORE_COMMON_WORDS.has(word.toLowerCase());
/** "Shifted", "Pushing", "Musically": English by the ending, and no Indian name's ("Ahmed", "Javed", "Ganguly" and "Paidipally" end otherwise). */
const ENGLISH = /^(?!.*pally$)\p{L}{2,}(?:[cdgkpst]ed|\p{L}ing|(?:al|ent|ant|ate|ab|ib|ed|ing|ful|ive|ous|ic)ly)$/iu;
/** Beside a name such a word is one of its own ("Watching Swavik", "Annual Day Swavik"), but not one people are called too ("Bharat Kumar"). */
const noName = (word: string) => (ordinary(word) || ENGLISH.test(word)) && !ALSO_NAMES.has(word.toLowerCase());

export type Doubt = {
  /** The sentences the doubtful words stand in, and no others: all that is sent of what she said, less the marks in them (`withoutMarks`). */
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

/** The same, counted in letters. */
const letters = (a: string, b: string) => Math.round(apart(a, b) * Math.max(a.length, b.length));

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

/** An everyday word that one of the page's names is all but written as: "Monsoon" with a Mansoor in the Section. */
function nearlyAName(word: string, names: readonly string[]): boolean {
  const w = word.toLowerCase();
  if (w.length < 6 || ownWord(w)) return false;
  return names.some((n) => tokens(n).some((t) => t.base[0]?.toLowerCase() === w[0] && apart(w, t.base.toLowerCase()) < FAR_ALONE));
}

/**
 * The capitalised words of a piece spoken into a box that may be a child's name written wrongly, after
 * `spellNamesAsTheSchoolDoes` has written the ones it is sure of; null when there are none. A word the page's names
 * hold as it stands is no doubt, nor an everyday word, nor the common words sentences begin with (`nearlyAName` but one).
 */
export function doubtfulNames(text: string, known: readonly string[]): Doubt | null {
  const written = new Set(known.flatMap((n) => tokens(n).map((t) => t.base)));
  if (written.size === 0) return null;
  const found: string[] = [];
  const said: string[] = [];
  for (const sentence of text.split(/(?<=[.!?।])\s+/)) {
    const here = tokens(sentence)
      .filter(({ base: w }, i) => w.length >= MIN_LETTERS && capitalised(w) && !allCapitals(w) && !written.has(w) && (!ordinary(w) || nearlyAName(w, known)) && (i > 0 || somethingLike(w, known)))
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

/** What stands after an "A" that begins a sentence where it is the grade, with `NEVER_AFTER_AN_A`: "A plus", "A went to Rohaan". */
const AFTER_A_GRADE = new Set(["grade", "plus", "minus", "star", "went", "goes", "given"]);
/** What no small "a" stands before, so that one there is the grade: "got a in Maths", "Rohaan a today". */
const NEVER_AFTER_AN_A = new Set(
  ("for in and or but to from again on at by with of is was the this today yesterday tomorrow now because since when though although too also overall which " +
    "as both every each grades he she they we it his her their our my if unless until till during despite without throughout already instead made makes").split(" "),
);
/** Nor before a time that was: "his a last term", "Rohaan managed a last Monday". */
const LAST_TERM = /^(?:last|next) (?:term|year|month|week|night|semester|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?!\p{L})/u;
/** And what may stand after an "a" elsewhere, but not after "got", "gave Rohaan" and the like: "got a so he smiled", "got a after the retest". */
const AFTER_A_GOT =
  /^(?:grade|so|twice|thrice|once|after|before|all|here|there|then|even|only|like|not|easily|finally|straight away|thanks to|most of|i|you|(?:last|next) (?:time|test|exam)|(?:first|second|third|fourth) time|[\p{L}\p{N}]+ times)(?!\p{L})/u;

/**
 * What she said with every number and grade letter as "…", so that a mark said beside a name in a note or a remark
 * ("Rohaan got 36", "Thirty-six and a half for Rohaan", "full marks", "an A") goes to no model. Every number, because
 * nothing here can tell a mark from another one, and with no exception for a word in doubt: a number is never in doubt
 * (`ordinary`). Numbers are known in figures and in English words, as on the mark sheet.
 */
export function withoutMarks(said: string): string {
  const ts = [...said.matchAll(SAID)].map((m) => ({ start: m.index, end: m.index + m[0].length, word: m[0] }));
  const ws = ts.map((t) => t.word.toLowerCase());
  // A capital letter by itself is a grade, also as "A's" or "Bs", but for "I", an "As" that begins a sentence, and an
  // "A" that does ("A quiet child") unless the next word shows it to be the grade ("A in Maths", "As and Bs").
  const grade = (i: number) => {
    const letter = /^(\p{Lu})(?:['’]s)?$|^([A-HOS])s$/u.exec(ts[i]!.word);
    if (!letter || letter[1] === "I") return false;
    const first = /(?:^|[.!?।:\n])\s*$/.test(said.slice(0, ts[i]!.start)) && /^ \p{L}/u.test(said.slice(ts[i]!.end));
    if (!first || !/^As?$/.test(ts[i]!.word)) return true;
    return ts[i]!.word === "A" ? AFTER_A_GRADE.has(ws[i + 1]!) || NEVER_AFTER_AN_A.has(ws[i + 1]!) : /^(?:in|and)$/.test(ws[i + 1]!);
  };
  // Small letters: "got a c" (but not "e-learning" and "e.g."), "two b's", and an "a" that is the grade: "got an a", any
  // before a word that no "a" stands before ("got a in Maths", "Rohaan a today", "a or b", but "came to a in the end"),
  // "got a plus", "gave Rohaan a plus", "Her grade is a minus" (but not "a plus point", nor "It is a plus for Rohaan"),
  // "got a last term", "straight a grades", and any with no word straight after it ("Her grade is a.", "a
  // straight-a-student", but not "now-a-days").
  const small = (i: number) => {
    const { word, start, end } = ts[i]!;
    if (/^[a-fo]['’]s$/.test(word)) return true;
    if (/^[b-fo]$/.test(word)) return !/\p{L}[.-]$/u.test(said.slice(0, start)) && !/^[.-]\p{L}/u.test(said.slice(end));
    if (word !== "a" || (/now-$/i.test(said.slice(0, start)) && /^-day/i.test(said.slice(end)))) return false;
    const [before, earlier, next] = [ws[i - 1] ?? "", ws[i - 2] ?? "", ws[i + 1] ?? ""];
    if (/^(?:an|the|his|their|our|my|straight)$/.test(before) || !/^[^\S\n]+["“‘'(]*[\p{L}\p{N}]/u.test(said.slice(end))) return true;
    const rest = said.slice(end).toLowerCase();
    // "a to-do list", "a so-so day" and "a IT teacher".
    if (/^[^\S\n]+(?:to-do|so-so)(?!\p{L})/u.test(rest) || ts[i + 1]?.word === "IT") return false;
    const got = /^(?:got|gets?|scored|secured|received|earned|grade)$/.test(before);
    if (NEVER_AFTER_AN_A.has(next)) return !(before === "to" && /^(?:came|comes?)$/.test(earlier) && /^\s+in the end/.test(rest));
    if (before === "her" && next === "back") return true;
    if (LAST_TERM.test(rest.trimStart())) return true;
    if (next === "while") return got;
    const isGrade = /^(?:is|was|are|were)$/.test(before) && /^(?:grade|mark|result)s?$/.test(earlier);
    if (/^(?:plus|minus)$/.test(next)) {
      // "It is also a plus for Rohaan." Any other in doubt goes: "wrote a plus" may be a grade on his card.
      const said = /^(?:also|always|really)$/.test(before) ? earlier : before;
      const praise = /^(?:is|was|are|were|be|been|being|as|became|become|it['’]s|that['’]s|he['’]s|she['’]s)$/.test(said) && !isGrade;
      const student = /^[^\S\n]+\p{L}+[^\S\n]+(?:student|child|grade)(?!\p{L})/u.test(rest);
      return (!praise || student) && !/^[^\S\n]+\p{L}+[^\S\n]+(?:points?|signs?|side)(?!\p{L})/u.test(rest);
    }
    const rose = before === "to" && /^(?:[a-fo]|improved|dropped|slipped|moved|rose|jumped|went|up|down)$/.test(earlier);
    const given = /^(?:given|awarded)$/.test(before) || (next === "grade" && /^(?:has|had|have)$/.test(before)) || [earlier, ws[i - 3]].some((w) => /^(?:gave|gives?|giving|given|awarded)$/.test(w ?? ""));
    return (got || isGrade || rose || given) && AFTER_A_GOT.test(rest.trimStart());
  };
  // "XII marks", "XII out of XX", and not "Class XII" nor "I mark".
  const roman = (i: number) =>
    /^[IVXLC]+$/.test(ts[i]!.word) && ts[i]!.word !== "I" && (/^(?:marks?|points?|out)$/.test(ws[i + 1] ?? "") || (ws[i - 1] === "of" && ws[i - 2] === "out"));
  const endAt = (i: number) => {
    const number = numberAt(ws, i);
    if (number) return number.end;
    if (/^(?:full|half)$/.test(ws[i]!) && /^(?:mark|score|point)s?$/.test(ws[i + 1] ?? "")) return i + 2;
    if (/^(?:dozens?|centum)$/.test(ws[i]!)) return i + 1;
    if (ws[i] === "cent" && ws[i + 1] === "percent") return i + 2;
    if (ws[i] === "cent" && ws[i + 1] === "per" && ws[i + 2] === "cent") return i + 3;
    return /\p{N}/u.test(ws[i]!) || isNumber(ws[i]!) || grade(i) || small(i) || roman(i) ? i + 1 : i;
  };
  let left = "";
  let at = 0;
  for (let i = 0; i < ws.length; ) {
    const end = endAt(i);
    if (end > i) {
      const between = said.slice(at, ts[i]!.start);
      left += between === "" && left !== "" ? "" : `${between}…`;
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
/** One of the commonest words is a piece only when the two together are this near: "Hi Tisha" for Hitesh. */
const EVERYDAY_TOGETHER = 1 / 3;
/** What a thing's name of two words begins with: "At Roll Call", "At Spelling Bee". */
const FIRST_OF_TWO = new Set([...EVENTS, ..."roll spelling world talent story quiz flag folk premier asia drawing singing prize street stage".split(" ")]);
/** Of these, the subjects, which stand alone as well: "In Maths Call Yan helped" is Kalyan. */
const STANDS_ALONE = /^(?:maths|mathematics|science|hindi|sanskrit|music|dance|yoga|library)$/;
/** What a park or a zoo is called with, besides these: "Theme Park", "Children's Zoo". "At Assembly Zoo Bin cried" is Jubin. */
const KIND_OF_PARK = /^(?:national|state|children|theme|nature|play|technology|business|food|family|freedom|garden|wildlife|community|petting|solar|traffic)$/;
/** Whether two words with a capital may be one thing: "Roll Call" and "Swimming Cup", and not "In Sports Call Yan won". */
const firstOfTwo = (first: string, second: string, before: string) =>
  second === "call"
    ? /^(?:roll|phone|video|parents?|conference)$/.test(first) || (/^(?:on|during)$/.test(before) && /^(?:group|class|school|office|home|family)$/.test(first))
    : (/^(?:zoo|park)$/.test(second) && KIND_OF_PARK.test(first)) || (second !== "zoo" && FIRST_OF_TWO.has(first) && !STANDS_ALONE.test(first));
/** Places a class goes to that are on no list of everyday words, because half of a name may be heard as one: "Shop Alini" for Shalini. */
const A_PLACE = new Set("city mall shop store market bank beach river lake hill valley island tower port hotel fort mandir masjid campus ride".split(" "));
/** What is named after a town or a person: "Delhi Zoo", "Lodhi Park". */
const hasAName = (word: string) => A_PLACE.has(word) || /^(?:zoo|park|cup)$/.test(word);
/** What stands before a place, and before no person who does something: "At Phoenix Mall Swavik ran", but "We saw Raj Hill Kumar today" is one name. */
const NO_PERSON = /^(?:the|at|in|inside|outside)$/;
/** What a school's meet is called by, before a "Meet" that is no child: "the Zonal Meet". */
const KIND_OF_MEET = new Set("zonal district state regional national cluster divisional block taluka interschool interhouse athletic athletics swimming annual".split(" "));
/** These come before a child called Meet as well: "The junior Meet Kumar", "In Maths Meet Kumar did well". The event is "at the Junior Meet". */
const CHILD_MEET = /^(?:junior|senior|house|school|teacher|parent|grandparent|founder|maths|mathematics|science|hindi|sanskrit|music|dance|yoga|library)$/;
/** These begin a school's own name as well: "At National School Meet Kumar is loved". */
const NAMES_A_SCHOOL = /^(?:national|state|district|regional)$/;
/** Whether a "Meet" is the event, by the three words before it, the nearest first, and whether the nearest has a capital. */
const aMeet = (kind: string, before: string, first: string, capital: boolean) => {
  if (/^(?:father|mother)$/.test(kind)) return false;
  if (!CHILD_MEET.test(kind)) return EVENTS.has(kind) || (before === "the" && KIND_OF_MEET.has(kind));
  if (kind === "school" && NAMES_A_SCHOOL.test(before) && first !== "the") return false;
  if (before === "inter" || KIND_OF_MEET.has(before) || (kind === "teacher" && /^parents?$/.test(before))) return true;
  const when = /^(?:at|in|on|during|before|after)$/.test(first);
  if (before === "the") return when;
  // "At School Meet Swavik won" and "At our School Meet Swavik won", and not "At our school Meet Kumar did well", "At Maths
  // Meet Kumar did well", "At his House Meet Kumar won", "In our School Meet Kumar is the tallest", "At Modern School Meet
  // Kumar is loved" nor "During our Maths Meet Kumar slept".
  if (!capital || /^(?:junior|senior|house)$/.test(kind)) return false;
  return before === "at" ? !STANDS_ALONE.test(kind) : (STANDS_ALONE.test(kind) ? first === "at" : when && first !== "in") && /^(?:our|my|his|her|their|this|that|last|every|each|a)$/.test(before);
};
/** A number that is no date's: "In Class 8 May Hesh sang". */
const A_NUMBER_OF = /(?:^|[^\p{L}])(?:class|std|standard|grade|section|group|team|house|test|exam|paper|term|unit|round|level|period|chapter|lesson|page|roll|number|no\.?)[^\S\n]+\p{N}{1,2}[^\S\n]+$/iu;
/** Said to somebody, with their name after it: "Well done, Call Yan". */
const PRAISE = /(?:^|[^\p{L}])(?:well done|good (?:job|work)|great (?:job|work)|bravo|congratulations|congrats|thank you|thanks|happy birthday|get well soon|sorry),[^\S\n]+$/iu;
/** Said to somebody, or about when: "Note for Aarav, Call Yan and Zoya" and "If you see Aarav, Call Yan and Zoya" ask for a call, and list nobody. */
const SAID_TO = /(?:^|[.!?।:\n]["”’')]*[^\S\n]*)["“‘'(]?(?:notes?|reminder|message|request|dear|hi|hello|hey|please|if|when|once|unless)(?!\p{L})[^.!?।:\n]*$/iu;
/** What is asked for with the call: "Aarav, Call Yan and ask for the form", "Aarav, Call Yan, tell him". */
const AND_ASK =
  /^(?:,|[^\S\n]+and(?!\p{L})|,[^\S\n]+and(?!\p{L}))[^\S\n]+(?:(?:then|also|\p{L}+ly)[^\S\n]+)?(?:ask|tell|say|remind|inform|check|find|give|send|get|take|let|make|see|show|speak|talk|discuss|share|collect|confirm|explain|request|thank|wish|invite|bring|write|note|fix|help|please|leave|arrange|schedule|reschedule|wait|remember|report|update|have|fill|set|book|plan|prepare|follow|meet|visit|come|go|keep|submit|finish|complete|pick|fetch|ensure|contact|consult|message|email|text|reply|offer|praise|congratulate|warn|assure|advise|counsel|apologise|record|mark)(?!\p{L})/u;
/** What stands before the first word of a sentence, a line, what follows a colon, or what somebody says (and not `We praised "Sat Vik"`). */
const BEGINS = /(?:^|[.!?।:\n])[\s"“‘'(]*(?:(?:[-–—•*]|\p{N}{1,2}\))\s+)?$|(?:^|[,(]\s*|(?:^|\s)(?:said|says|asked|shouted|wrote|replied)\s+)["“]$/iu;

/** Words that stand between a helper and the child: "Will little Jas meet Kaur?", "Did Aarav, Zoya and Jas meet Kaur?" */
const BESIDE_A_CHILD = /^(?:and|or|the|our|my|your|his|her|their|this|that|little|young|new|friend|classmate|brother|sister|cousin)$/;
/** Where a teacher has somebody: "We had Jasmeet Kaur in class last year". */
const IN_CLASS = /^[^\S\n]+(?:in[^\S\n]+(?:(?:our|my|this|the)[^\S\n]+)?(?:class|school|section|team|group)|with[^\S\n]+us|as)(?!\p{L})/iu;
/** Before a word of the teacher's own in small letters: "our tree", "every city". */
const BEFORE_A_WORD = /^(?:the|an?|his|her|our|their|my|your|this|that|every|each)$/;
/** Before a thing and never before a person: "on the Monsoon", "In Monsoon". */
const A_THING = /(?:^|[^\p{L}])(?:the|an?|this|that|every|each|last|next|in|during|on|at)[^\S\n]+$/iu;

/** A name as it sounds with an English word in it: "Call" and "Cup" begin Kalyan and Kapil, and "Zoo" begins Jubin. */
const sound = (word: string) => nameKey(word).replace(/c(?!h)|q/g, "k").replace(/z/g, "j").replace(/(.)\1+/g, "$1");

/** Before an everyday word that is a word of the teacher's own: "We put Tel first", "At the party Ban sang". */
const THE_OR_DOER = /^(?:the|an?|i|we|he|she|they|it|who|will)$/;

type Place = { heard: string; written: string; from: number; to: number };

/** What a Section's letter or a grade is said after: "Section B", "Group C", "an A". */
const LETTER_AFTER = new Set(["section", "sec", "class", "std", "standard", "grade", "group", "team", "set", "batch", "house", "block", "wing", "part", "option", "level", "a", "an"]);
/** Whether the word at `n`, after a name, says what somebody does: "Swavik sang", "Swavik organised two games". */
const does = (ts: Token[], n: number) => ts[n] !== undefined && isVerb(ts[n].base.toLowerCase(), "the");
const isAName = (ts: Token[], n: number) => ts[n] !== undefined && capitalised(ts[n].base) && !noName(ts[n].base);
/** Whether somebody does something from `n` on, with who else does it said first: "… and Zoya sang". */
const theyDo = (text: string, ts: Token[], n: number) => {
  let k = n;
  while (ts[k] && (ts[k]!.base === "and" || isAName(ts, k)) && ts[k + 1] && /^,? $/.test(text.slice(ts[k]!.end, ts[k + 1]!.start))) k++;
  return does(ts, k);
};

/** A Class or a stream as it is written in capitals: "VI", "LKG", "MPC". One letter is a Class only after the word: "Class V B", and not "V S Kumar". */
const CLASS_NUMBER = /^(?:[IVX]{2,}|[JLNSU]?KG|NUR|N(?:URSERY|ursery)|P(?:REP|rep)|PP|MPC|B[Ii]?PC|[CHM]EC|PC[MB]|PCM[BC])$/;
/** A stream that is a subject as well: a Section stands after it only with its Class before it ("XI Science B"). */
const STREAM = /^(?:science|commerce|arts|humanities)$/;
const CLASS_WORD = /^(?:class|std|standard|grade)$/i;

/** After a name these go on with the sentence it stands in, and begin nothing of their own: "We got B. Kumar here". */
const AFTER_A_PERSON = new Set("to for as from and or with at on in by of up down back out over here there today yesterday tomorrow the a an who whose whom which".split(" "));
/** These begin a part of the sentence with a verb of its own: "He got B. Kumar's seat because he was late". */
const NEW_PART = /^(?:because|when|while|since|so|but|if|unless|before|after|until|till|though|although|where|who|which|that|than|once)$/;
/** Things and what is said of them, after an owner, that are verbs elsewhere: "Kumar's chess set", "Kumar's old used books". */
const OWNED = /^(?:set|sets|bats|used|felt|cut|lost|left)$/;
/** Done to a thing, not by it: "Kumar's notebook signed", "Kumar's bag sent home". */
const DONE_TO_A_THING = /ed$|^(?:sent|brought|made|found|hung|kept|put|built|read)$/;
/** Of these, what a thing does by itself: "Swavik's marks improved". A seat is changed by somebody, and may change. */
const BY_ITSELF =
  /^(?:improved|dropped|slipped|increased|decreased|declined|developed|progressed|recovered|suffered|worked|stopped|started|ended|finished|happened|arrived|looked|seemed|sounded|appeared|remained|needed|lacked|lasted|failed|showed|helped|deserved|reached|scored|visited|joined|played|performed|danced|cheered|smiled|laughed|cried|tried|turned|settled|landed|stayed|faded|worsened|weakened|wandered|drifted|doubled|soared|jumped)$/;
/** Somebody of the owner's, who does things: "Swavik's mother signed the form". */
const SOMEBODY_OF = /^(?:mother|father|mom|mum|dad|mummy|papa|parents?|brothers?|sisters?|uncle|aunt|aunty|grand\p{L}+|cousins?|friends?|family|teacher|coach|partner|classmates?|neighbour|guardian|driver|group|team|class)$/u;
/** Whom it is done to, after a verb: "Swavik's project made us proud", "Swavik's story touched the class", and not "Kumar's form signed the next day". */
const WHOM_IT_DID = /^(?:(?:well|nicely|beautifully)$|(?:us|me|him|her|them|everyone|everybody)(?: |$)|(?:the|its|his|our|my|their|your|an?) (?!(?:next|same|last|other|following|previous|first|second|third|whole|few|day|week|month|year) ))/;
/** What stands after an "improved" that is a verb, and not after "Kumar's old coloured pencils". */
const AFTER_DOING = /^(?:|about|why|as|all|twice|every|each|both|next|tomorrow|then|there|here|during|without|over|up|still|too|again|also|today|yesterday|now|well|much|more|the|an?|its|my|your|his|her|him|them|us|me|it|everyone|everybody|school|home|class|their|our|this|last|in|on|at|by|from|to|for|with|and|\p{L}+ly)$/u;
/**
 * Whether somebody does something, or something is so, before the sentence ends or a new part of it begins: "Swavik in
 * Section C got A", and not "Kumar in his team", "Kumar to read to us" nor "Kumar and was happy". After an owner the first
 * word is a verb only where it is an "is". A mark says something too: "Aarav got B. Swavik 45."
 */
function saysSomething(rest: string, owner: boolean): boolean {
  if (/^[^\S\n]+\p{N}/u.test(rest)) return true;
  const words = (/^[^.!?।\n]*/.exec(rest)![0].match(/\p{L}+(?:['’]t)?/gu) ?? []).map((w) => w.toLowerCase());
  const verb = (n: number) => {
    const w = words[n] ?? "";
    if (/^(?:to|with|of)$/.test(words[n - 1] ?? "") || !isVerb(w, "the")) return false;
    // "He got B. Kumar's notebook signed when he came" had it signed.
    if (owner && n > 0 && DONE_TO_A_THING.test(w) && !BY_ITSELF.test(w) && !SOMEBODY_OF.test(words[n - 1]!) && !WHOM_IT_DID.test(words.slice(n + 1).join(" "))) return false;
    return !owner || (n === 0 ? /^(?:is|are|was|were|has|had)$/.test(w) : !OWNED.test(w) && (!/ed$/.test(w) || AFTER_DOING.test(words[n + 1] ?? "") || NEW_PART.test(words[n + 1] ?? "")));
  };
  const end = words.findIndex((w, n) => NEW_PART.test(w) || (w === "and" && (verb(n + 1) || /^(?:i|we|he|she|they|it)$/.test(words[n + 1] ?? ""))) || (w === "as" && !/^(?:usual|always|ever|well|expected)$/.test(words[n + 1] ?? "")));
  return words.slice(0, end < 0 ? undefined : end).some((_, n) => verb(n));
}
/**
 * Whether the name after a letter and its full stop belongs to the same sentence, so that the letter is its initial:
 * "The school got B. Kumar to speak", "He got B. Kumar's old seat today." In "Aarav got B. Swavik got more" and "Aarav
 * got B. Swavik's marks improved" it begins the next one.
 */
function carriesOn(text: string, name: Token): boolean {
  const rest = text.slice(name.end);
  if (name.tail !== "") return !saysSomething(rest, true);
  return /^[^\S\n]*(?:[.,;:!?।\n]|$)/.test(rest) || AFTER_A_PERSON.has(/^[^\S\n]+(\p{L}+)/u.exec(rest)?.[1] ?? "");
}

/** Whom or how long somebody was given for: "Kumar B for the team", "Kumar B for two days". */
const FOR_SOMETHING_ELSE = /^(?:(?:the|our|an?|this) )?(?:(?!(?:his|her|their) )\p{L}+ )?(?:team|house|side|squad|match|game|race|play|role|part|job|days|weeks|months|hours|minutes|periods)(?!\p{L})/iu;
/**
 * Whether what follows a grade says what it was given for or when: "A in Maths", "B for his project", "A on Monday".
 * Not "Kumar B for the team", and not where the thing given comes after it: "Kumar D on Friday his book".
 */
function gradeIn(rest: string): boolean {
  const words = (/^[+-]?[^\S\n]+(?:in|for|on)[^\S\n]+([^.,;:!?।\n]+)/u.exec(rest)?.[1] ?? "").trim().split(/\s+/);
  const end = words.findIndex((w) => /^(?:and|but|because|as|so|when|while|who|which)$/.test(w));
  const said = words.slice(0, end < 0 ? undefined : end);
  if (said.length === 0 || said[0] === "" || FOR_SOMETHING_ELSE.test(said.join(" "))) return false;
  // "In Class 8 a book", but "for his project in the exhibition".
  return !said.some((w, n) => n > 0 && /^(?:the|an?|his|her|their|my|our|some|more|extra|two|three)$/.test(w) && !/^(?:in|on|for|at|of|with|from|by|during|about)$/.test(said[n - 1]!));
}

/**
 * Whether a capital letter by itself is somebody's initial ("S Kumar", "Raj A. Kumar", "Swavik B"), and not a Section or
 * a grade ("8-B", "Class VI-B", "Section B", "got a B", "from B to C"). "I" is a word, and so is an "A" with no full
 * stop after it and no name before it.
 */
function initialAt(text: string, ts: Token[], k: number): boolean {
  const letter = ts[k]!.base;
  if (!/^\p{Lu}$/u.test(letter) || letter === "I") return false;
  const [before, after] = [ts[k - 1], ts[k + 1]];
  const gap = text.slice(before?.end ?? 0, ts[k]!.start);
  const next = after && capitalised(after.base) ? text.slice(ts[k]!.end, after.start) : "";
  // A Section said after its Class is one of the first letters, unless it is written with it: "In 8 B Swavik leads" and "8-S",
  // but "In 8 S Kumar came" and "He got 8. B. Kumar helped him".
  const section = /^[A-H]$/.test(letter);
  if (/\p{N}/u.test(gap)) return (!section && /\s$/.test(gap)) || /\p{N}[.,;:!?।]\s+$/u.test(gap);
  const beside = before !== undefined && /^(?:[^\S\n]+|-)$/.test(gap);
  const said = beside ? before.base.toLowerCase() : "";
  const word = (n: number) => ts[n]?.base.toLowerCase() ?? "";
  if (section && STREAM.test(said) && (CLASS_NUMBER.test(ts[k - 2]?.base ?? "") || /\p{N}[^\p{L}.!?]*$/u.test(text.slice(ts[k - 2]?.end ?? 0, before!.start)))) return false;
  if (beside && (section || gap === "-") && (CLASS_NUMBER.test(before.base) || (/^[VX]$/.test(before.base) && CLASS_WORD.test(word(k - 2))))) return false;
  if (beside && LETTER_AFTER.has(said)) return false;
  // A grade given to the child ends there, or goes on with its subject: "I gave Swavik A in Maths", and not "We gave Kumar A a
  // book" nor "We gave Kumar B. a prize".
  const rest = text.slice(ts[k]!.end);
  const given = beside && /^[A-FO]$/.test(letter) && [k - 2, k - 3].some((n) => /^(?:gave|gives?|giving|awarded)$/.test(word(n)));
  const ends = /^[+-]?\s*(?:[.!?।\n]|$)/.test(rest) && !/^\.[^\S\n]+\p{Ll}/u.test(rest);
  if (given && (gradeIn(rest) || (ends && (next === "" || noName(after!.base))))) return false;
  // A grade ends what is said of it: "Aarav got B. Swavik got more." With a name straight after, it is an initial: "We got B
  // Kumar". After "went to", "moved to" or "fell to" somebody may stand: "The prize went to B. Kumar."
  const graded =
    (/^(?:got|gets?|given|scored|scores|earned|secured|received)$/.test(said) && !/^(?:we|i)$/.test(word(k - 2))) ||
    (/^(?:is|was)$/.test(said) && /^(?:grade|mark|result)$/.test(word(k - 2))) ||
    (said === "to" && ((word(k - 3) === "from" && /^[a-fo]$/.test(word(k - 2))) || /^(?:improved|dropped|slipped)$/.test(word(k - 2))));
  // Somebody may be got or received too ("The school got B. Kumar and S. Rao to speak"), but by a child only for something or
  // with something: "He got B. Kumar's seat", and not "Aarav got B. Swavik and Zoya got A."
  const who = ts[/^(?:is|was|were)$/.test(word(k - 2)) ? k - 3 : k - 2];
  const child = who !== undefined && (/^(?:he|she|they)$/i.test(who.base) || (capitalised(who.base) && !noName(who.base)));
  const goesOn = text.slice(after?.end ?? 0);
  const helps = child && after?.tail === "" ? /^[^\S\n]+to(?!\p{L})/u.test(goesOn) || !saysSomething(goesOn, false) : next !== "" && carriesOn(text, after!);
  const somebody = /^\./.test(next) && /^(?:got|gets?|given|received)$/.test(said) && helps;
  if (graded && /^[A-FO]$/.test(letter) && !/^[^\S\n]+$/.test(next) && !somebody) return false;
  // "Aarav is in A. Swavik is in B.", and not "He is in B. Kumar's class."
  if (said === "in" && section && /^\.\s/.test(next) && /^[^\S\n]+$/.test(text.slice(after!.end, ts[k + 2]?.start ?? 0)) && does(ts, k + 2)) return false;
  return letter !== "A" || /^\.[^\S\n]*$/.test(next) || (beside && capitalised(before.base) && !noName(before.base));
}

/** A grown-up's title or post before the name ("Mr. Kumar", "Director Kumar"), or what a child calls them after it ("Kumar Sir"). */
const TITLE = /^(?:mr|mrs|ms|dr|prof)$/;
const POST = new Set("miss professor doctor incharge sir madam ma'am mam director principal headmaster headmistress coach trainer teacher librarian instructor chairman chairperson inspector minister guest counsellor coordinator supervisor warden nurse officer uncle aunty".split(" "));
const CALLED = new Set("sir madam ma'am mam miss teacher uncle aunty".split(" "));
/** Of these, what a child may be as well: "As Librarian Swavik did well". */
const CHILD_POST = /^(?:librarian|coordinator|chairman|chairperson|minister|incharge)$/;
/** What stands before a grown-up's post when the child's own sentence begins after it: "For his teacher Swavik made a card", "Guided by his coach Swavik won". */
const OPENS = /^(?:(?:today|yesterday) )?(?:(?:along )?with|for|to|from|like|unlike|besides?|near|without|about|under|(?:thanks|owing|due) to|because of|in front of|(?:\p{L}+ )?by)$/u;
/** What a member of staff does with "As" before them: "As Librarian Kumar said books are due". */
const REPORTS = /^(?:said|says|told|tells|asked|asks|informed|explained|mentioned|suggested|advised|announced|requested|noted|pointed|instructed|promised)$/;
/** Why somebody else had to do without them: "As Librarian Kumar was absent", and not "As Librarian Swavik was busy with books" nor "… is on duty every Friday". */
const WAS_AWAY = /^[^\S\n]+(?:is|was|(?:has|had) been)[^\S\n]+(?:absent|away|ill|sick|unwell|late|busy(?![^\S\n]+(?:with|\p{L}+ing)(?!\p{L}))|on[^\S\n]+(?:leave|holiday))(?!\p{L})/u;
/** Before a "to coach" or "to nurse" that is done: "We need to coach Swavik", and not "He gave the ball to coach Kumar". */
const TO_DO = /^(?:needs?|needed|wants?|wanted|have|has|had|likes?|liked|loves?|going|tr(?:y|ies|ied|ying)|plan(?:s|ned|ning)?|hopes?|hoped|start(?:ed)?|began|begun|used|ready|able|how|continued?|decided|agreed|offered|promised|asked|told|happy|glad|keen|time|turn|chance|important|easy|hard|difficult|forgot|learn(?:ed|t)|volunteered|refused)$/;
/** What is named after somebody: "the Raj Kumar trophy". */
const NAMED_AFTER = new Set("trophy cup shield award prize medal memorial scholarship tournament hall auditorium stadium ground road library".split(" "));

/**
 * Whether the title or post at `k`, right before the name at `name`, makes the name a grown-up's: "Director Kumar", "the
 * class teacher Kumar", "his uncle Kumar". It does not where the child holds it ("As class librarian Swavik") or where
 * the child's own sentence begins after it ("For his teacher Swavik made a card", "I told the teacher Swavik was ill").
 */
function grownUpAt(text: string, ts: Token[], k: number, name: number): boolean {
  const spaced = (n: number) => n >= 0 && n + 1 < ts.length && /^[^\S\n]+$/.test(text.slice(ts[n]!.end, ts[n + 1]!.start));
  // The words before the post in its own sentence, the nearest first.
  const back: string[] = [];
  for (let n = k - 1; back.length < 5 && spaced(n); n--) back.push(ts[n]!.base.toLowerCase());
  const post = ts[k]!.base.toLowerCase().replace("’", "'");
  const capital = capitalised(ts[k]!.base);
  const whose = back.slice(0, 2).findIndex((w) => /^(?:the|our|my|his|her|their|your)$/.test(w));
  // "As Librarian Kumar was away, he waited" and "…, Aarav waited": what "As" begins ends at the comma, and is about whoever
  // does it. "As Librarian Swavik did well in Hindi, Maths and Science" has a comma of another kind.
  const comma = /^[^.!?।\n,]*,[^\S\n]+(?=\p{L})/u.exec(text.slice(ts[name]!.end));
  const doer = comma ? ts.findIndex((t) => t.start === ts[name]!.end + comma[0].length) : -1;
  const another = doer >= 0 && (/^(?:he|she|they|we|i|you|it|all|everyone|there|the|his|her|our|my|their)$/i.test(ts[doer]!.base) || (ts[doer]!.base === "no" && ts[doer + 1]?.base !== "doubt") || ((capitalised(ts[doer]!.base) || /^(?:children|students|parents|class|nobody|everybody)$/.test(ts[doer]!.base)) && theyDo(text, ts, doer + 1)));
  if (back.slice(0, 3).includes("as") && spaced(name) && (REPORTS.test(ts[name + 1]!.base) || WAS_AWAY.test(text.slice(ts[name]!.end)) || another)) return true;
  // "Student Coordinator Swavik", "Class Librarian Swavik", "As Librarian Swavik did well" and "As health minister Swavik
  // spoke", but "As Director Kumar spoke" and "As Chief Minister Kumar arrived".
  if (CHILD_POST.test(post) && (back[0] === "student" || (back[0] === "class" && post === "librarian"))) return false;
  if (whose < 0 && back.slice(0, capital ? 1 : 2).some((w) => w === "as" || w === "being") && (!capital || post === "librarian" || (post === "incharge" && back[0] === "as"))) return false;
  if (capital) return true;
  // "The children miss Swavik" and "We need to coach Swavik" say what they do, and "Today miss Kumar came" does not.
  if (post === "miss" && whose !== 0 && !(spaced(name) && does(ts, name + 1))) return false;
  // But "He went to nurse Kumar", "He was ill and nurse Kumar helped him", "Thank you coach Kumar" and "Will coach Kumar come?"
  if (/^(?:coach|nurse)$/.test(post)) {
    const asked = /^(?:will|can|could|must|should|would|may|might)$/.test(back[0] ?? "");
    if (asked && (back.length > 1 || !spaced(name) || /^(?:for|after|before|in|on|at|with|until|till|today|tomorrow|daily|every|this|next)$/.test(ts[name + 1]!.base))) return false;
    // "We asked him to coach Swavik" and "I stayed back to coach Swavik", and not "We took him to nurse Kumar" nor "He went
    // back to coach Kumar".
    const told = /^(?:him|her|them|me|us|you)$/.test(back[1] ?? "") || (k >= 2 && capitalised(ts[k - 2]!.base));
    // "He listened hard to coach Kumar" and "He gave his turn to coach Kumar" may be to the coach.
    if (back[0] === "to" && ((back[1] === "hard" && /^listen(?:s|ed|ing)?$/.test(back[2] ?? "")) || (/^(?:time|turn|chance)$/.test(back[1] ?? "") && /^(?:my|his|her|their|our|your)$/.test(back[2] ?? "") && /^(?:gave|gives?|giving|given|left|lost|passed|offered)$/.test(back[3] ?? "")))) return true;
    const toDo = TO_DO.test(back[1] ?? "") || (told && TO_DO.test(back[2] ?? "")) || /^(?:(?:back|early|late) stay(?:s|ed|ing)?|back (?:held|waited) (?:i|we)|(?:early|late) \S+ (?:i|we))(?: |$)/.test(back.slice(1).join(" "));
    if (/^(?:i|we|they|please)$/.test(back[0] ?? "") || (back[0] === "you" && !/^thanks?$/.test(back[1] ?? "")) || (back[0] === "to" && toDo)) return false;
  }
  if (whose < 0 && /^(?:any|every|each|which|what)$/.test(back[0] ?? "")) return false;
  if (!spaced(name) || !does(ts, name + 1)) return true;
  // What stands before the grown-up: "With his uncle", "With a music teacher", "With uncle".
  const before = back.slice((whose < 0 ? back.slice(0, 2).findIndex((w) => /^(?:an?|no)$/.test(w)) : whose) + 1);
  if (/^(?:told|tells?|telling|informed|reminded|assured)$/.test(before[0] ?? "")) return false;
  // "With his uncle Kumar came his aunt" is the uncle, and so is "Aarav, with his uncle Kumar went home."
  const opening = ts[k - back.length - 1];
  if (opening && !noName(opening.base) && capitalised(opening.base) && /^,/.test(text.slice(opening.end))) return true;
  return /^(?:the|our)$/.test(back[whose] ?? "") || (/^(?:came|comes?|is|was|were|stood|sat)$/.test(ts[name + 1]!.base) && before[0] !== "by") || !OPENS.test(before.reverse().join(" "));
}

/** The change where the doubtful word stands at `at`; null when half of a name would be left standing there. */
function changeAt(text: string, ts: Token[], at: number, child: string): Place | null {
  const word = ts[at]!.base;
  const runs = partsOf(child);
  const between = (k: number) => (ts[k] && ts[k + 1] ? text.slice(ts[k]!.start + ts[k]!.base.length, ts[k + 1]!.start) : null);
  const wordAt = (n: number) => ts[n]?.base.toLowerCase() ?? "";
  /** Whether the word at `n` ends the name of a place in a town: "Delhi Zoo", "In Mexico City", and not "He is from Delhi. City Kumar sang". */
  const inATown = (n: number) => hasAName(wordAt(n)) && between(n - 1) === " " && aTown(wordAt(n - 1));
  // A rarer everyday word may be a piece of the name ("Tree Bhuvan"), but not in "At the party Ban sang" or "We put Tel first".
  const maybePiece = (n: number) => capitalised(ts[n]!.base) || !ordinary(ts[n]!.base) || !(DOERS.has(wordAt(n - 1)) || BEFORE_A_WORD.test(wordAt(n - 1)));
  // One of the commonest words ("Sat Vik", "Har meet"), and any in small letters after the name ("Rosh sang", "Add wait"),
  // is a piece by what stands around the two (./everyday-piece.ts).
  const piece = (n: number, from: number, to: number, run: string): Piece => {
    if (ts[n]!.base.length < 2 || allCapitals(ts[n]!.base)) return "word";
    const said = text.slice(0, ts[n]!.start);
    // "Reminder, Call Yan" asks for a call as "Call Yan" does, but not a list ("Aarav, Call Yan and Zoya") nor "Well done, Call Yan".
    const after = text.slice(ts[to]!.end - ts[to]!.tail.length);
    const named = isAName(ts, n - 1);
    const andMore = /^(?:,|[^\S\n]+and(?!\p{L}))/u.test(after) && !AND_ASK.test(after) && (!SAID_TO.test(said) || theyDo(text, ts, to + 1));
    const listed = n > 0 && (PRAISE.test(said) ? /^(?:[.!?।\n]|$)/.test(after) : named && (andMore || does(ts, to + 1)));
    const begins = BEGINS.test(said) || (ASKS.has(wordAt(n)) && /,[^\S\n]+$/.test(said) && !listed);
    const verbOrWord = capitalised(ts[n]!.base) ? begins : DOES.has(wordAt(n)) || ASKS.has(wordAt(n)) || n > at;
    const heard = ts.slice(from, to + 1).map((t) => t.base).join("");
    const near = letters(sound(heard), sound(run)) <= 1;
    // "In our city Lakshmi won": no part of a name, though "City Ram" is Sitaram.
    if (ts[n]!.base === "city" && BEFORE_A_WORD.test(wordAt(n - 1))) return "word";
    // "At the Zoo Bin cried" is Bin at the zoo, and "At Roll Call Yan was absent" may be Yan at roll call. The word before is
    // no part of the name: "An War sang" is Anwar.
    if (n === from && !ownWord(ts[n]!.base) && (ordinary(ts[n]!.base) || A_PLACE.has(wordAt(n))) && capitalised(ts[n]!.base) && /^(?:['’]s)? $/.test(between(n - 1) ?? "")) {
      // "This Tree Bhuvan never listens" is Tribhuvan, but "Under this Tree Bhuvan sat" is not.
      const thing = /^(?:the|an?|every|each)$/.test(wordAt(n - 1)) || (/^(?:this|that)$/.test(wordAt(n - 1)) && /^(?:in|on|at|near|under|by|behind|beside|from|to|of|inside|for|with)$/.test(wordAt(n - 2)));
      if (thing) return NAMED_AFTER.has(wordAt(to + 1)) ? "unsure" : "word";
      // Nobody is "at" a child who does something: "At Zoo Bin cried" and "At Zoo Bin's mother cried", and not "In Zoo Bin we
      // see a leader".
      if (/^(?:at|in|on|during)$/.test(wordAt(n - 1)) && theyDo(text, ts, ts[to]!.tail === "" ? to + 1 : to + 2)) return "unsure";
      if (inATown(n)) return "unsure";
      // "City" is on no list of everyday words, because it begins Sitaram and Sita as well.
      if (capitalised(ts[n - 1]!.base) && (noName(ts[n - 1]!.base) || wordAt(n - 1) === "city") && (wordAt(n - 2) === "the" || firstOfTwo(wordAt(n - 1), wordAt(n), wordAt(n - 2)))) return "unsure";
    }
    if (!ownWord(ts[n]!.base) && !(verbOrWord && (ordinary(ts[n]!.base) || DOES.has(wordAt(n))))) return maybePiece(n) ? "name" : near && !THE_OR_DOER.test(wordAt(n - 1)) ? "unsure" : "word";
    const follows = (k: number) => k >= 0 && /^[^\S\n]+$/.test(between(k) ?? "");
    const parted = text.slice(ts[n - 1]?.end ?? 0, ts[n]!.start);
    const previous = n > 0 && /^[^\S\n]+$/.test(parted) ? ts[n - 1]!.base : "";
    // Of "as he ran" after the name, "as" is read with its "he".
    const last = n > at ? n : to;
    const next = follows(last) ? ts[last + 1]!.base : "";
    const owns = ts[to]!.tail !== "" && ts[to + 2] !== undefined && between(to) === `${ts[to]!.tail} ` && between(to + 1) === " ";
    // "Today Jig met Dorje sang" is Jigmet Dorje said in full: a child's own surname is nobody they met.
    if (n > at && near && next !== "" && tokens(child).some((t) => t.base === next)) {
      const owned = ts[last + 1]!.tail !== "";
      const then = between(last + 1)?.trim() === ts[last + 1]!.tail ? wordAt(last + 2) : "";
      // Whom the sentence lets, asks or makes meet: "When can Aarav and Jas meet Kaur?", "Will little Jas meet Kaur?"
      let who = from - 1;
      while (who >= 0 && /^,? $/.test(between(who) ?? "") && (isAName(ts, who) || BESIDE_A_CHILD.test(wordAt(who)) || (/^(?:you|he|she|they|we|i)$/.test(wordAt(who)) && /^(?:and|or)$/.test(wordAt(who + 1))))) who--;
      const helper = follows(who) ? wordAt(who) : "";
      // "Aarav and Jas meet Kaur every day" meet him, and in "Aarav and Jas meet Kaur of Class 3 sang" they sang. "We had Jas
      // meet Kaur in class last year" had one child.
      const rest = text.slice(ts[last + 1]!.end);
      const had = helper === "had" && /^(?:i|we|you|they)$/.test(wordAt(who - 1)) && IN_CLASS.test(rest);
      const helped = !had && (canMeet(helper, follows(who - 1) ? wordAt(who - 1) : "") || (helper === "" && wordAt(from - 1) === "and" && then !== "" && !(/^(?:of|from)$/.test(then) && saysSomething(rest, false))));
      const often = !owned && HOW_OFTEN.has(then);
      const acts = then !== "" && (does(ts, owned ? last + 3 : last + 2) || (often && does(ts, last + 3)) || (helped && DOES.has(`${often ? wordAt(last + 3) : then}s`)));
      return pieceBeforeSurname({ word: wordAt(n), lead: follows(from - 1) ? wordAt(from - 1) : "", helped, then, owned, acts, same: sound(heard) === sound(run) });
    }
    return everydayPiece({
      word: wordAt(n),
      capital: capitalised(ts[n]!.base),
      before: n < at,
      begins,
      previous: previous.toLowerCase(),
      previousIsWord: capitalised(previous) && noName(previous),
      previousIsUnknown: capitalised(previous) && !noName(previous),
      // "On 5 May", "On 5th May", "From 3 May", and not "In Class 8 May Hesh sang".
      figure: /\p{N}(?:st|nd|rd|th)?[^\S\n]+$/u.test(said) && !A_NUMBER_OF.test(said),
      owner: previous !== "" && ts[n - 1]!.tail !== "",
      lead: follows(from - 1) ? wordAt(from - 1) : "",
      leadCapital: follows(from - 1) && capitalised(ts[from - 1]!.base),
      next: next.toLowerCase(),
      nextCapital: capitalised(next),
      rest: next === "" ? "" : text.slice(ts[last + 1]!.start),
      ownerActs: owns && does(ts, to + 2),
      same: sound(heard) === sound(run),
      near,
    });
  };
  const maybeName = (t: Token) => t.base.length > 1 && !allCapitals(t.base) && !noName(t.base);
  const alone = Math.min(...runs.map((r) => apart(nameKey(word), nameKey(r))));
  let best: (Place & { apart: number }) | null = null;
  // The nearest two or three words that may be the name in pieces and may not: nearer than the best, nothing is offered.
  let unsure = Infinity;
  // The same in letters: a surname beside the word makes it look nearer than it is ("zoo Naid Sharma" for Junaid Sharma).
  let unsureLetters = Infinity;
  // The word alone first, so that more words go only when they are nearer.
  for (let size = 1; size <= MAX_PIECES; size++) {
    for (let from = Math.max(0, at - size + 1); from <= at && from + size <= ts.length; from++) {
      const to = from + size - 1;
      const gaps = ts.slice(from, to).map((_, n) => between(from + n));
      const beside = ts.slice(from, to + 1).filter((_, n) => from + n !== at);
      if (!gaps.every((g) => g === " " || g === "-")) continue;
      const small = beside.some((t) => !capitalised(t.base)) && gaps.includes(" ");
      const heard = text.slice(ts[from]!.start, ts[to]!.start + ts[to]!.base.length);
      for (const written of runs) {
        // The surname stands there already: "Tto Sharma" is not Sharma alone, with a Bittu Sharma meant.
        if (beside.some((t) => t.base === written)) continue;
        const everyday = beside.some((t) => ordinary(t.base));
        const same = sound(heard) === sound(written);
        const d = Math.min(apart(nameKey(heard), nameKey(written)), everyday && !small ? apart(sound(heard), sound(written)) : 1);
        // "Sak hi" is most likely Sakshi, as "Sak Hi" below is.
        if (small && to === at + 1 && /^(?:hi|hey)$/.test(wordAt(to)) && !same && letters(nameKey(heard), nameKey(written)) <= 2) unsure = Math.min(unsure, d);
        // "Today come Lesh sang" may be Kamlesh, and "Please call Lesh today" asks for a call.
        const near = small && from < at && does(ts, to + 1) && /^(?:come|came|can|call|cool|cut)$/.test(wordAt(from)) ? apart(sound(heard), sound(written)) : Infinity;
        if (small && ((alone < FAR_ALONE && !same) || (d > CLOSE_TOGETHER && near > EVERYDAY_TOGETHER) || written.includes(" "))) continue;
        const pieces = ts.slice(from, to + 1).flatMap((t, n) => (from + n === at ? [] : [piece(from + n, from, to, written)]));
        if (pieces.includes("word")) continue;
        // An everyday word begins only a name that begins as it does: "Hi Raaj" is no Viraj.
        if (everyday && from < at && sound(heard)[0] !== sound(written)[0]) continue;
        // "Today come Lesh sang" sounds like Kamlesh and is not written like it, so it may be.
        if (small && d > CLOSE_TOGETHER) unsure = Math.min(unsure, near);
        else if (everyday && d > EVERYDAY_TOGETHER) {
          // "Sak Hi" is not near enough to Sakshi to go whole, and too near for "Sak" to go alone.
          if (letters(nameKey(heard), nameKey(written)) <= 2) unsure = Math.min(unsure, d);
        } else if (pieces.includes("unsure")) {
          if (d <= CLOSE_TOGETHER) [unsure, unsureLetters] = [Math.min(unsure, d), Math.min(unsureLetters, letters(nameKey(heard), nameKey(written)))];
        } else if (!best || d < best.apart) best = { heard, written, apart: d, from, to };
      }
    }
  }
  if (!best || unsure < best.apart || unsureLetters < letters(nameKey(best.heard), nameKey(best.written)) || best.heard === best.written) return null;
  // Another name word beside it that is not the child's own: half of this name, or somebody else's ("Raj Kumar" and "S
  // Kumar" when Kunal Verma was meant). A capital is enough, also at the start of a sentence, where only an everyday
  // word ("Watching Swavik", "Annual Day") is known to be no name.
  const own = new Set(tokens(child).map((t) => t.base));
  /**
   * Whether the word at `k` ends any other place's name: "At Phoenix Mall Swavik ran", "At New Phoenix Mall Swavik ran", and
   * not "At Rohan Mall Kumar's house". Its name is one word, right after the "at": in "In Maths Rohan Mall Kumar did well" and
   * "The Captain Raj Hill Kumar led us" it is a child's.
   */
  const atAPlace = (k: number) => {
    if (!hasAName(wordAt(k)) || !(isAName(ts, k - 1) || aTown(wordAt(k - 1))) || !/^(?:['’]s)? $/.test(between(k - 1) ?? "") || !theyDo(text, ts, best!.to + 1)) return false;
    const where = wordAt(k - 2) === "new" && between(k - 2) === " " ? k - 3 : k - 2;
    return NO_PERSON.test(wordAt(where)) && between(where) === " ";
  };
  const half = (gap: number, k: number) => {
    const t = ts[k];
    if (!t) return false;
    const first = k === gap;
    const w = t.base.toLowerCase().replace("’", "'");
    const straight = /^[^\S\n]+$/.test(between(gap)!);
    if (first && TITLE.test(w) && /^\.?[^\S\n]+$/.test(between(gap)!)) return true;
    if (first && POST.has(w) && straight) return grownUpAt(text, ts, k, best!.to);
    if (!first && CALLED.has(w) && straight && t.base !== "miss") return true;
    if (!capitalised(t.base)) return false;
    const initial = initialAt(text, ts, k);
    if (between(gap) === "-") return initial || maybeName(t);
    if (own.has(t.base)) return false;
    // "At the Zoo Swavik": what "the" stands before is no person, but for "the Raj Kumar trophy".
    if (first && wordAt(k - 1) === "the" && between(k - 1) === " " && !NAMED_AFTER.has(wordAt(best!.to + 1))) return false;
    // "At Kumar Park Aarav ran" is a place called after somebody, and "At Phoenix Mall Swavik ran" is Swavik at one.
    if (!first && hasAName(w)) return straight;
    if ((inATown(k) && !namesakeOfATown(wordAt(k - 1))) || atAPlace(k)) return false;
    // "At the Fashion Gala Swavik sang" and "At the Zonal Meet Swavik won", and not "The Captain Meet Kumar led".
    if (first && w === "gala" && between(k - 1) === " " && (EVENTS.has(wordAt(k - 1)) || (wordAt(k - 2) === "the" && capitalised(ts[k - 1]!.base)))) return false;
    if (first && w === "meet" && between(k - 1) === " " && aMeet(wordAt(k - 1), wordAt(k - 2), wordAt(k - 3), capitalised(ts[k - 1]!.base))) return false;
    // Tamil is the subject after a word such as "in", after "taught Swavik", before "marks", and where nothing of a name can
    // follow: "I teach Swavik Tamil and Hindi".
    const subject = first
      ? /^(?:in|for|during|after|before|of|and|at|to|from)$/.test(wordAt(k - 1))
      : between(k) !== " " || /^(?:and|marks?|tests?|exams?|papers?|homework|notebook|book|reading|writing|handwriting|spelling|essay|poem|speech|grade|class|lessons?)$/.test(wordAt(k + 1)) || /^(?:taught|teach|teaches|teaching)$/.test(wordAt(best!.from - 1));
    if (w === "tamil" && subject) return false;
    // The full stop of an initial stands before the name ("S. Kumar"), or with no space ("Kumar.S"): otherwise it ends the sentence.
    if (initial) return (first ? /^\.?[^\S\n]*$/ : /^(?:\.|[^\S\n]+)$/).test(between(gap)!);
    return (maybeName(t) || (!first && /ing$/i.test(w) && !ordinary(w))) && straight;
  };
  return half(best.from - 1, best.from - 1) || half(best.to, best.to + 1) ? null : best;
}

/** Whether a "City" is the town: "the City's mayor", "City Hall", "Delhi City". In "City's notebook" and "Today City sang" it may be Sita. */
function aCity(text: string, ts: Token[], at: number): boolean {
  if (ts[at]!.base.toLowerCase() !== "city") return false;
  const [before, next] = [ts[at - 1], ts[at + 1]];
  if (before && text.slice(before.end, ts[at]!.start) === " " && (aTown(before.base) || /^(?:the|a|this|that|every|each)$/i.test(before.base))) return true;
  return ts[at]!.tail === "" && next !== undefined && capitalised(next.base) && noName(next.base) && text.slice(ts[at]!.end, next.start) === " ";
}

/** Every place the doubtful word stands in the text, with the change there. */
function changesIn(text: string, word: string, child: string): { ts: Token[]; places: Place[] } {
  const ts = tokens(text);
  // An everyday word asked about because it is all but the child's name ("Monsoon", Mansoor) may be the season as well:
  // no change where it stands twice, or after "the" or "in".
  const at = ts.findIndex((t) => t.base === word);
  const twice = ts.filter((t) => t.base.toLowerCase() === word.toLowerCase()).length > 1;
  if (ordinary(word) && at >= 0 && (twice || A_THING.test(text.slice(0, ts[at]!.start)))) return { ts, places: [] };
  return { ts, places: ts.flatMap((t, n) => (t.base === word && !aCity(text, ts, n) ? (changeAt(text, ts, n, child) ?? []) : [])) };
}

/**
 * The change for a doubtful word and the child it was meant for: the part of the child's name the word is nearest to
 * ("Prabhbar" and Prajwal Gowda: Prajwal). The words beside it go with it when together they are nearer ("Subha Shree"
 * or "Subha-Shree" and Subhashree Mohanty: both words become Subhashree), an everyday word only where the sentence shows
 * it to be half of the name (./everyday-piece.ts), and never a Class number or a grade, so "In Class VI Raaj" loses no
 * word (#1607). It is the change at the first place the word stands where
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
