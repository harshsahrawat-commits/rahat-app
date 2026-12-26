/**
 * Reading a school's student list (capability 6; docs/adapting-plan.md, section
 * 5.2, step 2: part N3 of pull request A4, beside the staff list's N2): the
 * office's own list of its children, an Excel sheet or a CSV as rows of words,
 * read into the import format's records (docs/school-import-format.md): the
 * Classes and Sections the list holds, each child with their place in a
 * Section, and their parents with the links between them.
 *
 * No model reads the list. The headings are matched to the words school
 * registers use, each Class is read from its numeral or its name, and every
 * row that does not fit is named with why: no name, a Class Rahat cannot
 * read, a day it cannot read, a phone of the wrong length, the same admission
 * number twice. The Rahat team corrects a column, or says once which Class a
 * word names, and reads the list again. Nothing here saves anything.
 *
 * THIS IS CHILDREN'S AND FAMILIES' DATA, so the reader guesses nothing that
 * would put a fact on a child's record or a child on a stranger's:
 *   - An admission day the list does not give is never made up. The Rahat
 *     team names one day for those children (`admittedOn`), and every child
 *     it was used for is listed; without it those rows do not fit.
 *   - The Class a child first joined is the Class they are in now when the
 *     list does not say, and every child admitted before this session is
 *     listed for the school to correct.
 *   - A phone or an email in a column that does not say whose it is goes to
 *     the one parent the row names. Where a row names two, it goes to
 *     nobody, and the row is listed.
 *   - Two children get the same parent record only when the parent's name
 *     and their phone or email both match: a parent who signs in sees every
 *     child on their record, so a matching name alone never joins two
 *     families. Every joined record is listed.
 *     A phone or an email that rows naming different people also carry (the
 *     school's own) joins no one, whether the row kept it on a parent or
 *     left it off, and whether the row fits or not; a phone that is nobody's
 *     (9999999999) is left off.
 *   - A parent the list marks as having died ("Late Shri Anil Jain", "Sh.
 *     Late Anil Jain", "Anil Jain (Expired in 2021)", "Expired") gets no
 *     record, no phone and no email: their name stays on the child's record,
 *     and the row is listed.
 *   - A child is placed in a Section only by words that name it. A heading
 *     Rahat cannot read, in one cell or across several, ends the Section
 *     above it, and words after a Class that are not a Section's name ("Class
 *     VIII-B Student List") never become one, also after the Rahat team has
 *     said which Class they are: the answer for such words names the Section
 *     too, or says there is none.
 *   - A child's row that holds its own Class and no Section takes the
 *     Section of the heading above it ("VIII" under "Class VIII-A"), waits
 *     where that heading is not read yet, and is listed where the heading
 *     names a Section of another Class.
 *   - A child's row that names its own Class in a column Rahat was not told
 *     to read ("Batch": "Class VIII-B") is never read as a heading and never
 *     placed by the heading above it; the Rahat team is told of the column.
 *   - Every row Rahat holds back as a possible heading has an answer: the
 *     Class it names, the Class and Section, or that it names none (a
 *     remark, a page's number), so no list waits on a row nobody can place.
 *     A row with a name in it that names none is a child's row after all (a
 *     serial number written "ix" beside a child called Rose), and is read.
 *   - A link is never marked confirmed, and one parent is "the one the school
 *     calls first" only when the row names no other.
 *
 * Without an admission number a child's id is their row, so a list read
 * twice gives the same ids only if its rows did not move; matching children
 * to those already in the school is the apply step's (A12).
 *
 * Pure: no Supabase, no React.
 */

import { normalizeAdmissionNo } from "@/lib/admission-no";
import { EMAIL_REGEX } from "@/lib/contact";
import { cut, headingKey, readDay } from "@/lib/pay/sheet";
import type { ClassWord } from "@/lib/settings/registry";
import { classNumeral, LEVEL_RANGE, type Numerals } from "@/lib/school/usual-classes";
import { FIELD_LIMITS } from "@/lib/text-input";
import { isBlank, isPlaceholderPhone, readPhone, tidy } from "./staff-list";

/** At most this many rows under the headings; a large school has a few thousand children. */
export const STUDENT_LIST_MAX_ROWS = 10000;
/** Columns read from each row. */
export const STUDENT_LIST_MAX_COLUMNS = 60;
/** The headings row is looked for in the first rows only, under any title the list has. */
const HEADING_ROWS = 15;
/** A relation's words ("maternal grandfather") are at most this long. */
export const RELATION_CHARS = 40;

/** Whose a column is: a child's father, mother, or another guardian. */
export const PARENTS = ["father", "mother", "guardian"] as const;
export type Parent = (typeof PARENTS)[number];

/**
 * What a column holds. "skip" is a column Rahat leaves out (a serial number,
 * a gender, an address, a blood group). "phone" and "email" are a family's
 * contact in a column that does not say whose it is.
 */
export const COLUMN_ROLES = [
  "skip",
  "name",
  "firstName",
  "middleName",
  "lastName",
  "admissionNo",
  "rollNo",
  "class",
  "section",
  "dateOfBirth",
  "admittedOn",
  "admittedClass",
  "fatherName",
  "fatherPhone",
  "fatherEmail",
  "motherName",
  "motherPhone",
  "motherEmail",
  "guardianName",
  "guardianRelation",
  "guardianPhone",
  "guardianEmail",
  "phone",
  "email",
] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

export type Column = { index: number; heading: string; role: ColumnRole };

const NAME_PARTS: ColumnRole[] = ["firstName", "middleName", "lastName"];

// A Map, so a heading such as "Constructor" never reads a plain object's own properties.
const GUESSES = new Map<string, ColumnRole>();
function know(role: ColumnRole, ...keys: string[]) {
  for (const k of keys) GUESSES.set(k, role);
}
know("name", "name", "student name", "students name", "name of student", "name of the student", "student", "pupil name", "name of pupil", "name of the pupil", "child name", "childs name", "name of child", "name of the child", "full name", "student full name", "candidate name", "name of candidate", "learner name");
know("firstName", "first name", "given name", "student first name");
know("middleName", "middle name", "student middle name");
know("lastName", "last name", "surname", "family name", "student last name");
know("admissionNo", "admission no", "admission number", "adm no", "admn no", "adm number", "admn number", "admission id", "admission", "scholar no", "scholar number", "scholar register no", "gr no", "gr number", "general register no", "enrolment no", "enrollment no", "enrolment number", "enrollment number", "student id", "student code", "reg no", "registration no", "registration number");
know("rollNo", "roll no", "roll number", "roll", "class roll no", "class roll number");
know("class", "class", "grade", "std", "standard", "class name", "class section", "class and section", "class sec", "grade section", "grade and section", "class with section", "class div", "class division", "std div", "std section", "studying in class", "current class", "present class");
know("section", "section", "sec", "division", "div");
know("dateOfBirth", "date of birth", "dob", "birth date", "birthday", "born on");
know("admittedOn", "date of admission", "admission date", "doa", "admitted on", "date of joining", "joining date", "doj");
know("admittedClass", "class of admission", "admission class", "class admitted", "class admitted in", "admitted in class", "admitted in", "admitted to class", "class on admission", "class at admission", "class at the time of admission");
know("guardianRelation", "relation", "relationship", "guardian relation", "guardians relation", "relation with student", "relation with child", "relation with the student", "relationship with student", "relationship with child", "relation of guardian");
know("phone", "mob", "mob no", "mobile", "mobile no", "mobile number", "phone", "phone no", "phone number", "contact", "contact no", "contact number", "parent mobile", "parents mobile", "parent mobile no", "parents mobile no", "parent mobile number", "parents mobile number", "parent contact", "parents contact", "parent contact no", "parents contact no", "parent phone", "parents phone", "parent phone no", "parents phone no", "whatsapp", "whatsapp no", "whatsapp number", "sms no", "sms number");
know("guardianName", "parent name", "parents name", "name of parent", "name of the parent", "parent guardian name", "parents guardian name", "parent guardians name", "parent or guardian name", "guardian parent name", "name of parent guardian", "name of parent or guardian");
know("email", "email", "e mail", "email id", "e mail id", "email address", "mail id", "parent email", "parents email", "parent email id", "parents email id", "parent e mail", "parents e mail");
const PHONE_WORDS = ["mob", "mob no", "mobile", "mobile no", "mobile number", "phone", "phone no", "phone number", "contact", "contact no", "contact number", "whatsapp", "whatsapp no", "whatsapp number", "cell", "cell no", "no", "number"];
const EMAIL_WORDS = ["email", "e mail", "email id", "e mail id", "email address", "mail id", "mail"];
for (const [who, words] of [
  ["father", ["father", "fathers"]],
  ["mother", ["mother", "mothers"]],
  ["guardian", ["guardian", "guardians", "local guardian", "local guardians"]],
] as const) {
  for (const w of words) {
    know(`${who}Name`, w, `${w} name`, `name of ${w}`, `name of the ${w}`, `${w} full name`, `name ${w}`);
    for (const p of PHONE_WORDS) know(`${who}Phone`, `${w} ${p}`, `${p} of ${w}`, `${p} ${w}`);
    for (const e of EMAIL_WORDS) know(`${who}Email`, `${w} ${e}`, `${e} of ${w}`, `${e} ${w}`);
  }
}

/** The words a heading puts in brackets to say whose the column is: "Mobile No. (Father)". */
const WHOSE = new Map<string, string>([
  ["father", "father"],
  ["fathers", "father"],
  ["mother", "mother"],
  ["mothers", "mother"],
  ["guardian", "guardian"],
  ["guardians", "guardian"],
  ["local guardian", "guardian"],
  ["parent", "parent"],
  ["parents", "parent"],
]);
/** Words in a heading's brackets that say nothing of whose a phone or an email is: "(WhatsApp)", "(10 digits)", "(if any)". */
const NOT_WHOSE = /^(whats ?app|primary|mobile|mob|sms|required|mandatory|optional|if any|with country code|with 91|\d+ digits?|\d+)$/;
const CONTACT_ROLES: ReadonlySet<ColumnRole> = new Set<ColumnRole>(["phone", "email", "fatherPhone", "fatherEmail", "motherPhone", "motherEmail", "guardianPhone", "guardianEmail"]);

/**
 * Rahat's guess at what a column holds, from its heading ("Father's Mobile
 * No." is the father's phone). Words in brackets are left out of a heading
 * ("Date of Birth (DD/MM/YYYY)") unless they say whose the column is:
 * "Mobile No. (Father)" is the father's phone. A phone or an email whose
 * brackets hold words Rahat does not know ("Mobile (Office)", "Email
 * (School)") may be anyone's, so the column is left out for the Rahat team
 * to choose.
 */
export function guessColumn(heading: string): ColumnRole {
  const plain = heading.replace(/[.'‘’`]/g, "");
  const key = headingKey(plain);
  if (!key) return "skip";
  const asides = [...plain.matchAll(/\(([^)]*)\)/g)].map((m) => headingKey(m[1]!)).filter((a) => a !== "");
  const whose = asides.map((a) => WHOSE.get(a)).find((w) => w !== undefined);
  if (whose !== undefined) return GUESSES.get(`${whose} ${key}`) ?? "skip";
  const role = GUESSES.get(key) ?? "skip";
  return CONTACT_ROLES.has(role) && asides.some((a) => !NOT_WHOSE.test(a)) ? "skip" : role;
}

/** The row (counted from 0) that holds the headings: the first with a column naming the child and another Rahat knows. */
export function findHeadings(rows: readonly (readonly string[])[]): number | null {
  for (let r = 0; r < Math.min(rows.length, HEADING_ROWS); r++) {
    const roles = rows[r]!.slice(0, STUDENT_LIST_MAX_COLUMNS).map(guessColumn);
    const names = roles.includes("name") || roles.some((x) => NAME_PARTS.includes(x));
    if (names && roles.filter((x) => x !== "skip").length >= 2) return r;
  }
  return null;
}

/** Each column of the headings row with what it holds: the Rahat team's choice where it made one (one role per column, in order), else Rahat's guess. */
export function readColumns(headings: readonly string[], chosen: readonly ColumnRole[] | null = null): Column[] {
  const columns: Column[] = [];
  headings.slice(0, STUDENT_LIST_MAX_COLUMNS).forEach((raw, index) => {
    const heading = tidy(raw);
    if (heading) columns.push({ index, heading, role: guessColumn(heading) });
  });
  const usable = chosen && chosen.length === columns.length && chosen.every((r) => (COLUMN_ROLES as readonly string[]).includes(r));
  return usable ? columns.map((c, i) => ({ ...c, role: chosen[i]! })) : columns;
}

/** What is wrong with the columns as a whole, before any row is read. */
export type ColumnProblem = { kind: "twoColumns"; role: ColumnRole } | { kind: "noName" };

export function columnProblems(columns: readonly Column[]): ColumnProblem[] {
  const problems: ColumnProblem[] = [];
  for (const role of COLUMN_ROLES) {
    if (role !== "skip" && columns.filter((c) => c.role === role).length > 1) problems.push({ kind: "twoColumns", role });
  }
  if (!columns.some((c) => c.role === "name" || NAME_PARTS.includes(c.role))) problems.push({ kind: "noName" });
  if (columns.some((c) => c.role === "name") && columns.some((c) => NAME_PARTS.includes(c.role))) {
    problems.push({ kind: "twoColumns", role: "name" });
  }
  return problems;
}

// ─── reading a Class and a Section ───────────────────────────────────────────

/**
 * Words without case, punctuation or extra spaces: how Rahat compares a
 * Class's, a Section's or a person's name. Unlike a heading's key, the words
 * inside brackets count: "Nursery (A)" is not "Nursery", and Section
 * "A (Boys)" is not Section "A (Girls)".
 */
export function wordsKey(words: string): string {
  return words
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** A bracket that holds a number says something beside the Class: a year ("(2026-27)") or a count ("(45 students)"). */
const ASIDE = /\([^)]*\d[^)]*\)/g;
/** A session's years, with the word before them: "2026-27", "Session 2026-2027", "Academic Year: 2026/27". */
const SESSION_YEARS = /(?:\b(?:academic\s+)?(?:session|year)\b\s*[:\-–]?\s*)?\b(?:19|20)\d{2}\s*[-–/]\s*(?:\d{4}|\d{2})\b/gi;

/** A heading's or a sheet title's words without what they say beside the Class and Section: "Class VIII-B (2026-27)" is "Class VIII-B". */
function withoutAsides(words: string): string {
  return words.replace(ASIDE, " ").replace(SESSION_YEARS, " ").replace(/\s+/g, " ").trim();
}

/**
 * A cell's words without the dots of a short form, and a whole number a
 * spreadsheet wrote as a decimal read as that number: "U.K.G." is "UKG" and
 * "1.0" is "1". A dot between two digits stays, so "1.0" is never "10" and
 * "8.5" is not a Class.
 */
