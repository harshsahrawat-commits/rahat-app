/**
 * Whether a tidied remark still says what the teacher said (the owner, 5
 * December 2026, audit F-074: Rahat "should only improve things such as
 * grammar or basically improve the language while making sure the meaning
 * stays the same"). Pure rules, no model, run on every answer before the
 * teacher sees it.
 *
 * The words that carry meaning (everything but small grammar words such as
 * "the", "is" and "to") must be the same words, in the same order: each may
 * only change its spelling or its form ("recieve" to "receives"). So an added
 * or dropped judgement, fact, name or number, a lost "not", and "good in maths,
 * weak in English" turned round are all refused. It refuses more than it must
 * (a synonym, a moved word): then her own words stay, which costs nothing.
 */

/**
 * Grammar words Tidy may add, drop or swap. Modals, "not", "but" and "so" are
 * not among them, nor "by", "from", "ne", "ko" and "se", which say who did what.
 */
const SMALL = new Set(
  "a an the is am are was were be been being has have had do does did to of in on at for with into about and that it its as there he she him her his hers they them their theirs hai hain tha thi the ka ki ke mein me".split(" "),
);

/** Short forms written out before comparing. */
const SHORT: Record<string, string> = {
  gud: "good", vry: "very", plz: "please", pls: "please", bcz: "because", coz: "because", u: "you", r: "are", n: "and",
  nahin: "nahi", nhi: "nahi", alot: "lot",
};

/** Words correctly spelled already: Tidy may inflect one, never turn it into another. */
const REAL = new Set(
  ("able active also always answer ask attention bad behaviour best better book bright bring calm can care careful careless child class clean clear come " +
    "complete concept confident copy correct could daily dance diary disturb does draw early easy eat effort english fail fair fast fight fights find fine finish " +
    "food form friend full game give good great group hard hate have head hear help here high hindi hold home homework honest hope idea improve interest keep " +
    "kind know last late lazy lead learn leave less lesson lie lies like likes line listen little live long look loose lose lost loud love low make many mark marks maths " +
    "may meet might mind miss more most move much must neat need never new nice noisy not note often once only open own pace part pass past peace piece play " +
    "please point polite poor practice practise proper push quick quiet quit quite read ready real regular remember respect rest right rude said say science " +
    "see seem send share sharp short should shout show shy sing sit slow small smart some speak spell stand start stay still study submit take talk tell test " +
    "than thank then there these thing think those time tired tries turn use very wait walk want was wear weak well went were what when where while who " +
    "will wish with work worse write wrong").split(" "),
);

const PAST = new Set("went came gave took wrote spoke brought got sat did made forgot understood said told ran began fought left lost met".split(" "));

/** "disturbed" is a past form; "need" and "bed" only look like one. */
const edForm = (w: string) => w.length > 4 && w.endsWith("ed");

/** One is a past form and the other is not: "disturbs" to "disturbed", "comes" to "came". */
const movesInTime = (a: string, b: string) =>
  PAST.has(a) !== PAST.has(b) || (edForm(a) && !/[dt]$/.test(b)) || (edForm(b) && !/[dt]$/.test(a));

/** Words that differ only in their last vowel: "karta" and "karti" are a boy and a girl. */
const changesGender = (a: string, b: string) => a.slice(0, -1) === b.slice(0, -1) && /[aieाीे]$/.test(a) && /[aieाीे]$/.test(b);

const NUMBERS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", twenty: "20", thirty: "30",
  once: "1x", twice: "2x", thrice: "3x", ek: "1", teen: "3", chaar: "4", paanch: "5",
};

/** "do" is two only before something counted in Hinglish: "do din", "do baar". */
const COUNTED = new Set("din baar mahine saal hafte subject subjects chapter chapters test tests".split(" "));

const FORMS = [
  "go goes went gone going", "come comes came coming", "give gives gave given giving", "take takes took taken taking",
  "write writes wrote written writing", "speak speaks spoke spoken speaking", "bring brings brought bringing",
  "get gets got gotten getting", "sit sits sat sitting", "do does did done doing", "make makes made making",
  "forget forgets forgot forgotten forgetting", "understand understands understood understanding",
  // Indian English writes the verb and the noun apart; teachers often swap them.
  "practise practice", "practises practices",
  "study studies studied studying", "try tries tried trying", "child children", "good well",
].map((line) => new Set(line.split(" ")));

/** "not polite" and "impolite" are near in spelling and opposite in meaning. */
const OPPOSITE_PREFIXES = ["un", "im", "in", "dis", "ir", "il", "non"];

type Token = { word: string; name: boolean; capital: boolean; afterHave?: boolean };