function undot(words: string): string {
  return words
    .trim()
    .replace(/^(\d+)\.0+$/, "$1")
    .replace(/(?<!\d)\.|\.(?!\d)/g, "");
}

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
const CARDINALS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];

/**
 * The Classes before Class I that Rahat knows by name, at the hidden level
 * the usual list gives them (lib/school/usual-classes.ts: Nursery -2, LKG -1,
 * UKG 0). "KG", "Kindergarten" and "Balvatika" on their own are not here:
 * each names a different year in different schools, so the Rahat team says.
 *
 * Each inner list is one Class written several ways ("LKG", "KG-1" and
 * "Junior KG" are one year everywhere). Two lists on one level are two
 * Classes a school may hold side by side (a Play Group and a Pre-Nursery, a
 * UKG and a Prep): a list that holds both never has them joined, and the
 * Rahat team says which is which.
 */
const BEFORE_CLASS_ONE = new Map<string, { level: number; family: string }>();
for (const [level, families] of [
  [-3, [["pre nursery", "prenursery"], ["play group", "playgroup"], ["play school", "playschool"], ["toddlers"]]],
  [-2, [["nursery", "nur", "nry", "balvatika 1", "balvatika i", "bal vatika 1", "bal vatika i"]]],
  [-1, [["lkg", "lower kg", "lower kindergarten", "kg 1", "kg i", "kg1", "junior kg", "jr kg", "pp 1", "pp1", "pp i", "pre primary 1", "pre primary i", "balvatika 2", "balvatika ii", "bal vatika 2", "bal vatika ii"]]],
  [
    0,
    [
      ["ukg", "upper kg", "upper kindergarten", "kg 2", "kg ii", "kg2", "senior kg", "sr kg", "pp 2", "pp2", "pp ii", "pre primary 2", "pre primary ii", "balvatika 3", "balvatika iii", "bal vatika 3", "bal vatika iii"],
      ["prep", "preparatory"],
    ],
  ],
] as const) {
  for (const names of families) for (const name of names) BEFORE_CLASS_ONE.set(name, { level, family: names[0] });
}

/** The words schools use for Class, and for Section. */
const CLASS_WORD = "class|grade|std|standard";
const SECTION_WORD = "section|sec|division|div";
const PREFIX = new RegExp(`^(${CLASS_WORD})(?![a-z])\\s*\\.?\\s*[-:]?\\s*`, "i");
// A Map, so a word such as "constructor" never reads a plain object's own properties.
const PREFIX_WORDS = new Map<string, ClassWord>([
  ["class", "Class"],
  ["grade", "Grade"],
  ["std", "Standard"],
  ["standard", "Standard"],
]);
/** A cell that only says "Class" or "Section", for the cell beside it: "Class:", "Std.", "Class & Section -". */
const CLASS_LABEL = new RegExp(`^(${CLASS_WORD})\\s*\\.?(\\s*(&|and|/)\\s*(${SECTION_WORD})\\s*\\.?)?\\s*[:\\-–]?$`, "i");
const SECTION_LABEL = new RegExp(`^(${SECTION_WORD})\\s*\\.?\\s*[:\\-–]?$`, "i");

/** A cell's words without the school's word for Class in front ("Std. VIII" is "VIII"), and that word. */
function withoutPrefix(words: string): { rest: string; word: ClassWord | null } {
  const t = tidy(words);
  const m = PREFIX.exec(t);
  return m ? { rest: t.slice(m[0].length).trim(), word: PREFIX_WORDS.get(m[1]!.toLowerCase())! } : { rest: t, word: null };
}

/**
 * The key the Rahat team's choice for a Class's words is kept under: the
 * words without the school's word for Class, case, dots or punctuation
 * ("Std. Prep-II" is "prep ii").
 */
export function classKey(words: string): string {
  return wordsKey(undot(withoutPrefix(words).rest));
}

/**
 * The Rahat team's answer for words Rahat cannot read as a Class.
 *
 * The first two kinds name a Class and nothing else: they say the words are
 * that Class, not which Section. Where the words hold a Section as well, in a
 * way Rahat does not take by itself ("Class VIII-B Student List", "Rose House
 * 8"), the third kind says which of the words are the Class and what the
 * Section is called, so no answer has to leave a Section out or make one up.
 */
export type ClassChoice =
  /** One of Class I to XII, by its number. */
  | { kind: "numbered"; level: number }
  /** A Class of its own, named as the list writes it, at a hidden level or none; its short name where the name is over 12 characters. */
  | { kind: "named"; level: number | null; shortName?: string }
  /**
   * A Class and its Section together: the Class as words Rahat reads or has
   * an answer for ("VIII", "KG"), and the Section's name; null where the
   * words name a Class and no Section ("Class X Board Students").
   */
  | { kind: "withSection"; classWords: string; section: string | null }
  /**
   * No Class at all: the words of a row Rahat took for a possible heading are
   * a remark, a page number or a row with the name left out ("7" beside
   * "Left", a lone "2"). The row stays named as no child's, and the Section
   * above it carries on.
   */
  | { kind: "none" };

/** What a Class's words say: one of Class I to XII, a Class before Class I that Rahat knows, or a Class the Rahat team placed. */
type ClassHit =
  | { kind: "numbered"; level: number; numerals: Numerals | null; chosen: boolean }
  | { kind: "known"; level: number; words: string; family: string }
  | { kind: "chosen"; key: string; level: number | null; words: string; shortName: string | null };

/** An answer that names a Class and nothing else, as the type allows it. */
function validChoice(choice: ClassChoice | undefined): choice is Exclude<ClassChoice, { kind: "withSection" } | { kind: "none" }> {
  if (!choice) return false;
  if (choice.kind === "numbered") return Number.isInteger(choice.level) && choice.level >= 1 && choice.level <= 12;
  return choice.kind === "named" && (choice.level === null || (Number.isInteger(choice.level) && choice.level >= LEVEL_RANGE.min && choice.level <= LEVEL_RANGE.max));
}

/** Words that are a Class and nothing else ("VIII", "8th", "U.K.G.", "Pre-Nursery"); null for anything more or anything else. */
function readClassOnly(words: string, choices: ReadonlyMap<string, ClassChoice> | undefined): ClassHit | null {
  const rest = tidy(words);
  if (rest === "") return null;
  const plain = undot(rest).toLowerCase();
  const key = wordsKey(plain);
  const choice = choices?.get(key);
  if (validChoice(choice)) {
    if (choice.kind === "numbered") return { kind: "numbered", level: choice.level, numerals: null, chosen: true };
    const short = choice.shortName === undefined ? null : tidy(choice.shortName);
    return { kind: "chosen", key, level: choice.level, words: rest, shortName: short || null };
  }
  let m = /^(\d{1,2})\s*(?:st|nd|rd|th)?$/.exec(plain);
  if (m) {
    const n = Number(m[1]);
    return n >= 1 && n <= 12 ? { kind: "numbered", level: n, numerals: "numbers", chosen: false } : null;
  }
  m = /^(xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)\s*(?:st|nd|rd|th)?$/.exec(plain);
  if (m) return { kind: "numbered", level: ROMAN.indexOf(m[1]!) + 1, numerals: "roman", chosen: false };
  const word = CARDINALS.indexOf(key) >= 0 ? CARDINALS.indexOf(key) : ORDINALS.indexOf(key);
  if (word >= 0) return { kind: "numbered", level: word + 1, numerals: null, chosen: false };
  const before = BEFORE_CLASS_ONE.get(key);
  return before === undefined ? null : { kind: "known", level: before.level, words: rest, family: before.family };
}

/**
 * Whether words are a Class and nothing more, read by Rahat itself or by an
 * answer it holds, as the Class words of a `withSection` answer are read
 * (readClassAndSection): how a model's answer for them is checked
 * (lib/adapting/student-layout.ts).
 */
export function readsAsClass(words: string, choices?: ReadonlyMap<string, ClassChoice>): boolean {
  return readClassOnly(withoutPrefix(words).rest, choices) !== null;
}

/** Whether words are a Class known by its name and nothing more ("Prep", "Nursery", one the Rahat team named), not one of Class I to XII. */
export function readsAsNamedClass(words: string, choices?: ReadonlyMap<string, ClassChoice>): boolean {
  const hit = readClassOnly(withoutPrefix(words).rest, choices);
  return hit !== null && hit.kind !== "numbered";
}

/**
 * The Class that words name and nothing more, as Rahat reads it by itself:
 * one key for every way of writing one Class ("Class VIII", "8th" and
 * "Std. 8"; "LKG" and "Junior KG"). Null for words that say more or anything
 * else: "XI Science" is not simply Class XI.
 */
export function plainClass(words: string): string | null {
  const hit = readClassOnly(withoutPrefix(words).rest, undefined);
  if (hit === null || hit.kind === "chosen") return null;
  return hit.kind === "numbered" ? String(hit.level) : hit.family;
}

/** Whether words are a Class, alone or with its Section, as a Class cell is read ("VIII", "8B", "XA", "VIII-B", "LKG Rose"). */
export function readsAsClassCell(words: string, choices?: ReadonlyMap<string, ClassChoice>): boolean {
  return readClassAndSection(words, choices, "any") !== null;
}

/** True where the Rahat team's answer, not Rahat's own reading, says which Class the words are. */
function answered(hit: ClassHit): boolean {
  return hit.kind === "chosen" || (hit.kind === "numbered" && hit.chosen);
}

/** A cell's words one by one: whatever lies between spaces, dashes, slashes, commas, colons and brackets. */
const WORD = /[^\s\-–—/_,:()[\]]+/g;
/** A number or a Roman numeral on its own. */
const NUMERAL = /^(\d+|[ivx]+)$/i;
/** Quotes and dots around a word: 'B', "B", B. */
const AROUND = /^['"‘’“”.]+|['"‘’“”.]+$/g;
const CLASS_OR_SECTION_WORD = new RegExp(`^(${CLASS_WORD}|${SECTION_WORD})$`, "i");

/**
 * The Section's words among those that follow a Class in one cell. What only
 * repeats the cell is left out: the word for Class or Section ("8th Class",
 * "8-B Sec"), the quotes or the dot around a letter ("VIII 'B'", "VIII-B."),
 * and the Class again in words or in the other numerals ("8 (Eight)",
 * "VIII (8)"). Null when nothing is left: the cell holds a Class alone.
 */
function sectionAfter(tokens: readonly string[], hit: ClassHit): string | null {
  const kept = tokens
    .map((t) => t.replace(AROUND, ""))
    .filter((t) => t !== "" && !CLASS_OR_SECTION_WORD.test(t))
    .filter((t) => {
      if (hit.kind !== "numbered") return true;
      const again = readClassOnly(t, undefined);
      return !(again && again.kind === "numbered" && again.level === hit.level && again.numerals !== hit.numerals);
    });
  const said = kept.join(" ");
  return kept.length === 0 || sectionName(said) === null ? null : said;
}

type ClassFound = {
  hit: ClassHit;
  /** The Section's words; null when the cell holds a Class alone. */
  section: string | null;
  /** The school's word for Class, where the cell uses one. */
  word: ClassWord | null;
  /** The Class's own words as the cell writes them ("VIII" of "Std. VIII-B"). */
  as: string;
  /** True where the Rahat team's answer for the whole words names the Section too: it is theirs, not Rahat's reading. */
  said?: true;
};

/**
 * Which glued forms a cell may be read in. A Class cell takes them all
 * ("8B", "XA", "viiic", "LKGA"). A cell that may be a child's name takes a
 * numeral and a letter only where the numeral is in capitals ("XA", never
 * "Via"). A Section cell takes only a number and a letter ("8B"): "Ivy" in
 * Class IV is the Section Ivy, not Section Y.
 */
type Glued = "any" | "capitals" | "numbers";

/**
 * A cell that may hold a Class and its Section together ("8-B", "VIII B",
 * "10A", "XI Science", "KG-1 Rose"): the Class is the longest run of leading
 * words that is one, and the rest is the Section as written. "XI" is Class
 * XI, never Class X's Section I: a cell that is a Class as a whole is read
 * as one. The school's word for Class may come first or last ("Std. VIII",
 * "8th Class"). A Class known by its name with a numeral after it ("Prep-II",
 * "Nursery 2") is not read: the numeral is as likely the rest of the Class's
 * name as a Section. Glued forms are read only where they can be read one
 * way: a number or a Roman numeral and one letter ("8B", "XA"), where that
 * letter is not itself a numeral's.
 */
function readClassAndSection(words: string, choices: ReadonlyMap<string, ClassChoice> | undefined, glued: Glued = "any"): ClassFound | null {
  const { rest, word } = withoutPrefix(words);
  if (rest === "") return null;
  // The Rahat team said which of these words are the Class and what the Section is called.
  const told = choices?.get(wordsKey(undot(rest)));
  if (told?.kind === "withSection" && typeof told.classWords === "string" && (told.section === null || typeof told.section === "string")) {
    const own = withoutPrefix(told.classWords);
    const hit = readClassOnly(own.rest, choices);
    if (!hit) return null;
    const section = told.section === null ? null : tidy(told.section);
    return { hit, section: section === null || isBlank(section) ? null : section, word: word ?? own.word, as: own.rest, said: true };
  }
  const whole = readClassOnly(rest, choices);
  const found = [...rest.matchAll(WORD)];
  const tokens = found.map((m) => m[0]);
  /** The longest run of leading words that is a Class, with the words after it as its Section. */
  const leading = (): ClassFound | null => {
    for (let k = tokens.length - 1; k >= 1; k--) {
      // The leading words as the cell writes them: "KG-1" of "KG-1 Rose".
      const as = rest.slice(found[0]!.index, found[k - 1]!.index + tokens[k - 1]!.length);
      const hit = readClassOnly(as, choices);
      if (!hit) continue;
      if (hit.kind === "known" && NUMERAL.test(tokens[k]!)) return null;
      const after = tokens.slice(k);
      const last = after[after.length - 1]!.replace(AROUND, "").toLowerCase();
      return { hit, section: sectionAfter(after, hit), word: word ?? PREFIX_WORDS.get(last) ?? null, as };
    }
    return null;
  };
  if (whole) {
    // The Rahat team said the whole cell is one of Class I to XII, and its leading words are that Class already
    // ("8th Rose", answered as Class 8): the words after them are its Section, not lost.
    if (whole.kind === "numbered" && whole.chosen) {
      const split = leading();
      if (split && split.hit.kind === "numbered" && split.hit.level === whole.level) return { ...split, hit: { ...split.hit, chosen: true } };
    }
    return { hit: whole, section: null, word, as: rest };
  }
  const split = leading();
  if (split) return split;
  if (tokens.length === 1) {
    const one = undot(tokens[0]!.replace(AROUND, ""));
    const as = one.slice(0, -1);
    const letter = one.slice(-1);
    let m = /^(\d{1,2})(?:st|nd|rd|th)?[a-z]$/i.exec(one);
    if (m) {
      const hit = readClassOnly(m[1]!, undefined);
      if (hit) return { hit, section: letter, word, as };
    }
    if (glued === "numbers") return null;
    m = (glued === "any" ? /^(xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)[a-hj-uwyz]$/i : /^(XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)[A-HJ-UWYZa-hj-uwyz]$/).exec(one);
    if (m) return { hit: { kind: "numbered", level: ROMAN.indexOf(m[1]!.toLowerCase()) + 1, numerals: "roman", chosen: false }, section: letter, word, as };
    m = (glued === "any" ? /^(lkg|ukg)[a-z]$/i : /^(LKG|UKG)[A-Za-z]$/).exec(one);
    if (m) return { hit: { kind: "known", ...BEFORE_CLASS_ONE.get(m[1]!.toLowerCase())!, words: m[1]!.toUpperCase() }, section: letter, word, as: m[1]!.toUpperCase() };
  }
  return null;
}

/** Words a list writes where it names no one Section: every Section ("All", "--All--", "All Sections"), none chosen ("--Select--", "N/A"). */
const NO_ONE_SECTION = new Set(["all", "all sections", "all section", "select", "select section", "none", "na", "n a", "nil", "tba", "unassigned", "not assigned"]);
/** True for words that name several Sections at once, a filter's or a range's: "A to D", "A, B", "A-D", "A & B". */
function severalSections(key: string): boolean {
  const letters = key.split(" ").filter((w) => w !== "to" && w !== "and" && w !== "or");
  return letters.length > 1 && letters.every((w) => /^\p{L}$/u.test(w));
}

/**
 * A Section's name as Rahat writes it, from a Section cell: without the word
 * "Section" before or after it ("Sec. B", "B Section"), without the quotes,
 * brackets or dot around it, and a single letter as a capital. Null for an
 * empty cell, and for words that name no one Section ("All", "--Select--",
 * "A to D"): a school system's filter line says which Sections a list was
 * made from, never a child's (#1043).
 */
function sectionName(words: string): string | null {
  let t = tidy(words);
  for (;;) {
    const was = t;
    t = t.replace(AROUND, "").trim();
    if (/^\([^()]*\)$/.test(t) || /^\[[^[\]]*\]$/.test(t)) t = t.slice(1, -1).trim();
    t = t.replace(new RegExp(`^(${SECTION_WORD})(?![a-z])\\s*\\.?\\s*[-:]?\\s*`, "i"), "");
    t = t.replace(new RegExp(`(?<![a-z])\\s*[-:]?\\s*(${SECTION_WORD})\\.?$`, "i"), "");
    if (t === was) break;
  }
  if (isBlank(t)) return null;
  const key = wordsKey(t);
  if (NO_ONE_SECTION.has(key) || severalSections(key)) return null;
  return /^[a-z]$/.test(t) ? t.toUpperCase() : t;
}

/** A Section's words with the word "Section" before them, in a cell of their own: "Section : A", "Sec. B", "Division Rose". */
const SECTION_PREFIX = new RegExp(`^(${SECTION_WORD})(?![a-z])\\s*\\.?\\s*[-:]?\\s*`, "i");
/** Words that follow a Class in a title or a count and are never a Section's name: "Class X Students", "Class VIII List". */
const NOT_A_SECTION = new Set(["student", "students", "pupil", "pupils", "children", "list", "register", "record", "records", "strength", "total", "boys", "girls", "teacher", "details", "report", "attendance", "nominal", "roll", "data", "sheet", "page", "session", "year"]);

/**
 * Whether the words after a Class in a heading are a Section's name Rahat
 * takes without being told: one word ("B", "Rose", "Science") that is not a
 * title's or a count's ("Class X Students", "Class VIII List"), not a number
 * ("Class 1-8") and not another Class ("Class I-XII"; the letter I alone is
 * a Section, the ninth of a large school's). Anything else waits for the
 * Rahat team: "Class VIII-B Student List" is not Section "B Student List".
 */
function plainSection(section: string): boolean {
  const key = wordsKey(section);
  if (key === "" || key.includes(" ") || NOT_A_SECTION.has(key) || /^\p{N}+$/u.test(key)) return false;
  return key === "i" || readClassOnly(key, undefined) === null;
}

/** A parent's cell that says only that the parent has died, with no name. */
const ONLY_LATE = /^(late|expired|deceased|died|dead|demised|no more|passed away|swargiya|swargeeya|svargiya|swargvasi|स्व|स्वर्गीय)$/;

/** The words a register puts before a name: "Shri", "Smt.", "Mr.", "Dr.". Board registration reads them too. */
export const NAME_TITLES = ["shriman", "shrimati", "srimati", "shri", "sri", "sh", "smt", "mrs", "mr", "ms", "miss", "dr", "prof", "er", "adv", "kumari", "km", "श्रीमती", "श्री"] as const;
const TITLE = NAME_TITLES.join("|");
/** "Late" as a register writes it before a name, in English or Hindi: "Late", "Swargiya", "Sw.", "स्व.". The short forms count only with their dot. */
const LATE = "late|swargiya|swargeeya|svargiya|swargvasi|स्वर्गीय|sw\\.|swa\\.|स्व\\.|स्व०";
/** The words a register writes after a name for a parent who has died. */
const DIED = "late|expired|deceased|died|dead|demised|passed away|no more";
/** "Late" at the start of the cell, with or without brackets, before or after a title: "Late Shri Anil Jain", "(Late) Anil Jain", "Sh. Late Ramesh Kumar". */
const LATE_FIRST = new RegExp(`^(?:(?:${TITLE})(?![\\p{L}\\p{M}])[.\\s]*)*[([]?\\s*(?:${LATE})(?![\\p{L}\\p{M}\\p{N}])`, "iu");
/** "Lt." before a civil title is "Late" ("Lt. Sh. Ram Kumar"); before a name it may be a Lieutenant, and is left as written. */
const LT_FIRST = new RegExp(`^lt\\.?\\s+(?:${TITLE})(?![\\p{L}\\p{M}])`, "iu");
/** A bracket at the end that starts with the word, whatever follows it: "(Late)", "(Expired in 2021)", "[Died 2020]". */
const DIED_IN_BRACKETS = new RegExp(`[([]\\s*(?:${DIED})(?![\\p{L}\\p{M}])[^()[\\]]*[)\\]]?\\s*$`, "iu");
/** The word after a dash or a comma at the end, whatever follows it: "Ramesh Kumar - Late", "Ramesh Kumar, Expired 2021". */
const DIED_AFTER = new RegExp(`[-\u2013\u2014,]\\s*(?:${DIED})(?![\\p{L}\\p{M}])[^()[\\]]*$`, "iu");
/** "Expired" or "Deceased" as the last word, which no name is: "Ramesh Kumar Expired". "Late" alone at the end may be a surname, and stays. */
const DIED_LAST = /\s(expired|deceased)\.?$/i;

/**
 * A parent's cell that says the parent has died, as a school's register
 * writes it: "Late Shri Anil Jain", "Sh. Late Anil Jain", "(Late) Anil
 * Jain", "Anil Jain (Late)", "Anil Jain (Expired in 2021)", "Anil Jain -
 * Late", or only "Late", "Expired" or "Deceased". True for those; a name that
 * only starts with the letters ("Lateef", "Lata") or ends with them ("Anita
 * Late") is a living parent's.
 */
function saysLate(words: string): boolean {
  const t = tidy(words);
  if (ONLY_LATE.test(wordsKey(t))) return true;
  return LATE_FIRST.test(t) || LT_FIRST.test(t) || DIED_IN_BRACKETS.test(t) || DIED_AFTER.test(t) || DIED_LAST.test(t);
}

/** A name as a cell writes it: what stands before it ("Late Shri"), the name alone, and the words after it that say the parent has died ("(Late)"). */
export type NameParts = { before: string; name: string; after: string };

const ALL_TITLES = new Set<string>(NAME_TITLES);
/** Titles that stand beside another: "Dr Mrs", "Prof Dr". Two others never do, so "MR KM NAIR" is one title and initials. */
const PROFESSIONS = new Set(["dr", "prof", "er", "adv"]);
const LATE_WORDS = new Set(LATE.split("|").map((w) => w.replace("\\.", ".")));
const DIED_WORDS = new Set(DIED.split("|"));
/** The words of a day beside its numbers: "in 2021", "on 3rd May 2021". A run of them with no number is no day: "June" is a name. */
const DAY_WORDS = new Set(
  "in on since the of year dated january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec".split(" "),
);
/** What a cell keeps in place of a name, beside isBlank()'s own "NA", "Nil" and "Not available". */
const NOT_KNOWN = /^(not applicable|not known|unknown|nill|null)$/;
const CAPITALS = /^\p{Lu}{2,3}$/u;

/**
 * Tells a name from what a register writes round it, word by word: the given
 * titles, "Late" or "Expired" and its day before the name; "(Late)", "- Late"
 * or "Expired 2021" after it, and a number. A cell with nothing but such words ("Late",
 * "(Expired in 2021)", "Shri (Late)"), or that says there is none ("NA"), has
 * no name, and all of it is the `after`. "Kumari" alone is a name.
 *
 * Two or three capitals after a title are the name's initials ("Mr. MS Nair"),
 * unless both can be titles and a whole name follows ("DR MS LATA NAIR").
 * `initials` are the titles this person never has, which in capitals are
 * always initials: a father is no "MS".
 *
 * Board registration reads names with it, since the board takes the name
 * alone; each caller says which titles are no part of its names.
 */
export function namePartsWith(titles: readonly string[], initials: readonly string[] = []): (words: string) => NameParts {
  const own = new Set(titles);
  const never = new Set(initials);
  return (cell) => {
    const t = tidy(cell);
    const words = [...t.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({ text: m[0], key: m[0].toLowerCase(), at: m.index, end: m.index + m[0].length }));
    const allCapitals = !/\p{Ll}/u.test(t);
    const key = (i: number) => words[i]?.key ?? "";
    const isNumber = (i: number) => /^\p{N}/u.test(key(i));
    /** How many words at i say that the parent has died: 2 for "passed away". */
    const died = (i: number): number => {
      if (DIED_WORDS.has(`${key(i)} ${key(i + 1)}`)) return 2;
      if (DIED_WORDS.has(key(i)) || LATE_WORDS.has(key(i)) || (t[words[i]!.end] === "." && LATE_WORDS.has(`${key(i)}.`))) return 1;
      // "Lt." is "Late" before a title, and a short form with nothing after it is no name.
      return key(i) === "lt" ? Number(ALL_TITLES.has(key(i + 1))) : Number(i === words.length - 1 && /^(sw|स्व)$/.test(key(i)));
    };
    /** Where the day that starts at i ends: i itself when none does. */
    const dayFrom = (i: number): number => {
      let end = i;
      let j = i;
      for (; j < words.length && (isNumber(j) || DAY_WORDS.has(key(j))); j += 1) if (isNumber(j)) end = j + 1;
      return end > i && j === words.length ? j : end;
    };
    /** Where the day that ends the cell starts: the cell's end when none does. */
    const lastDay = (from: number): number => {
      let i = words.length;
      while (i > from && (isNumber(i - 1) || DAY_WORDS.has(key(i - 1)))) i -= 1;
      return dayFrom(i) === words.length ? i : words.length;
    };
    const isTitle = (i: number, before: string | null): boolean => {
      const w = words[i]!;
      if (!own.has(w.key) || /^['\u2019-]\p{L}/u.test(t.slice(w.end))) return false;
      const after = words.length - i - 1;
      if (!CAPITALS.test(w.text) || after === 0) return true;
      if (never.has(w.key)) return false;
      if (before === null || w.key === "smt" || w.key === "mrs") return true;
      return allCapitals && after > 1 && (PROFESSIONS.has(before) || PROFESSIONS.has(w.key));
    };

    let first = 0;
    let title: string | null = null;
    while (first < words.length) {
      const said = died(first);
      if (said > 0) first = dayFrom(first + said);
      else if (isTitle(first, title)) {
        title = key(first);
        first += 1;
      } else break;
    }

    // Nothing but such words: only "Kumari" may still be the name.
    if (first === words.length) {
      const kumari = words.findLast((w) => w.key === "kumari");
      if (!kumari) return { before: "", name: "", after: t };
      return { before: roundOnly(t.slice(0, kumari.at)), name: kumari.text, after: roundOnly(t.slice(kumari.end)) };
    }

    // After the name: a word that says so behind a bracket, a dash or a comma, whatever follows it; or one that ends the cell, with its day.
    let last = words.findIndex((w, i) => i > first && died(i) > 0 && /[([,\u2013\u2014-]\s*$/.test(t.slice(0, w.at)));
    if (last < 0) {
      const day = lastDay(first + 1);
      const said = [day - 2, day - 1].find((i) => i > first && died(i) === day - i);
      // "Late" alone at the end may be a surname ("Anita Late"); a year or a number after a name is no part of it.
      last = said !== undefined && (key(said) !== "late" || day < words.length) ? said : day;
    }
    const nameEnd = words[last - 1]!.end;
    const name = t.slice(words[first]!.at, nameEnd);
    if (!/\p{L}/u.test(name) || isBlank(wordsKey(name)) || NOT_KNOWN.test(wordsKey(name))) return { before: "", name: "", after: t };
    return { before: roundOnly(t.slice(0, words[first]!.at)), name, after: last < words.length ? roundOnly(t.slice(nameEnd)) : "" };
  };
}

/** The words before or after a name, without the dashes, commas and open bracket that part them from it. */
const roundOnly = (words: string) => words.replace(/^[\s.,:\u2013\u2014-]+/, "").replace(/[\s,:([\u2013\u2014-]+$/, "");

/** One Class of a list is the same Class however it is written: "8", "VIII" and "Class 8th"; "KG-1" and "LKG". */
function identityOf(hit: ClassHit): string {
  return hit.kind === "chosen" ? `w:${hit.key}` : `l:${hit.level}`;
}

const slug = (key: string) => key.replace(/\s+/g, "-");

function classIdOf(hit: ClassHit): string {
  if (hit.kind === "chosen") return `class-w-${slug(hit.key)}`;
  return `class-${hit.level < 0 ? `m${-hit.level}` : hit.level}`;
}

// ─── what a reading holds ────────────────────────────────────────────────────

/** One parent or guardian a row names. */
export type ParentRead = {
  who: Parent;
  name: string;
  /** "father", "mother", or the relation the list gives for a guardian ("grandmother"); "guardian" when it gives none. */
  relation: string;
  phone: string | null;
  email: string | null;
};

/**
 * A father, a mother or a guardian the list marks as having died ("Late Shri
 * Anil Jain", "Expired"): their words as the list writes them. They get no
 * record of their own, and no phone or email.
 */
export type LateParent = { who: Parent; name: string };

/** One child's row as the list gives it, read. */
export type StudentRow = {
  /** The row's number in the sheet as Excel shows it, counted from 1. */
  row: number;
  /** The import record's id: the admission number as Rahat compares it, or the row when the list has none. */
  id: string;
  name: string | null;
  admissionNo: string | null;
  rollNo: string | null;
  /** The Class as the list writes it, in the row or in the group heading above it. */
  classWords: string | null;
  /** The ids of the Class and Section records the row is in; null when Rahat cannot read them. */
  classId: string | null;
  sectionId: string | null;
  dateOfBirth: string | null;
  admittedOn: string | null;
  /** Where the admission day came from: the list, or the day the Rahat team named for children whose row gives none. */
  admittedOnFrom: "list" | "chosen" | null;
  /** The Class record the child was admitted into. */
  classOnAdmission: string | null;
  parents: ParentRead[];
  /** The parents the list marks as having died: none of them is in `parents`. */
  late: LateParent[];
};

/** Why a row cannot become records. */
export type RowProblem =
  | { row: number; kind: "noName" }
  | { row: number; kind: "longName"; words: string }
  /** Words in the name column that hold a number, a colon or a sign: not a child's name as Rahat can write it. */
  | { row: number; kind: "name"; words: string }
  /**
   * A row that is not a child's: one cell alone that is not a Class's heading
   * Rahat knows, a cell that ends in a colon, or a footer's words ("Class
   * Teacher", "Prepared by"). It makes no child, and the rows under it are
   * not placed by the heading above it.
   */
  | { row: number; kind: "notAChild"; words: string }
  | { row: number; kind: "noClass" }
  /** Words Rahat cannot read as a Class, in the Class column or the "admitted in" column. */
  | { row: number; kind: "class"; heading: string; words: string }
  /** A named Class whose name is over 40 characters. */
  | { row: number; kind: "longClass"; words: string }
  /** A named Class whose name is over 12 characters and has no short name for its Section labels yet. */
  | { row: number; kind: "classShortName"; words: string }
  /** Two Classes of the list would get the same name or the same short name: the Rahat team gives one another. */
  | { row: number; kind: "sameClassName"; words: string }
  /** The Class cell names one Section and the Section column another, or the heading above names a Section of one Class and the row's own cells another Class. */
  | { row: number; kind: "twoSections"; words: string; section: string }
  /** No Section, in a Class whose other rows name theirs. */
  | { row: number; kind: "noSection" }
  | { row: number; kind: "longSection"; words: string }
  | { row: number; kind: "day"; heading: string; words: string }
  /** No admission day in the row, and the Rahat team has named none for such rows. */
  | { row: number; kind: "noAdmissionDay" }
  | { row: number; kind: "bornAfterAdmission" }
  | { row: number; kind: "longAdmissionNo"; words: string }
  | { row: number; kind: "sameAdmissionNo"; admissionNo: string }
  | { row: number; kind: "longRollNo"; words: string }
  | { row: number; kind: "longParentName"; who: Parent; words: string }
  | { row: number; kind: "longRelation"; words: string }
  | { row: number; kind: "phone"; heading: string; words: string }
  | { row: number; kind: "email"; heading: string; words: string };

/** What Rahat noticed that does not stop a row: the Rahat team reads each once. */
export type RowNote =
  /** A row that names the Class and Section of the rows under it, not a child. */
  | { kind: "group"; row: number; words: string }
  /**
   * A column Rahat was not told to read holds the Class or the Section in
   * words in these children's rows ("Batch", with cells such as "Class
   * VIII-B"): none of them is placed until the Rahat team says what the
   * column holds.
   */
  | { kind: "classColumn"; heading: string; rows: number[] }
  /** A row that counts children ("Total", "No. of girls" beside a number), left out. */
  | { kind: "total"; row: number; words: string }
  /** The children whose admission day is the one the Rahat team named, not the list's. */
  | { kind: "admittedOnChosen"; rows: number[] }
  /** Admitted before this session began, and the list does not say into which Class: the Class they are in now is written. */
  | { kind: "classOnAdmission"; rows: number[] }
  /** A phone or an email the list does not say whose it is, in a row that names two parents, or none, or one who has another of their own: left off. */
  | { kind: "contactOfWhom"; what: "phone" | "email"; rows: number[] }
  /** Another phone or email for a parent the guardian column names again: the parent's own is kept and this one left off. */
  | { kind: "secondContact"; what: "phone" | "email"; rows: number[] }
  /** A phone or an email for a parent the row does not name: left off. */
  | { kind: "contactNoName"; who: Parent; rows: number[] }
  /** A phone that is nobody's (one digit repeated, or the digits in order), typed where the office had no number: left off. */
  | { kind: "placeholderPhone"; rows: number[] }
  /** A parent the list marks as having died ("Late ...", "Expired"): no record of their own, and any phone or email in their columns left off. */
  | { kind: "lateParent"; rows: number[] }
  /** Children whose row names no living parent or guardian. */
  | { kind: "noParent"; rows: number[] }
  /** One parent record for these children: the same name, and the same phone or email. */
  | { kind: "sameParent"; name: string; rows: number[] }
  /** One email on two people's records (a father's and a mother's, or two families'): only one of them can sign in with it. */
  | { kind: "sameEmail"; rows: number[] }
  /** The same father's and mother's names with nothing else to join them by: they may be one family, and are not joined. */
  | { kind: "maybeSiblings"; rows: number[] }
  /** The same name twice in one Section, or with the same date of birth: perhaps one child entered twice. */
  | { kind: "sameName"; name: string; rows: number[] };

/** One Class of the list, as Rahat read it, for the Rahat team to check. */
export type ClassReading = {
  id: string;
  /** Every way the list writes it. */
  spellings: string[];
  name: string;
  shortName: string;
  level: number | null;
  /** Read from its numeral, from a name Rahat knows, or placed by the Rahat team. */
  placedBy: "numeral" | "name" | "chosen";
  /** Its Sections' names in the list's order; null is the one unnamed Section of a Class with no others. */
  sections: (string | null)[];
  rows: number[];
};

/** Words in a Class column that Rahat cannot read, for the Rahat team to place once for every row that holds them. */
export type UnreadClass = { words: string; key: string; rows: number[] };

/** The import format's records (docs/school-import-format.md); a field not known is left out. */
export type ClassRecord = { id: string; name: string; short_name: string; level: number | null; order: number };
export type SectionRecord = { id: string; session: string; class: string; name: string | null };
export type ChildRecord = {
  id: string;
  full_name: string;
  admission_no?: string;
  date_of_birth?: string;
  father_name?: string;
  mother_name?: string;
  admitted_on: string;
  class_on_admission: string;
  /** The Rahat team named the day for a row that gave none (#1895): a certificate asks the office to check it. */
  admitted_on_filled_in?: true;
  /** The list said nothing of the Class the child joined, so Rahat wrote a guess (#1895): a certificate leaves it empty. */
  class_on_admission_filled_in?: true;
};
export type PlaceRecord = { id: string; child: string; section: string; from: string; roll_no?: string };
export type GuardianRecord = { id: string; full_name: string; phone?: string; email?: string };
export type GuardianLinkRecord = { id: string; child: string; guardian: string; relation: string; primary_contact?: true };

export type StudentListReading = {
  children: StudentRow[];
  /** The rows that fit, as import records: only the Classes and Sections those rows are in. */
  records: {
    classes: ClassRecord[];
    sections: SectionRecord[];
    children: ChildRecord[];
    places: PlaceRecord[];
    guardians: GuardianRecord[];
    guardian_links: GuardianLinkRecord[];
  };
  problems: RowProblem[];
  notes: RowNote[];
  classes: ClassReading[];
  unread: UnreadClass[];
  /** True when the list has more rows than are read. */
  cutShort: boolean;
  /** The phones and emails that are nobody's in particular, since rows naming different people carry them (the school's own, an agent's) or a row does not say whose they are, a row that does not fit included: no parent is known by one. */
  sharedContacts: string[];
};

export type ReadOptions = {
  /** The session the children's places are in, named by the Rahat team: the id its record has in the package, and its first day. */
  session: { id: string; startsOn: string };
  /** The day the Rahat team names as the admission day of every child whose row gives none. Without it those rows do not fit. */
  admittedOn?: string;
  /**
   * The Rahat team's answer for a Class's words, by classKey() of the whole
   * cell or of its leading words ("prep ii" for "Prep-II A"). An answer for
   * a heading's words also says they are a heading: "8th rose" answered as
   * Class 8 is Class 8, Section Rose, since one plain word follows the
   * Class. Where more follows ("Class VIII-B Student List"), only an answer
   * that names the Section (`withSection`) places the children under it;
   * and a row held back as a possible heading that names no Class is
   * answered `none`: it ends nothing, and where it holds a name it is read
   * as a child's row.
   */
  classes?: ReadonlyMap<string, ClassChoice>;
  /** The Class and Section the whole sheet is for, when its name or title says so ("VIII-B") and its rows do not. */
  under?: string;
  /** The school's word for Class, when the list does not use one ("Grade 8" says Grade). "Class" when neither says. */
  classWord?: ClassWord;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The words a footer or a lone cell is shown with, at most. */
const SHOWN_CHARS = 80;

/** Words in the name column that are not a child's name: a number, a colon or a sign in them. */
function notAName(words: string): boolean {
  return /[\p{N}:;=@]/u.test(words);
}

/** The words a list's footer starts with: "Prepared by", "Signature of Principal", "Class Teacher". */
function isFooter(words: string): boolean {
  return /^((prepared|checked|verified|compiled|submitted|approved|signed|certified) by|signature|sign|class teacher|principal|head ?master|head ?mistress|remarks?)( |$)/.test(headingKey(words));
}

/** The words a row that counts a list's children starts with: "Total", "Grand Total", "No. of Boys", "Strength". */
function isTotal(words: string): boolean {
  return /^((grand|sub) )?totals?( |$)|^(no|number) of (students|pupils|children|boys|girls)( |$)|^(boys|girls|strength)$/.test(headingKey(words.replace(/\./g, "")));
}

/** A whole number a spreadsheet wrote as a decimal ("1234.0", "1234.00"), as the number. */
function whole(words: string): string {
  return words.replace(/^(\d+)\.0+$/, "$1");
}

/**
 * Every child's row under the headings (row `headings`, counted from 0).
 * Empty rows, a repeat of the headings or of the list's title (a list printed
 * page by page) and a row of totals are not children. A row that only names
 * a Class and Section ("Class VIII-B"), or only a Section of the Class named
 * above it ("Section B"), says where the rows under it belong, for a list
 * kept Section by Section; so does such a row above the headings. Any other
 * row with one cell of words, and a footer ("Class Teacher: ..."), makes no
 * child and is named, and the rows under it are no longer placed by the
 * heading above it: it may be the next Section's heading, written a way
 * Rahat does not know. A row with no letter in it (a page's number, the
 * column numbers under the headings, a struck-out row of dashes) is named
 * and ends nothing, unless it is one cell holding a Class's number ("8").
 */
export function readStudentList(rows: readonly (readonly string[])[], headings: number, columns: readonly Column[], options: ReadOptions): StudentListReading {
  const at = (role: ColumnRole) => columns.find((c) => c.role === role)?.index ?? null;
  const index = Object.fromEntries(COLUMN_ROLES.map((r) => [r, at(r)])) as Record<ColumnRole, number | null>;
  const headingOf = (role: ColumnRole) => columns.find((c) => c.role === role)?.heading ?? role;
  const headingKeys = (rows[headings] ?? []).map((w) => headingKey(w));
  const choices = options.classes;
  const sessionStart = DAY.test(options.session.startsOn) ? options.session.startsOn : null;
  const chosenDay = options.admittedOn !== undefined && DAY.test(options.admittedOn) ? options.admittedOn : null;

  const problems: RowProblem[] = [];
  const notes: RowNote[] = [];

  const body = rows.slice(headings + 1);
  const cutShort = body.slice(STUDENT_LIST_MAX_ROWS).some((cells) => cells.some((w) => tidy(w) !== ""));
  const read = body.slice(0, STUDENT_LIST_MAX_ROWS);
  const cellOf = (cells: readonly string[], role: ColumnRole) => {
    const c = index[role];
    if (c === null) return "";
    const words = tidy(cells[c] ?? "");
    return isBlank(words) ? "" : words;
  };
  const nameOf = (cells: readonly string[]) => (index.name !== null ? cellOf(cells, "name") : NAME_PARTS.map((r) => cellOf(cells, r)).filter(Boolean).join(" "));
  /**
   * True where a row holds what only a child's row does, in the column for
   * it: a day, a phone, an email, a parent's name, or a number in the roll
   * number or admission number column. `left` are cells already read as a
   * heading's Class or Section, which say nothing of a child.
   */
  const holdsAChild = (cells: readonly string[], left: ReadonlySet<number> = new Set()): boolean => {
    const cell = (role: ColumnRole) => (index[role] !== null && left.has(index[role]!) ? "" : cellOf(cells, role));
    const day = (["dateOfBirth", "admittedOn"] as const).some((role) => {
      const found = cell(role) === "" ? null : readDay(cell(role));
      return found !== null && found !== "bad";
    });
    const phone = (["phone", "fatherPhone", "motherPhone", "guardianPhone"] as const).some((role) => {
      const found = readPhone(cell(role));
      return found !== null && found !== "bad";
    });
    const email = (["email", "fatherEmail", "motherEmail", "guardianEmail"] as const).some((role) => EMAIL_REGEX.test(cell(role)));
    const parent = (["fatherName", "motherName", "guardianName"] as const).some((role) => {
      const said = cell(role);
      if (Array.from(said.replace(/[^\p{L}]/gu, "")).length < 2 || notAName(said) || isFooter(said)) return false;
      return withoutPrefix(said).word === null && !SECTION_PREFIX.test(said) && readClassAndSection(said, choices, "capitals") === null;
    });
    // A number of the child's own, not a label's ("Strength: 42" in the cell under "Adm No").
    const number = (["rollNo", "admissionNo"] as const).some((role) => /\p{N}/u.test(cell(role)) && !/[:：=]/.test(cell(role)));
    return day || phone || email || parent || number;
  };
  /** The columns whose words are a person's name, a Class or a Section in a child's own row: a Class's numeral there is not a heading's. */
  const OWN_WORDS: ReadonlySet<ColumnRole> = new Set<ColumnRole>(["name", "firstName", "middleName", "lastName", "fatherName", "motherName", "guardianName", "guardianRelation", "class", "section", "admittedClass"]);
  const roleAt = (c: number): ColumnRole => columns.find((col) => col.index === c)?.role ?? "skip";
  /** True where a cell's words are a Class, with or without a Section of one plain word, in letters ("IX", "VIII-B", "LKG"): never a bare number, and never a number with more after it ("V/2019/014"). */
  const isAClass = (words: string): boolean => {
    const said = withoutAsides(tidy(words));
    if (!/\p{L}/u.test(said)) return false;
    const found = readClassAndSection(said, choices, "capitals");
    if (!found) return false;
    const section = found.section === null ? null : sectionName(found.section);
    return section === null || found.said === true || plainSection(section);
  };
  /** True where a cell outside a child's own words holds a Class in words: what a heading kept across cells looks like. `first` asks it of the row's first filled cell only. */
  const namesAClass = (cells: readonly string[], first = false): boolean => {
    const held = cells.slice(0, STUDENT_LIST_MAX_COLUMNS);
    const at = held.findIndex((w) => tidy(w) !== "");
    return held.some((w, c) => (!first || c === at) && !OWN_WORDS.has(roleAt(c)) && isAClass(w));
  };

  /**
   * True where a cell in the admission or roll number column is a child's own
   * number that starts with a short word for Class or Section ("STD001",
   * "SEC-101", "STD/2024/001", "STD 001", "Div. 12"), never a heading: where
   * most of the column's numbers start with that same word. A heading kept in
   * that column ("Class-8th" | "Mrs Rao", "Std 8" | "B") starts with a word
   * the children's numbers do not, and is still read as one.
   */
  const ID_SHAPE = /^(\p{L}+)\.?\s*[-/]?\s*\d/u;
  /** The word most of a number column's cells start with, by column (filled in with the columns below). */
  const idWord = new Map<number, string>();
  const childsNumber = (c: number, w: string) => {
    if (roleAt(c) !== "admissionNo" && roleAt(c) !== "rollNo") return false;
    const shape = ID_SHAPE.exec(tidy(w));
    return shape !== null && idWord.get(c) === shape[1]!.toLowerCase();
  };
  /** The heading the rows under it belong to: its words, and what Rahat read in them; null where it could not. */
  type Group = { words: string; found: ClassFound | null };
  const tooLong = (section: string | null) => section !== null && Array.from(section).length > FIELD_LIMITS.sectionName;
  const NAME_ROLES: ColumnRole[] = ["name", ...NAME_PARTS];
  /** A cell of a name column that may be a child's name: letters, and not a footer's or a label's words ("Class Teacher: Mrs Rao"). */
  const mayBeAName = (words: string) => /\p{L}/u.test(words) && !notAName(words) && !isFooter(words);
  /** True where a row, without the cells read as a heading's, is a child's: a name in a name column, and something only a child's row holds. */
  const isAChildsRow = (cells: readonly string[], left: ReadonlySet<number>): boolean =>
    NAME_ROLES.some((role) => index[role] !== null && !left.has(index[role]!) && mayBeAName(tidy(cells[index[role]!] ?? ""))) && holdsAChild(cells, left);

  /**
   * The Section a Section cell names, in a Class. A cell that repeats the
   * Class names the Section after it: "8-B" beside "8" is B, and so are "XA"
   * beside "X" and "VIIIB" beside "VIII". A cell that names another Class
   * with a Section ("9A" beside 8, "IX-A" beside VIII) contradicts the row:
   * "other", and Rahat does not choose. A Roman numeral glued to a letter is
   * read only as the row's own Class with a Section from A to H, the letters
   * a Class's Sections run through: "XL" in Class X and "IB" in Class XI are
   * Sections as written.
   */
  const sectionIn = (hit: ClassHit, sectionWords: string): string | null | "other" => {
    if (sectionWords === "") return null;
    const again = readClassAndSection(sectionWords, choices, "numbers");
    if (again && again.section !== null) return identityOf(again.hit) === identityOf(hit) ? sectionName(again.section) : "other";
    const glued = readClassAndSection(sectionWords, choices, "capitals");
    if (glued && glued.section !== null && /^[a-h]$/i.test(glued.section) && identityOf(glued.hit) === identityOf(hit)) return sectionName(glued.section);
    return sectionName(sectionWords);
  };

  /**
   * A heading's words as the Rahat team answered for them, where the answer
   * names the Section too (`withSection`); else what Rahat read in them, or
   * nothing. An answer that names only a Class is never taken as naming the
   * words after it: the Section of a heading is a Section's own cell, one
   * plain word, or what the Rahat team said it is.
   */
  const settled = (words: string, found: ClassFound | null): Group => {
    const told = readClassAndSection(words, choices, "capitals");
    if (told?.said) return { words, found: tooLong(told.section === null ? null : sectionName(told.section)) ? null : told };
    return { words, found };
  };
  /** True where the words after a Class in a heading are a Section Rahat takes: none, or one plain word. */
  const plainOrNone = (found: ClassFound) => found.section === null || plainSection(sectionName(found.section) ?? "");

  /** True where a cell's words start with the school's word for Class or for Section and go on: "Class VIII-B", "Std 8", "Sec. B". */
  const startsWithClassWord = (words: string): boolean => {
    const said = withoutPrefix(words);
    return (said.word !== null && said.rest !== "" && !isFooter(words)) || (SECTION_PREFIX.test(words) && !SECTION_LABEL.test(words));
  };
  /**
   * The columns that hold each child's Class or Section in words Rahat was
   * not told to read ("Batch", with cells such as "Class VIII-B"). A list
   * kept under headings has a few rows that start with such words and many
   * that do not; where at least four in five of the rows that hold a name
   * start with them in one column, the column is the children's own, and no
   * row that starts with it is a heading. Only a column Rahat leaves out is
   * asked this: a column it reads (the admission number, the roll number)
   * holds what its heading says, however a school writes its numbers.
   */
  const untold = new Set<number>();
  {
    const starts = new Map<number, number>();
    const idStarts = new Map<string, number>();
    const idFilled = new Map<number, number>();
    let nameRows = 0;
    for (const cells of read) {
      const held = cells.slice(0, STUDENT_LIST_MAX_COLUMNS).map(tidy);
      const at = held.findIndex((w) => w !== "");
      if (at < 0 || held.filter((w) => w !== "").length < 2) continue;
      const named = NAME_ROLES.some((role) => {
        const c = index[role];
        const said = c === null || c === at ? "" : (held[c] ?? "");
        return Array.from(said.replace(/[^\p{L}]/gu, "")).length >= 2 && mayBeAName(said);
      });
      if (!named) continue;
      nameRows += 1;
      // Only of a column Rahat leaves out: a child's own admission or roll number may start with such a word ("STD001", "SEC-101").
      if (startsWithClassWord(held[at]!) && roleAt(at) === "skip") starts.set(at, (starts.get(at) ?? 0) + 1);
      // The word the children's own numbers start with, in the admission and roll number columns ("STD 001", "Div. 12").
      for (const c of [index.admissionNo, index.rollNo]) {
        if (c !== null && (held[c] ?? "") !== "") idFilled.set(c, (idFilled.get(c) ?? 0) + 1);
        const shape = c === null ? null : ID_SHAPE.exec(held[c] ?? "");
        if (shape) idStarts.set(`${c} ${shape[1]!.toLowerCase()}`, (idStarts.get(`${c} ${shape[1]!.toLowerCase()}`) ?? 0) + 1);
      }
    }
    for (const [c, n] of starts) if (n * 5 >= nameRows * 4) untold.add(c);
    for (const [key, n] of idStarts) {
      const [c, word] = [Number(key.slice(0, key.indexOf(" "))), key.slice(key.indexOf(" ") + 1)];
      // Most of the column's own numbers, counted among the filled cells of that column: new admissions numbered another way, or a
      // heading beside its Class teacher's name, do not stop the rest from being read as the children's numbers.
      if (n * 2 > (idFilled.get(c) ?? 0)) idWord.set(c, word);
    }
  }
  /** True where a row holds its Class in a column Rahat was not told of. */
  const inUntold = (cells: readonly string[]) => [...untold].some((c) => startsWithClassWord(tidy(cells[c] ?? "")));

  /**
   * What a row's filled cells say when they name a Class and Section, not a
   * child.
   *
   * In one cell, a heading Rahat reads says "Class" ("Std. VIII", "Class XI
   * Science", "8th Class"), or holds a Class and a Section of one letter
   * ("VIII-B", "LKG A"), or is a Class before Class I by name ("Nursery").
   * A bare number is not one (a page, a total), and nor is a Class with a
   * word after it and no "Class" before it: "Vi Anand" and "Nur Jahan" are
   * children whose row holds only their name. The Section of a heading is
   * one plain word (plainSection): "Class VIII-B Student List" and "Class X
   * Board Students" are not Sections, and wait.
   *
   * In several cells, the row starts with the Class ("Class IX-A", or
   * "Class:" beside "IX-A") and may name the Section beside the word
   * "Section" ("Class : IX" | "Section : A") or in a cell of its own
   * ("Class:" | "IX" | "A", "Class XI" | "Science"): the one other cell that
   * is one plain word. A count or a teacher beside them ("Strength: 42",
   * "Class Teacher: Mrs Rao") is never part of a Section's name, and where
   * two other cells are each one plain word Rahat does not choose. Above the
   * column headings (`overHeadings`), the sheet's own heading, no cell sits
   * in a column and no row is a child's.
   *
   * A heading the Rahat team has answered for with the Section named
   * (`withSection`) is read as they said. An answer that names only the
   * Class leaves the words after it to the same test: they are a Section
   * only as one plain word. A heading that says "Class" and cannot be read
   * is one the Rahat team places ("Class Prep-II B"): it comes back with
   * nothing read.
   */
  const groupOf = (cells: readonly string[], overHeadings = false): Group | null => {
    const held = cells.slice(0, STUDENT_LIST_MAX_COLUMNS).map(tidy);
    const filled = held.filter((w) => w !== "");
    if (filled.length === 0) return null;
    if (filled.length === 1) {
      const words = withoutAsides(filled[0]!);
      const found = readClassAndSection(words, choices, "capitals");
      // A child's own number alone in its row is never read as a heading here, unless the Rahat team said what its words are (#1018).
      // Above the column headings no row is a child's; a heading read there and printed again under them is read before this.
      const lone = held.findIndex((w) => w !== "");
      if (!overHeadings && childsNumber(lone, held[lone]!) && !(found !== null && (found.said || answered(found.hit)))) return null;
      if (found) {
        const section = found.section === null ? null : sectionName(found.section);
        if (tooLong(section)) return null;
        if (found.said) return { words, found };
        if (answered(found.hit)) return { words, found: plainOrNone(found) ? found : null };
        if (found.word !== null) return { words, found: plainOrNone(found) ? found : null };
        if (section === null) return found.hit.kind === "numbered" ? null : { words, found };
        return /^\p{L}$/u.test(section) && plainSection(section) ? { words, found } : null;
      }
      const said = withoutPrefix(words);
      return said.word !== null && said.rest !== "" && !isFooter(words) ? { words, found: null } : null;
    }
    // Several cells. The first says "Class", outside the Class column, where the word alone is a child's row with a Class Rahat cannot read.
    // Above the column headings no cell sits under a heading and no row is a child's, so the columns are not asked (#1035).
    const at = held.findIndex((w) => w !== "");
    if (!overHeadings && (at === index.class || at === index.admittedClass || untold.has(at) || childsNumber(at, held[at]!))) return null;
    const next = (c: number) => held.findIndex((w, n) => n > c && w !== "");
    const used = new Set<number>([at]);
    let classWords: string;
    if (CLASS_LABEL.test(held[at]!)) {
      const beside = next(at);
      used.add(beside);
      classWords = `${/^[a-z]+/i.exec(held[at]!)![0]} ${held[beside]!}`;
    } else {
      const said = withoutPrefix(held[at]!);
      if (said.word === null || said.rest === "" || isFooter(held[at]!)) return null;
      classWords = held[at]!;
    }
    let sectionWords: string | null = null;
    for (let c = at + 1; c < held.length && sectionWords === null; c++) {
      const w = held[c]!;
      if (w === "" || used.has(c)) continue;
      if (SECTION_LABEL.test(w)) {
        const beside = next(c);
        if (beside < 0) break;
        used.add(c).add(beside);
        sectionWords = held[beside]!;
      } else {
        const m = SECTION_PREFIX.exec(w);
        if (m && w.length > m[0].length) {
          used.add(c);
          sectionWords = w.slice(m[0].length).trim();
        }
      }
    }
    // A name beside the words, in a row that holds what a child's row does (a day, a phone, a parent's name, a roll number): a child's row
    // that starts with "Class", in a list whose Class column Rahat was not told of. A name alone beside a heading is its teacher's ("Class IX-A" | "Mrs Rao").
    if (!overHeadings && isAChildsRow(cells, used)) return null;
    // A row that names a second Class ("Class VIII" | "Class IX", a filter's "Class : VIII" | "Class : IX") is no one Class's heading,
    // and Rahat does not choose. "Class Teacher: Mrs Rao" names no Class.
    const anotherClass = (w: string) => CLASS_LABEL.test(w) || (withoutPrefix(w).word !== null && readClassAndSection(withoutAsides(w), choices, "capitals") !== null);
    if (held.some((w, c) => !used.has(c) && w !== "" && anotherClass(w))) return settled(filled.join(" "), null);
    // Words beside "Section" that name no one Section ("All", "--Select--", "A to D") are a school system's filter: the row names the
    // Class alone, and no other cell is taken for its Section (#1043).
    const filter = sectionWords !== null && sectionName(sectionWords) === null;
    if (filter) sectionWords = null;
    classWords = withoutAsides(classWords);
    // No cell says "Section": the Section may have a cell of its own beside the Class ("Class:" | "IX" | "A"). It is the one other
    // cell that is one plain word; with two such cells ("A" | "Rao", "Science" | "A") Rahat cannot tell which names the Section.
    if (sectionWords === null && !filter) {
      const plain = held.filter((w, c) => !used.has(c) && w !== "" && plainSection(sectionName(w) ?? ""));
      // Above the column headings such a word is as often a board, a medium or a label ("CBSE", "Date :" beside a day): Rahat does
      // not take it for the Section, and leaves the row alone.
      if (overHeadings && plain.length > 0) return null;
      if (plain.length > 1) return settled(`${classWords} ${plain.join(" ")}`, null);
      if (plain.length === 1) sectionWords = plain[0]!;
    }
    const words = sectionWords === null ? classWords : `${classWords} ${sectionWords}`;
    const found = readClassAndSection(classWords, choices, "capitals");
    if (!found) return settled(words, null);
    if (found.said && sectionWords === null) return { words, found };
    const inCell = found.section === null ? null : sectionName(found.section);
    if (sectionWords === null) return settled(words, tooLong(inCell) || !plainOrNone(found) ? null : found);
    // The Section has a cell of its own: it is the Section as written, one word ("B", "Rose", "1"), and must be the one the Class's
    // cell names, where that names one. More words ("Rose Garden", "Not yet given") wait for the Rahat team (#1043).
    const own = sectionIn(found.hit, sectionWords);
    if (own === "other" || (own !== null && inCell !== null && wordsKey(own) !== wordsKey(inCell))) return settled(words, null);
    if (own !== null && wordsKey(own).includes(" ")) return settled(words, null);
    const section = own ?? inCell;
    return settled(words, tooLong(section) ? null : { ...found, section });
  };

  /**
   * A row that names only a Section ("Section A", "Sec. B", "Section:"
   * beside "A"), for a list that names the Class once and each Section
   * under it. `section` is the Section's name where it is one plain word;
   * null where Rahat cannot take it ("Section Rose Garden"). Null for any
   * other row: one that also says "Class", a child's own row, a row that
   * starts in a column of a child's own words (a name, the Section column),
   * and "Sec" or "Div" with no dot or colon before more than a letter ("Div
   * Kumar" is a person). Above the column headings (`overHeadings`) no cell
   * sits in a column and no row is a child's, so neither is asked.
   */
  const sectionOnly = (cells: readonly string[], overHeadings = false): { said: string; section: string | null } | null => {
    const held = cells.slice(0, STUDENT_LIST_MAX_COLUMNS).map(tidy);
    const at = held.findIndex((w) => w !== "");
    if (at < 0) return null;
    const lone = held.filter((w) => w !== "").length === 1;
    if (!lone && !overHeadings && (OWN_WORDS.has(roleAt(at)) || untold.has(at) || childsNumber(at, held[at]!))) return null;
    const used = new Set<number>([at]);
    let sectionWords: string;
    if (SECTION_LABEL.test(held[at]!)) {
      const beside = held.findIndex((w, n) => n > at && w !== "");
      if (beside < 0) return null;
      used.add(beside);
      sectionWords = held[beside]!;
    } else {
      const m = SECTION_PREFIX.exec(held[at]!);
      if (!m || held[at]!.length <= m[0].length) return null;
      sectionWords = held[at]!.slice(m[0].length).trim();
      if (/^(sec|div)\s+$/i.test(m[0]) && !/^\p{L}$/u.test(sectionName(sectionWords) ?? "")) return null;
    }
    // The row names a Class as well ("Section A" | "Class IX", "Section A, Class IX"): not a Section alone, and read as a whole.
    if (held.some((w, c) => c !== at && !isFooter(w) && (CLASS_LABEL.test(w) || withoutPrefix(w).word !== null)) || new RegExp(`(?<![a-z])(${CLASS_WORD})(?![a-z])`, "i").test(sectionWords)) return null;
    if (!overHeadings && isAChildsRow(cells, used)) return null;
    const said = [...used].sort((a, b) => a - b).map((c) => held[c]!).join(" ");
    const section = sectionName(withoutAsides(sectionWords));
    return { said, section: section !== null && plainSection(section) && !tooLong(section) ? section : null };
  };

  /** True where the Rahat team said a possible heading's words name no Class (`none`): the row ends nothing. */
  const namesNothing = (words: string) => choices?.get(classKey(words))?.kind === "none";

  /**
   * A row that is no child's and no heading Rahat reads: it may still be the
   * next Section's heading, written a way Rahat does not know ("KG A", "8th
   * Rose", "IX" beside "A"). The rows under it carry its words, never the
   * Section above; once the Rahat team has answered for those words, it is
   * read as the heading they said it is. Null where it names nothing.
   */
  const waiting = (said: string): Group | null => {
    const words = withoutAsides(said);
    const found = readClassAndSection(words, choices, "capitals");
    // Words with no letter name nothing (a page's "45", a rule of dashes, a date), unless they are a Class's number and nothing else ("8"): that may be a heading.
    if (!/\p{L}/u.test(words) && (found === null || found.section !== null)) return null;
    if (found?.said) return settled(words, null);
    const ok = found !== null && answered(found.hit) && plainOrNone(found) && !tooLong(found.section === null ? null : sectionName(found.section));
    return { words, found: ok ? found : null };
  };

  type Placed = { hit: ClassHit; section: string | null; words: string; word: ClassWord | null; as: string };
  /** The Class and Section a row is in, from its own cells or the group above it; else the words Rahat could not read, or the two Sections the row names. */
  const placeOf = (cells: readonly string[], group: Group | null): Placed | { unread: string } | { unread: string; twice: string } | null => {
    const classWords = cellOf(cells, "class");
    const sectionWords = index.section === null ? "" : cellOf(cells, "section");
    if (classWords === "") {
      if (group === null) return null;
      const under = group.found;
      if (!under) return { unread: group.words };
      const own = sectionIn(under.hit, sectionWords);
      const named = under.section === null ? null : sectionName(under.section);
      // The heading names one Section and the row another, or the row's Section cell names another Class: Rahat does not choose.
      if (own === "other" || (own !== null && named !== null && wordsKey(own) !== wordsKey(named))) return { unread: group.words, twice: sectionWords };
      return { hit: under.hit, section: own ?? named, words: group.words, word: under.word, as: under.as };
    }
    const found = readClassAndSection(classWords, choices);
    if (!found) return { unread: classWords };
    const inCell = found.section === null ? null : sectionName(found.section);
    if (sectionWords === "" && inCell === null && group !== null) {
      // The row names its Class and no Section: the heading above may be where the list names it ("Class VIII-A" over rows whose
      // Class cell says "VIII"). A heading Rahat cannot read yet is asked about first; a heading that names a Section of another
      // Class contradicts the row, and Rahat does not choose.
      const under = group.found;
      // A row above with nothing of a Class in it ("Std.", "Class") names no Section either: the row is placed by its own Class (#1024).
      if (!under && classKey(group.words) === "") return { hit: found.hit, section: null, words: classWords, word: found.word, as: found.as };
      if (!under) return { unread: group.words };
      const named = under.section === null ? null : sectionName(under.section);
      if (named !== null && identityOf(under.hit) !== identityOf(found.hit)) return { unread: group.words, twice: classWords };
      return { hit: found.hit, section: named, words: classWords, word: found.word, as: found.as };
    }
    if (sectionWords === "") return { hit: found.hit, section: inCell, words: classWords, word: found.word, as: found.as };
    const own = sectionIn(found.hit, sectionWords);
    // The Section cell names another Class, or the Class cell holds a Section that is not the Section column's: Rahat cannot tell which is right.
    if (own === "other" || (inCell !== null && (own === null || wordsKey(inCell) !== wordsKey(own)))) return { unread: classWords, twice: sectionWords };
    return { hit: found.hit, section: own, words: classWords, word: found.word, as: found.as };
  };

  type Draft = StudentRow & {
    hit: ClassHit | null;
    section: string | null;
    /** The Class's own words as the row writes them. */
    classAs: string | null;
    admittedHit: ClassHit | null;
    /** The words of the "admitted in" cell, where the row has them, and the Class's own words among them ("Prep" of "Prep A"). */
    admittedWords: string;
    admittedAs: string | null;
    /** A phone that is nobody's (9999999999), left off. */
    placeholder: boolean;
    /**
     * Every phone and email the row holds, kept or left off, with the names of the parents it may be: the one whose column it
     * is in, or every parent the row names where the column does not say. No name where the row names none for it.
     */
    carried: Record<"phone" | "email", Map<string, Set<string>>>;
    /** A phone or an email the row does not say whose it is, left off. */
    ofWhom: ("phone" | "email")[];
    /** Another phone or email for a parent the guardian column names again, left off. */
    second: ("phone" | "email")[];
    noName: Parent[];
  };
  const drafts: Draft[] = [];
  const unread = new Map<string, UnreadClass>();
  /** Words Rahat cannot read as a Class, in the Class column, a heading or the "admitted in" column: the row waits, and the Rahat team is asked once for the words. */
  const ask = (row: number, heading: string, said: string) => {
    const key = classKey(said);
    // Words with nothing of a Class in them ("Std.", "Class", "?") name no Class, and no answer could place the row: it has none (#1024).
    if (key === "") {
      problems.push({ row, kind: "noClass" });
      return;
    }
    problems.push({ row, kind: "class", heading, words: said });
    const entry = unread.get(key);
    if (!entry) unread.set(key, { words: said, key, rows: [row] });
    else if (!entry.rows.includes(row)) entry.rows.push(row);
  };
  const numerals = { roman: 0, numbers: 0 };
  const words = new Map<ClassWord, number>();
  const filledOf = (cells: readonly string[]) => cells.slice(0, STUDENT_LIST_MAX_COLUMNS).map(tidy).filter((w) => w !== "");
  /** A row's words, cell by cell, wherever they sit: a lone cell's is its heading key. */
  const rowKey = (cells: readonly string[]) => filledOf(cells).map(headingKey).join("\u0000");
  // What stands above the headings and is read as no heading, by its row's words: the list's title or the school's name and session,
  // which a list printed page by page repeats.
  const titles = new Set<string>();
  // What reads as a Class above the headings, alone or across cells, by its row's words: the sheet's own heading ("Std 8-B",
  // "Class : VIII" | "Section : B"), which a later page may print again.
  const headingsAbove = new Map<string, Group>();
  // A Section's heading read above the headings under the Class read there ("Class : VIII", then "Section A"), by its row's words.
  const partsAbove = new Map<string, Group>();
  let group: Group | null = null;
  // The last row that named a Class, read or not: a row that names only a Section ("Section B") is a Section of that Class.
  let above: Group | null = null;
  if (options.under !== undefined) {
    const words = withoutAsides(tidy(options.under));
    if (words !== "") group = above = { words, found: readClassAndSection(words, choices) };
  }
  /**
   * The heading a row that names only a Section makes: that Section of the
   * Class named above it. Where the Class above is not read yet, the rows
   * carry its words, so the Rahat team is asked once for the Class; where
   * the Section's words are more than one plain word, they carry the Class's
   * words and the Section's together, which only an answer that names the
   * Section settles. Null where no row above names a Class: the rows have
   * none, and no answer for "Section A" alone could say which Class's.
   */
  const sectionUnder = (part: { said: string; section: string | null }): Group | null => {
    if (above === null) return null;
    if (above.found === null) return { words: above.words, found: null };
    const { hit, word, as } = above.found;
    return settled(`${above.words} ${part.said}`, part.section === null ? null : { hit, word, as, section: part.section });
  };
  rows.slice(0, headings).forEach((cells, i) => {
    const filled = filledOf(cells);
    if (filled.length === 0) return;
    // A row of several cells is read only where it gives the Class, and perhaps the Section, as a row under the headings would
    // ("Class : VIII" | "Section : B", "Class VIII-B" | "Class Teacher: Mrs Rao"); else it is a title, as a school's address is (#1035).
    const part = options.under === undefined ? sectionOnly(cells, true) : null;
    const heading = part ? sectionUnder(part) : options.under === undefined ? groupOf(cells, true) : null;
    if (heading?.found) {
      notes.push({ kind: "group", row: i + 1, words: heading.words });
      group = heading;
      if (!part) {
        above = heading;
        headingsAbove.set(rowKey(cells), heading);
      } else partsAbove.set(rowKey(cells), heading);
    } else titles.add(rowKey(cells));
  });
  /**
   * True where the rows after the `i`th row under the headings, past empty
   * rows and what stood above the headings, are the column headings again:
   * the `i`th row is the top of a new page, printed again.
   */
  const headingsNext = (i: number): boolean => {
    for (const cells of read.slice(i + 1)) {
      const filled = filledOf(cells);
      if (filled.length === 0) continue;
      if (cells.every((w, c) => headingKey(w) === (headingKeys[c] ?? ""))) return true;
      const key = rowKey(cells);
      if (!titles.has(key) && !headingsAbove.has(key) && !partsAbove.has(key)) return false;
    }
    return false;
  };
  /** The rows that hold their Class in a column Rahat was not told of, by that column. */
  const untoldRows = new Map<number, number[]>();

  read.forEach((cells, i) => {
    const row = headings + 2 + i;
    const filled = filledOf(cells);
    if (filled.length === 0) return;
    if (cells.every((w, c) => headingKey(w) === (headingKeys[c] ?? ""))) return;
    // A row of several cells that stood above the headings as no heading (the school's name beside the session), printed again
    // on a later page: no child's, and it ends nothing.
    if (filled.length > 1 && titles.has(rowKey(cells))) return;
    // The sheet's own heading, read above the headings, printed again. Where it names only the Class, the column headings follow
    // it and the rows above are in a Section of that Class, it is a new page's top and the Section carries on (#1034); late
    // admissions written under the heading again, with no headings after it, are under that heading, as anywhere else.
    const again = headingsAbove.get(rowKey(cells));
    if (again?.found) {
      const ofIt = group?.found ? identityOf(group.found.hit) === identityOf(again.found.hit) : group !== null && above === again;
      if (again.found.section === null && ofIt && headingsNext(i)) return;
      notes.push({ kind: "group", row, words: again.words });
      group = above = again;
      return;
    }
    // A Section's heading read above the headings, printed again with the column headings after it while the Class named last is
    // still the one it stood under: a new page's top. Where the rows above are in that very Section, nothing changes. Else its words
    // cannot tell a page's top from that Section starting again, so Rahat does not choose: the rows after it wait on its words, unless
    // the Rahat team said they name nothing (#1019). Under another Class ("Class IX", then "Section A"), or with no headings after it
    // (late admissions), it is that Class's Section, as any Section's heading is.
    const partAgain = partsAbove.get(rowKey(cells));
    if (partAgain?.found && above?.found && identityOf(above.found.hit) === identityOf(partAgain.found.hit) && headingsNext(i)) {
      const { hit, section } = partAgain.found;
      const inIt = group?.found && identityOf(group.found.hit) === identityOf(hit) && wordsKey(group.found.section ?? "") === wordsKey(section ?? "");
      if (inIt) return;
      const said = filled.join(" ");
      if (!namesNothing(said)) {
        const w = waiting(said);
        if (w) group = w;
      }
      return;
    }
    // A child's own number alone in its row, the name left out ("STD002" among "STD001" numbers): listed, and never a heading for the
    // rows after it, which stay in the Section above (#1018). Where its words read as a Class or a Section as well ("Std 8 C" among
    // "STD 001" numbers), Rahat does not choose: it is listed, and the rows under it wait on its words, as for any lone cell below.
    if (filled.length === 1 && !titles.has(headingKey(filled[0]!))) {
      const at = cells.findIndex((w) => tidy(w) !== "");
      if (childsNumber(at, filled[0]!) && readClassAndSection(withoutAsides(filled[0]!), choices, "capitals") === null && !sectionOnly(cells)?.section) {
        problems.push({ row, kind: "notAChild", words: cut(filled[0]!, SHOWN_CHARS) });
        return;
      }
    }
    // What stood alone above the headings, printed again on a later page.
    const titleAgain = filled.length === 1 && titles.has(headingKey(filled[0]!));
    const part = sectionOnly(cells);
    if (part && titleAgain) {
      // The list's own title printed again ("Section: Primary") or a Section's page header ("Section A") above a Class Rahat could not
      // read: the words cannot tell, so Rahat does not choose. The rows after it wait under its words, unless the Rahat team said
      // they name nothing (#1019).
      if (!namesNothing(filled[0]!)) {
        const w = waiting(filled[0]!);
        if (w) group = w;
      }
      return;
    }
    if (part) {
      // A row that names only a Section: the next Section of the Class named above it.
      group = sectionUnder(part);
      if (group?.found) notes.push({ kind: "group", row, words: group.words });
      else if (filled.length > 1 || group === null) problems.push({ row, kind: "notAChild", words: cut(part.said, SHOWN_CHARS) });
      return;
    }
    const heading = groupOf(cells);
    if (heading) {
      // A heading Rahat cannot read still ends the Section above it: the rows under it carry its words until the Rahat team places them.
      if (heading.found) notes.push({ kind: "group", row, words: heading.words });
      else if (filled.length > 1 || namesNothing(heading.words)) problems.push({ row, kind: "notAChild", words: cut(heading.words, SHOWN_CHARS) });
      if (heading.found || !namesNothing(heading.words)) group = above = heading;
      return;
    }
    if (filled.length === 1 && titles.has(headingKey(filled[0]!))) return;
    if (isTotal(filled[0]!) && filled.slice(1).every((w) => !/\p{L}/u.test(w))) {
      notes.push({ kind: "total", row, words: cut(filled[0]!, SHOWN_CHARS) });
      return;
    }
    const name = nameOf(cells);
    const footer = filled.find((w) => /[:：]$/.test(w)) ?? [filled[0]!, name].find(isFooter);
    if (footer !== undefined || filled.length === 1) {
      problems.push({ row, kind: "notAChild", words: cut(footer ?? filled[0]!, SHOWN_CHARS) });
      // A footer ends the Section above it. One cell of words alone may be the next Section's heading, written a way Rahat does not
      // know ("KG A", "8th Rose"), and so may a Class's number alone ("8"): the rows under it carry its words, never the Section
      // above. One cell that names nothing (a page's "45", a rule of dashes), or that the Rahat team said names no Class, ends nothing.
      if (footer !== undefined) group = null;
      else {
        const under = waiting(filled[0]!);
        if (under !== null && !namesNothing(under.words)) group = above = { words: under.words, found: null };
      }
      return;
    }
    const cell = (role: ColumnRole) => cellOf(cells, role);
    const said = filled.join(" ");
    // A row with no letter in it (the column numbers a register prints under its headings, a struck-out row of dashes) is no
    // child and no heading: it is named, and the Section above it carries on.
    if (!/\p{L}/u.test(said)) {
      problems.push({ row, kind: "notAChild", words: cut(said, SHOWN_CHARS) });
      return;
    }
    const inColumn = cell("class") === "" && inUntold(cells);
    if (cell("class") === "" && !inColumn) {
      const nameless = Array.from(name.replace(/[^\p{L}]/gu, "")).length < 2;
      const child = holdsAChild(cells);
      // A row that may be the next Section's heading kept across cells ("IX" beside "A"), not a child's: it ends the Section above
      // it, as a lone cell does, and the rows under it carry its words until the Rahat team says what they are. With no child's
      // name, that is a row with letters that holds nothing a child's row does (a day, a phone, an email, a parent's name, a roll or
      // admission number), or that names a Class in words outside a child's own columns, or whose cells together are a Class and
      // one letter ("9" beside "A"). With a name, only a row that holds nothing a child's row does and starts with a Class in
      // words ("IX" beside "Rose"). A row with the name left out and a number of its own is a child's, named as "no name".
      const joined = readClassAndSection(withoutAsides(said), choices, "capitals");
      const classAndLetter = joined !== null && joined.section !== null && /^\p{L}$/u.test(sectionName(joined.section) ?? "");
      // Where the Rahat team said such a row's words name no Class and the row holds a name, it is a child's after all (a serial
      // number written "ix" beside a child called Rose): it is read as one, under the Section above.
      const aChildAfterAll = !nameless && namesNothing(withoutAsides(said));
      if (!aChildAfterAll && (nameless ? !child || namesAClass(cells) || classAndLetter : !child && namesAClass(cells, true))) {
        const under = waiting(said);
        if (under?.found) notes.push({ kind: "group", row, words: under.words });
        else problems.push({ row, kind: "notAChild", words: cut(said, SHOWN_CHARS) });
        if (under !== null && (under.found || !namesNothing(under.words))) group = above = under;
        return;
      }
    }

    if (!/\p{L}/u.test(name)) problems.push({ row, kind: "noName" });
    else if (Array.from(name).length > FIELD_LIMITS.fullName) problems.push({ row, kind: "longName", words: cut(name, FIELD_LIMITS.fullName) });
    else if (notAName(name)) problems.push({ row, kind: "name", words: name });

    const admissionNo = whole(cell("admissionNo")) || null;
    if (admissionNo !== null && Array.from(admissionNo).length > FIELD_LIMITS.admissionNo) {
      problems.push({ row, kind: "longAdmissionNo", words: cut(admissionNo, FIELD_LIMITS.admissionNo) });
    }
    const rollNo = whole(cell("rollNo")) || null;
    if (rollNo !== null && Array.from(rollNo).length > FIELD_LIMITS.rollNo) problems.push({ row, kind: "longRollNo", words: cut(rollNo, FIELD_LIMITS.rollNo) });

    // A child's row that names a Class or a Section itself, in a column Rahat was not told to read (it starts "Class IX-A", "Sec. B"
    // or "IX-A"), is never placed by the heading above it: its own words may say otherwise, and Rahat does not choose.
    if (inColumn) for (const c of untold) if (startsWithClassWord(tidy(cells[c] ?? ""))) untoldRows.set(c, [...(untoldRows.get(c) ?? []), row]);
    // The rows after it are not placed by that heading either: this row may be where the next Section starts. A bare numeral in the
    // first cell is not such words (a serial number written "ii"), and nor is anything in a column Rahat reads: an admission number
    // written "STD001" or "11A" is the child's number.
    const firstAt = cells.slice(0, STUDENT_LIST_MAX_COLUMNS).findIndex((w) => tidy(w) !== "");
    const firstWords = tidy(cells[firstAt] ?? "");
    const ownWords =
      cell("class") === "" && roleAt(firstAt) === "skip" && (startsWithClassWord(firstWords) || (isAClass(firstWords) && readClassOnly(withoutAsides(firstWords), undefined)?.kind !== "numbered"));
    if (inColumn || ownWords) group = above = null;
    const placed = placeOf(cells, group);
    let hit: ClassHit | null = null;
    let section: string | null = null;
    if (placed === null) problems.push({ row, kind: "noClass" });
    else if ("twice" in placed) problems.push({ row, kind: "twoSections", words: placed.unread, section: placed.twice });
    else if ("unread" in placed) ask(row, headingOf("class"), placed.unread);
    else {
      hit = placed.hit;
      section = placed.section;
      if (hit.kind === "numbered" && hit.numerals) numerals[hit.numerals] += 1;
      if (placed.word) words.set(placed.word, (words.get(placed.word) ?? 0) + 1);
      if (section !== null && Array.from(section).length > FIELD_LIMITS.sectionName) {
        problems.push({ row, kind: "longSection", words: cut(section, FIELD_LIMITS.sectionName) });
      }
    }

    const day = (role: "dateOfBirth" | "admittedOn") => {
      const written = cell(role);
      if (written === "") return null;
      const found = readDay(written);
      if (found === "bad" || found === null) {
        problems.push({ row, kind: "day", heading: headingOf(role), words: written });
        return null;
      }
      return found;
    };
    const dateOfBirth = day("dateOfBirth");
    const listed = day("admittedOn");
    const dayRefused = cell("admittedOn") !== "" && listed === null;
    const admittedOn = listed ?? (dayRefused ? null : chosenDay);
    if (admittedOn === null && !dayRefused) problems.push({ row, kind: "noAdmissionDay" });
    if (dateOfBirth && admittedOn && dateOfBirth >= admittedOn) problems.push({ row, kind: "bornAfterAdmission" });

    // Words with nothing of a Class in them ("?", "Std.") say no more than a blank: the child joined in the Class they are in now (#1024).
    const admittedWords = classKey(cell("admittedClass")) === "" ? "" : cell("admittedClass");
    const admitted = admittedWords === "" ? null : readClassAndSection(admittedWords, choices);
    const admittedHit = admitted?.hit ?? null;
    if (admittedWords !== "" && !admittedHit) ask(row, headingOf("admittedClass"), admittedWords);

    let placeholder = false;
    const phoneAt = (role: ColumnRole): string | null => {
      const written = cell(role);
      const found = readPhone(written);
      if (found === "bad") {
        problems.push({ row, kind: "phone", heading: headingOf(role), words: written });
        return null;
      }
      // A number that is nobody's is no parent's phone, and never a reason to join two families.
      if (found !== null && isPlaceholderPhone(found)) {
        placeholder = true;
        return null;
      }
      return found;
    };
    const emailAt = (role: ColumnRole): string | null => {
      const written = cell(role);
      if (written === "") return null;
      if (!EMAIL_REGEX.test(written)) {
        problems.push({ row, kind: "email", heading: headingOf(role), words: written });
        return null;
      }
      return written.toLowerCase();
    };

    const parents: ParentRead[] = [];
    const late: LateParent[] = [];
    const noName: Parent[] = [];
    const second: ("phone" | "email")[] = [];
    const carried = { phone: new Map<string, Set<string>>(), email: new Map<string, Set<string>>() };
    const carry = (what: "phone" | "email", contact: string | null, names: readonly string[]) => {
      if (contact === null) return;
      const held = carried[what].get(contact) ?? new Set<string>();
      for (const n of names) held.add(wordsKey(n));
      carried[what].set(contact, held);
    };
    for (const who of PARENTS) {
      const parentName = cell(`${who}Name`);
      const phone = phoneAt(`${who}Phone`);
      const email = emailAt(`${who}Email`);
      // A parent the list marks as having died is no one the school calls or who signs in: no record, no phone, no email, and not a
      // second parent when Rahat works out whose a shared number is. Their name stays on the child's record as the list writes it.
      const gone = /\p{L}/u.test(parentName) && saysLate(parentName);
      const tooLong = Array.from(parentName).length > FIELD_LIMITS.fatherName;
      // The contact is this parent's where the row names them; in a row that does not, or names one who has died, it is nobody's Rahat knows.
      const theirs = /\p{L}/u.test(parentName) && !gone && !tooLong ? [parentName] : [];
      carry("phone", phone, theirs);
      carry("email", email, theirs);
      if (!/\p{L}/u.test(parentName)) {
        if (phone !== null || email !== null) noName.push(who);
        continue;
      }
      if (tooLong) {
        problems.push({ row, kind: "longParentName", who, words: cut(parentName, FIELD_LIMITS.fatherName) });
        continue;
      }
      if (gone) {
        late.push({ who, name: parentName });
        continue;
      }
      let relation: string = who;
      if (who === "guardian") {
        const written = cell("guardianRelation").toLowerCase();
        if (Array.from(written).length > RELATION_CHARS) problems.push({ row, kind: "longRelation", words: cut(written, RELATION_CHARS) });
        else if (written !== "") relation = written;
        // A "guardian" column that names the father or the mother again is that parent, not a third person.
        const same = parents.find((p) => wordsKey(p.name) === wordsKey(parentName));
        if (same) {
          if (same.phone === null) same.phone = phone;
          else if (phone !== null && phone !== same.phone) second.push("phone");
          if (same.email === null) same.email = email;
          else if (email !== null && email !== same.email) second.push("email");
          continue;
        }
      }
      parents.push({ who, name: parentName, relation, phone, email });
    }
    // A contact that does not say whose it is goes to the one parent the row names, where they have none of their own.
    const only = parents.length === 1 ? parents[0]! : null;
    const ofWhom: ("phone" | "email")[] = [];
    const familyPhone = phoneAt("phone");
    if (familyPhone !== null) {
      if (only && (only.phone === null || only.phone === familyPhone)) only.phone = familyPhone;
      else ofWhom.push("phone");
    }
    const familyEmail = emailAt("email");
    if (familyEmail !== null) {
      if (only && (only.email === null || only.email === familyEmail)) only.email = familyEmail;
      else ofWhom.push("email");
    }
    // Kept or left off, the family's contact may be any parent's the row names.
    carry("phone", familyPhone, parents.map((p) => p.name));
    carry("email", familyEmail, parents.map((p) => p.name));

    drafts.push({
      row,
      id: normalizeAdmissionNo(admissionNo) ?? `row-${row}`,
      name: name || null,
      admissionNo,
      rollNo,
      classWords: placed === null ? null : "unread" in placed ? placed.unread : placed.words,
      classId: null,
      sectionId: null,
      dateOfBirth,
      admittedOn,
      admittedOnFrom: admittedOn === null ? null : listed !== null ? "list" : "chosen",
      classOnAdmission: null,
      parents,
      late,
      hit,
      section,
      classAs: placed !== null && !("unread" in placed) ? placed.as : null,
      admittedHit,
      admittedWords,
      admittedAs: admitted?.as ?? null,
      placeholder,
      carried,
      ofWhom,
      second,
      noName,
    });
  });

  // Two children of one school never share an admission number, compared as the database compares them.
  const byId = new Map<string, number[]>();
  for (const d of drafts) byId.set(d.id, [...(byId.get(d.id) ?? []), d.row]);
  for (const [id, holders] of byId) {
    if (holders.length > 1) for (const row of holders) problems.push({ row, kind: "sameAdmissionNo", admissionNo: id });
  }

  // Two Classes before Class I that go by different names are never joined as one ("Play Group" and "Pre-Nursery", "Prep" and "UKG"):
  // where a list holds both on one level, Rahat does not choose which is which, and the Rahat team places each.
  const families = new Map<number, Set<string>>();
  for (const d of drafts) {
    for (const hit of [d.hit, d.admittedHit]) {
      if (hit?.kind === "known") families.set(hit.level, (families.get(hit.level) ?? new Set<string>()).add(hit.family));
    }
  }
  const clashes = (hit: ClassHit | null) => hit !== null && hit.kind === "known" && families.get(hit.level)!.size > 1;
  for (const d of drafts) {
    if (clashes(d.hit)) {
      ask(d.row, headingOf("class"), d.classAs!);
      d.hit = null;
      d.section = null;
      d.classAs = null;
    }
    if (clashes(d.admittedHit)) {
      ask(d.row, headingOf("admittedClass"), d.admittedAs!);
      d.admittedHit = null;
    }
  }

  // The Classes: one for each the list holds, however it is written.
  const numeralsUsed: Numerals = numerals.numbers > numerals.roman ? "numbers" : "roman";
  const classWord: ClassWord = options.classWord ?? [...words.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Class";
  type Held = {
    hit: ClassHit;
    id: string;
    name: string;
    shortName: string;
    spellings: string[];
    rows: number[];
    /** The Sections' names as first written, by their key. */
    sections: Map<string, string>;
    /** The rows that name no Section. */
    unnamed: number[];
    first: number;
    /** True once Rahat read it from the list's own words, not only from the Rahat team's answer. */
    read: boolean;
  };
  const held = new Map<string, Held>();
  const namesOf = (hit: ClassHit): { name: string; shortName: string } => {
    if (hit.kind === "numbered") {
      const numeral = classNumeral(hit.level, numeralsUsed);
      return { name: `${classWord} ${numeral}`, shortName: numeral };
    }
    return { name: hit.words, shortName: hit.kind === "chosen" && hit.shortName !== null ? hit.shortName : hit.words };
  };
  const holdClass = (hit: ClassHit): Held => {
    const identity = identityOf(hit);
    let entry = held.get(identity);
    if (!entry) {
      entry = { hit, id: classIdOf(hit), ...namesOf(hit), spellings: [], rows: [], sections: new Map(), unnamed: [], first: held.size, read: false };
      held.set(identity, entry);
    }
    if (hit.kind === "numbered" && !hit.chosen) entry.read = true;
    return entry;
  };
  for (const d of drafts) {
    if (!d.hit) continue;
    const entry = holdClass(d.hit);
    entry.rows.push(d.row);
    if (d.classAs !== null && !entry.spellings.includes(d.classAs)) entry.spellings.push(d.classAs);
    if (d.section === null) entry.unnamed.push(d.row);
    else if (!entry.sections.has(wordsKey(d.section))) entry.sections.set(wordsKey(d.section), d.section);
    d.classId = entry.id;
  }
  for (const d of drafts) {
    if (d.admittedHit) d.classOnAdmission = holdClass(d.admittedHit).id;
    // Only where the list says nothing: words it does say and Rahat cannot read are never replaced by the Class the child is in now.
    else if (d.hit && d.admittedWords === "") d.classOnAdmission = d.classId;
  }
  const holdersOf = (entry: Held) => drafts.filter((d) => d.classId === entry.id || d.classOnAdmission === entry.id);
  // A school's Classes each have a name and a short name of their own, whatever their case.
  for (const field of ["name", "shortName"] as const) {
    const by = new Map<string, Held[]>();
    for (const entry of held.values()) by.set(entry[field].toLowerCase(), [...(by.get(entry[field].toLowerCase()) ?? []), entry]);
    for (const same of by.values()) {
      if (same.length < 2) continue;
      for (const entry of same) for (const d of holdersOf(entry)) problems.push({ row: d.row, kind: "sameClassName", words: entry[field] });
    }
  }
  for (const entry of held.values()) {
    const tooLong = Array.from(entry.name).length > FIELD_LIMITS.classLevelName;
    const noShort = !tooLong && Array.from(entry.shortName).length > FIELD_LIMITS.classShortName;
    const holders = holdersOf(entry);
    if (tooLong) for (const d of holders) problems.push({ row: d.row, kind: "longClass", words: cut(entry.name, FIELD_LIMITS.classLevelName) });
    if (noShort) for (const d of holders) problems.push({ row: d.row, kind: "classShortName", words: entry.name });
    // A Class with named Sections has no unnamed one: a row without its Section cannot be placed.
    if (entry.sections.size > 0) for (const row of entry.unnamed) problems.push({ row, kind: "noSection" });
  }
  const sectionIdOf = (entry: Held, section: string | null) => `${entry.id}/${section === null ? "-" : slug(wordsKey(section))}`;
  for (const d of drafts) {
    if (!d.hit) continue;
    const entry = held.get(identityOf(d.hit))!;
    if (d.section === null && entry.sections.size > 0) continue;
    d.sectionId = sectionIdOf(entry, d.section);
  }

  const blocked = new Set(problems.map((p) => p.row));
  const fit = drafts.filter((d) => !blocked.has(d.row) && d.name !== null && d.hit !== null && d.admittedOn !== null && d.sectionId !== null && d.classOnAdmission !== null);

  // The records: only what the rows that fit hold.
  const usedClasses = new Set(fit.flatMap((d) => [d.classId!, d.classOnAdmission!]));
  const ordered = [...held.values()]
    .filter((entry) => usedClasses.has(entry.id))
    .sort((a, b) => (a.hit.level ?? Infinity) - (b.hit.level ?? Infinity) || a.first - b.first);
  const classRecords: ClassRecord[] = ordered.map((entry, i) => ({ id: entry.id, name: entry.name, short_name: entry.shortName, level: entry.hit.level, order: i + 1 }));
  const sectionRecords: SectionRecord[] = [];
  const seenSections = new Set<string>();
  for (const entry of ordered) {
    for (const d of fit) {
      if (d.classId !== entry.id || seenSections.has(d.sectionId!)) continue;
      seenSections.add(d.sectionId!);
      sectionRecords.push({ id: d.sectionId!, session: options.session.id, class: entry.id, name: d.section === null ? null : entry.sections.get(wordsKey(d.section))! });
    }
  }

  const rowsOf = <T>(by: Map<T, number[]>, key: T, row: number) => {
    const held = by.get(key);
    if (held) held.push(row);
    else by.set(key, [row]);
  };
  const chosenRows: number[] = [];
  const guessedClass: number[] = [];
  const ofWhom = new Map<"phone" | "email", number[]>();
  const seconds = new Map<"phone" | "email", number[]>();
  const unnamed = new Map<Parent, number[]>();
  const noParent: number[] = [];
  const placeholders: number[] = [];
  const lateRows: number[] = [];

  // A phone or an email joins two rows' parent only where one name carries it in every row that holds it. A number or an address that
  // rows naming different people also carry (the school's own, an agent's, a neighbour's) is nobody's in particular, and joins no one.
  // Every row that was read counts, also one that does not fit, and so does a contact the row holds and Rahat left off: a shared
  // "Mobile No." beside two parents' names is carried by both of them.
  const shared = new Set<string>();
  const joins = (what: "phone" | "email"): Set<string> => {
    const carriers = new Map<string, Set<string>>();
    for (const d of drafts) {
      for (const [contact, names] of d.carried[what]) {
        const before = carriers.get(contact);
        carriers.set(contact, before === undefined ? names : new Set([...before].filter((n) => names.has(n))));
      }
    }
    for (const [contact, names] of carriers) if (names.size === 0) shared.add(contact);
    return new Set([...carriers].filter(([, names]) => names.size > 0).map(([contact]) => contact));
  };
  const joinPhones = joins("phone");
  const joinEmails = joins("email");

  const childRecords: ChildRecord[] = [];
  const placeRecords: PlaceRecord[] = [];
  const guardianRecords: GuardianRecord[] = [];
  const linkRecords: GuardianLinkRecord[] = [];
  const guardianRows = new Map<string, number[]>();
  const guardiansNamed = new Map<string, GuardianRecord[]>();
  const guardiansOf = new Map<number, string[]>();
  for (const d of fit) {
    if (d.admittedOnFrom === "chosen") chosenRows.push(d.row);
    if (d.admittedHit === null && sessionStart !== null && d.admittedOn! < sessionStart) guessedClass.push(d.row);
    for (const who of d.noName) rowsOf(unnamed, who, d.row);
    for (const what of d.ofWhom) rowsOf(ofWhom, what, d.row);
    for (const what of d.second) rowsOf(seconds, what, d.row);
    if (d.parents.length === 0) noParent.push(d.row);
    if (d.placeholder) placeholders.push(d.row);
    if (d.late.length > 0) lateRows.push(d.row);

    // A father's or a mother's name on the child's own record: the living parent's, or the words the list has for one who has died, where they hold a name.
    const named = (who: Parent) => d.parents.find((p) => p.who === who)?.name ?? d.late.find((p) => p.who === who && !ONLY_LATE.test(wordsKey(p.name)))?.name;
    childRecords.push({
      id: d.id,
      full_name: d.name!,
      ...(d.admissionNo ? { admission_no: d.admissionNo } : {}),
      ...(d.dateOfBirth ? { date_of_birth: d.dateOfBirth } : {}),
      ...(named("father") !== undefined ? { father_name: named("father")! } : {}),
      ...(named("mother") !== undefined ? { mother_name: named("mother")! } : {}),
      admitted_on: d.admittedOn!,
      class_on_admission: d.classOnAdmission!,
      // What Rahat filled in itself, so a certificate holds back exactly that and the office can correct it (#1895, option B).
      // The Class the child is in now is the Class they joined only when the list's own day falls in this session.
      ...(d.admittedOnFrom === "chosen" ? { admitted_on_filled_in: true as const } : {}),
      ...(d.admittedHit === null && !(d.admittedOnFrom === "list" && sessionStart !== null && d.admittedOn! >= sessionStart)
        ? { class_on_admission_filled_in: true as const }
        : {}),
    });
    placeRecords.push({
      id: `place/${d.id}`,
      child: d.id,
      section: d.sectionId!,
      from: sessionStart !== null && sessionStart > d.admittedOn! ? sessionStart : d.admittedOn!,
      ...(d.rollNo ? { roll_no: d.rollNo } : {}),
    });

    const linked: string[] = [];
    for (const p of d.parents) {
      const key = wordsKey(p.name);
      // The same person only by name and a phone or email that is theirs alone, never by name alone; and never where the two rows give that name different phones or different emails.
      let guardian = (guardiansNamed.get(key) ?? []).find(
        (g) =>
          ((p.phone !== null && joinPhones.has(p.phone) && g.phone === p.phone) || (p.email !== null && joinEmails.has(p.email) && g.email === p.email)) &&
          (p.phone === null || g.phone === undefined || g.phone === p.phone) &&
          (p.email === null || g.email === undefined || g.email === p.email),
      );
      if (guardian) {
        if (guardian.phone === undefined && p.phone !== null) guardian.phone = p.phone;
        if (guardian.email === undefined && p.email !== null) guardian.email = p.email;
      } else {
        guardian = { id: `${p.who}/${d.id}`, full_name: p.name, ...(p.phone ? { phone: p.phone } : {}), ...(p.email ? { email: p.email } : {}) };
        guardianRecords.push(guardian);
        guardiansNamed.set(key, [...(guardiansNamed.get(key) ?? []), guardian]);
      }
      if (linked.includes(guardian.id)) continue;
      linked.push(guardian.id);
      rowsOf(guardianRows, guardian.id, d.row);
      linkRecords.push({ id: `${guardian.id}>${d.id}`, child: d.id, guardian: guardian.id, relation: p.relation });
    }
    if (linked.length === 1) linkRecords[linkRecords.length - 1]!.primary_contact = true;
    guardiansOf.set(d.row, linked);
  }

  for (const [c, held] of untoldRows) notes.push({ kind: "classColumn", heading: columns.find((col) => col.index === c)?.heading ?? "", rows: held });
  if (chosenRows.length > 0) notes.push({ kind: "admittedOnChosen", rows: chosenRows });
  if (guessedClass.length > 0) notes.push({ kind: "classOnAdmission", rows: guessedClass });
  for (const [what, held] of ofWhom) notes.push({ kind: "contactOfWhom", what, rows: held });
  for (const [what, held] of seconds) notes.push({ kind: "secondContact", what, rows: held });
  for (const [who, held] of unnamed) notes.push({ kind: "contactNoName", who, rows: held });
  if (placeholders.length > 0) notes.push({ kind: "placeholderPhone", rows: placeholders });
  if (lateRows.length > 0) notes.push({ kind: "lateParent", rows: lateRows });
  if (noParent.length > 0) notes.push({ kind: "noParent", rows: noParent });
  for (const g of guardianRecords) {
    const holders = guardianRows.get(g.id) ?? [];
    if (holders.length > 1) notes.push({ kind: "sameParent", name: g.full_name, rows: holders });
  }
  // A parent signs in with their email, and one email signs in one person.
  const emailed = new Map<string, GuardianRecord[]>();
  for (const g of guardianRecords) if (g.email !== undefined) emailed.set(g.email, [...(emailed.get(g.email) ?? []), g]);
  const sameEmail = new Set<number>();
  for (const sharing of emailed.values()) {
    if (sharing.length > 1) for (const g of sharing) for (const row of guardianRows.get(g.id) ?? []) sameEmail.add(row);
  }
  if (sameEmail.size > 0) notes.push({ kind: "sameEmail", rows: [...sameEmail].sort((a, b) => a - b) });

  // The same father and mother by name, with no record in common: perhaps one family, never joined here.
  const pairs = new Map<string, number[]>();
  for (const d of fit) {
    const father = d.parents.find((p) => p.who === "father");
    const mother = d.parents.find((p) => p.who === "mother");
    if (father && mother) rowsOf(pairs, `${wordsKey(father.name)}|${wordsKey(mother.name)}`, d.row);
  }
  for (const holders of pairs.values()) {
    if (holders.length < 2) continue;
    const first = guardiansOf.get(holders[0]!) ?? [];
    const shared = first.some((id) => holders.every((row) => (guardiansOf.get(row) ?? []).includes(id)));
    if (!shared) notes.push({ kind: "maybeSiblings", rows: holders });
  }

  // One child entered twice, perhaps: the same name in one Section, or with the same date of birth.
  const twice = new Map<string, { name: string; rows: number[] }>();
  for (const d of drafts) {
    if (!d.name) continue;
    for (const beside of [d.sectionId ? `s:${d.sectionId}` : null, d.dateOfBirth ? `d:${d.dateOfBirth}` : null]) {
      if (beside === null) continue;
      const key = `${wordsKey(d.name)}|${beside}`;
      const entry = twice.get(key);
      if (entry) entry.rows.push(d.row);
      else twice.set(key, { name: d.name, rows: [d.row] });
    }
  }
  const told = new Set<string>();
  for (const { name, rows: holders } of twice.values()) {
    const mark = holders.join(",");
    if (holders.length > 1 && !told.has(mark)) {
      told.add(mark);
      notes.push({ kind: "sameName", name, rows: holders });
    }
  }

  const classes: ClassReading[] = [...held.values()]
    .sort((a, b) => (a.hit.level ?? Infinity) - (b.hit.level ?? Infinity) || a.first - b.first)
    .map((entry) => ({
      id: entry.id,
      spellings: entry.spellings,
      name: entry.name,
      shortName: entry.shortName,
      level: entry.hit.level,
      placedBy: entry.hit.kind === "chosen" ? "chosen" : entry.hit.kind === "known" ? "name" : entry.read ? "numeral" : "chosen",
      sections: entry.sections.size > 0 ? [...entry.sections.values()] : entry.unnamed.length > 0 ? [null] : [],
      rows: entry.rows,
    }));

  problems.sort((a, b) => a.row - b.row);
  const children: StudentRow[] = drafts.map((d) => ({
    row: d.row,
    id: d.id,
    name: d.name,
    admissionNo: d.admissionNo,
    rollNo: d.rollNo,
    classWords: d.classWords,
    classId: d.classId,
    sectionId: d.sectionId,
    dateOfBirth: d.dateOfBirth,
    admittedOn: d.admittedOn,
    admittedOnFrom: d.admittedOnFrom,
    classOnAdmission: d.classOnAdmission,
    parents: d.parents,
    late: d.late,
  }));
  return {
    children,
    records: { classes: classRecords, sections: sectionRecords, children: childRecords, places: placeRecords, guardians: guardianRecords, guardian_links: linkRecords },
    problems,
    notes,
    classes,
    unread: [...unread.values()],
    cutShort,
    sharedContacts: [...shared],
  };
}