function tokens(text: string): Token[] {
  const spelt = text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/\bcan['’]t\b/gi, "can not")
    .replace(/\bwon['’]t\b/gi, "will not")
    .replace(/n['’]t\b/gi, " not")
    .replace(/\bmore better\b/gi, "better")
    .replace(/\bcannot\b/gi, "can not")
    // The same short forms typed without their apostrophe.
    .replace(/\bcant\b/gi, "can not")
    .replace(/\bwont\b/gi, "will not")
    .replace(/\b(do|does|did|is|are|was|were|has|have|had|could|should|would)nt\b/gi, "$1 not")
    .replace(/['’]s\b/g, "")
    .replace(/['’]/g, "");
  const found = [...spelt.matchAll(/\d+(?:[.:/]\d+)*%?|\p{L}[\p{L}\p{M}]*/gu)];
  return found.map((m) => {
    const raw = m[0];
    const lower = raw.toLowerCase();
    const before = spelt.slice(0, m.index).trimEnd();
    // A capital in the middle of a sentence reads as a name, which must stay as she spelled it.
    const capital = /^\p{Lu}/u.test(raw) && raw !== "I";
    const name = capital && before !== "" && !/[.!?।:]$/.test(before);
    // A capital "A" on its own inside a sentence is a grade, not the article.
    const afterHave = /(?<![\p{L}\p{M}])(?:has|have)$/iu.test(before);
    return { word: raw === "A" && name ? "grade-a" : (SHORT[lower] ?? lower), name, capital, afterHave };
  });
}

/** The words that carry meaning, numbers written one way. */
function meaning(all: Token[]): Token[] {
  return all.flatMap((t, i) => {
    if (t.word === "do" && COUNTED.has(all[i + 1]?.word ?? "")) return [{ word: "2", name: false, capital: false }];
    if (t.word in NUMBERS) return [{ word: NUMBERS[t.word]!, name: false, capital: false }];
    return SMALL.has(t.word) ? [] : [t];
  });
}

const stem = (w: string) => w.replace(/(?:ing|ed|es|s|d|e)$/, "").replace(/(\p{L})\1$/u, "$1");

/** Edits between two words, a swapped pair of letters counting as one. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** The same word, spelled or inflected differently. */
function same(own: Token, tidied: Token): boolean {
  const a = own.word;
  const b = tidied.word;
  if (a === b) return true;
  if (own.name || tidied.name || /\d/.test(a + b)) return false;
  // "has improve" to "has improved" finishes her grammar; it moves nothing in time.
  if (own.afterHave && tidied.afterHave && (b === `${a}d` || b === `${a}ed`)) return true;
  if (movesInTime(a, b) || changesGender(a, b)) return false;
  if (FORMS.some((f) => f.has(a) && f.has(b))) return true;
  if (["s", "es", "ed", "ing"].some((end) => a === b + end || b === a + end)) return true;
  if (OPPOSITE_PREFIXES.some((p) => a === p + b || b === p + a)) return false;
  if (a.length >= 4 && b.length >= 4 && stem(a) === stem(b)) return true;
  if (REAL.has(a)) return false;
  // "Riya" to "Rita": one letter swapped in a capitalised word may be another child.
  if (own.capital && a.length === b.length && distance(a, b) === 1 && [...a].filter((c, i) => c !== b[i]).length === 1) return false;
  const length = Math.max(a.length, b.length);
  return a[0] === b[0] && length >= 4 && distance(a, b) <= (length >= 8 ? 2 : 1);
}

/** Whether the two runs of words are the same, one for one, allowing "home work" to become "homework" and back. */
function aligned(own: Token[], tidied: Token[]): boolean {
  let i = 0;
  let j = 0;
  while (i < own.length && j < tidied.length) {
    const a = own[i]!;
    const b = tidied[j]!;
    if (same(a, b)) {
      i += 1;
      j += 1;
    } else if (own[i + 1] && a.word + own[i + 1]!.word === b.word) {
      i += 2;
      j += 1;
    } else if (tidied[j + 1] && b.word + tidied[j + 1]!.word === a.word) {
      i += 1;
      j += 2;
    } else {
      return false;
    }
  }
  return i === own.length && j === tidied.length;
}

const genders = (all: Token[]) =>
  new Set(all.flatMap((t) => (["he", "him", "his"].includes(t.word) ? ["he"] : ["she", "her", "hers"].includes(t.word) ? ["she"] : [])));

const past = (all: Token[]) => all.some((t) => ["was", "were", "had", "did", "tha", "thi"].includes(t.word));

export type TidyProblem = "empty" | "words" | "gender" | "tense";

/** Why the tidied remark is not offered, or null when it may be. */
export function tidyProblem(own: string, tidied: string): TidyProblem | null {
  if (tidied.trim() === "") return "empty";
  const a = tokens(own);
  const b = tokens(tidied);
  if (!aligned(meaning(a), meaning(b))) return "words";
  const written = genders(a);
  if ([...genders(b)].some((g) => !written.has(g))) return "gender";
  if (past(a) !== past(b)) return "tense";
  return null;
}
