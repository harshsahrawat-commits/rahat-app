/**
 * Reading a school's staff list (capability 6; docs/adapting-plan.md, section
 * 5.2, step 2: part N2 of pull request A4, whose student list is N3): the
 * office's own list of its people, an
 * Excel sheet or a CSV as rows of words, read into the import format's
 * `staff` records (docs/school-import-format.md), which the loader and the
 * plan's apply step already take.
 *
 * No model reads the list, as no model reads the timetable or the salary
 * sheet: the headings are matched to the words staff registers use, each
 * post title is placed under one of Rahat's kinds of account from Rahat's own
 * post titles (lib/school/presets.ts) and the titles the UDISE+ census uses
 * (docs/staff-kinds.md), and every row that does not fit is named with why:
 * no name, a post Rahat cannot place, a day it cannot read, a phone of the
 * wrong length, the same employee code twice. The Rahat team corrects a
 * column, or chooses a kind once for a post title, and reads the list again;
 * nothing here saves anything, and nothing a school wrote is changed except
 * to tidy its spaces and to write a known post title as Rahat writes it
 * ("P.G.T. (Physics)" is Rahat's "PGT").
 *
 * Without an employee code a person's id is their row, so a list read twice
 * gives the same ids only if its rows did not move; matching people to those
 * already in the school is the apply step's (A12), and two people with the
 * same name are noted, never merged.
 *
 * Pure: no Supabase, no React.
 */

import { EMAIL_REGEX } from "@/lib/contact";
import { cut, headingKey, readDay } from "@/lib/pay/sheet";
import { PRESET_POST_TITLES } from "@/lib/school/presets";

/** At most this many rows under the headings; a large school has a few hundred staff. */
export const STAFF_LIST_MAX_ROWS = 2000;
/** Columns read from each row. */
export const STAFF_LIST_MAX_COLUMNS = 60;
/** The headings row is looked for in the first rows only, under any title the list has. */
const HEADING_ROWS = 15;
/** A post title is at most this long, as staff_designations takes. */
export const POST_TITLE_CHARS = 40;
/** A post cell longer than this is not read at all: no title is that long, and reading a cell of many brackets is slow. */
const READ_CHARS = 200;
/** A name longer than this is not a name: most often a note typed into the name column. */
export const NAME_CHARS = 120;
/** An import record's id is at most this long (docs/school-import-format.md). */
export const ID_CHARS = 200;

/** The kinds of account a package may name (scripts/school-import/package.mjs, STAFF_KINDS); the admin is school:create's. */
export const STAFF_KINDS = ["principal", "teacher", "counselor", "office", "accounts", "medical", "library_lab", "transport", "driver", "marshal", "support"] as const;
export type StaffKind = (typeof STAFF_KINDS)[number];
/** Where a post is placed: a kind of account, or the admin, whom school:create makes. */
export type Placement = StaffKind | "admin";

/** What a column holds. "skip" is a column Rahat leaves out (a serial number, a date of birth, a subject). */
export const COLUMN_ROLES = [
  "skip",
  "name",
  "firstName",
  "middleName",
  "lastName",
  "code",
  "post",
  "category",
  "department",
  "email",
  "phone",
  "joinedOn",
  "leftOn",
] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

export type Column = { index: number; heading: string; role: ColumnRole };

const NAME_PARTS: ColumnRole[] = ["firstName", "middleName", "lastName"];

// A Map, so a heading such as "Constructor" never reads a plain object's own properties.
const GUESSES = new Map<string, ColumnRole>();
function know(role: ColumnRole, ...keys: string[]) {
  for (const k of keys) GUESSES.set(k, role);
}
know("name", "name", "staff name", "employee name", "emp name", "name of employee", "name of the employee", "name of staff", "name of the staff", "full name", "employee", "teacher name", "name of teacher", "name of the teacher", "staff member");
know("firstName", "first name", "given name");
know("middleName", "middle name");
know("lastName", "last name", "surname", "family name");
know("code", "employee code", "emp code", "code", "employee id", "emp id", "staff id", "staff code", "id", "employee no", "emp no", "employee number", "staff no", "staff number", "payroll id");
know("post", "designation", "post", "post title", "position", "role", "job title", "post held", "current post held", "designation post", "post designation");
know("category", "category", "staff type", "type", "teaching non teaching", "staff category", "employee type", "type of staff", "nature of post");
know("department", "department", "dept", "department name", "wing");
know("email", "email", "e mail", "email id", "e mail id", "email address", "mail", "mail id", "official email");
know("phone", "phone", "mobile", "mobile no", "mobile number", "phone no", "phone number", "contact", "contact no", "contact number", "cell", "cell no", "whatsapp", "whatsapp no", "whatsapp number");
know("joinedOn", "date of joining", "joining date", "doj", "joined on", "date joined", "appointment date", "date of appointment", "joining");
know("leftOn", "date of leaving", "leaving date", "dol", "left on", "relieving date", "date of relieving", "relieved on", "last working day", "last working date");

/** Text as Rahat keeps it: one line, no control characters, no spaces at the ends. */
export function tidy(words: string): string {
  return words.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Rahat's guess at what a column holds, from its heading. */
export function guessColumn(heading: string): ColumnRole {
  const key = headingKey(heading.replace(/\./g, ""));
  return key ? (GUESSES.get(key) ?? "skip") : "skip";
}

/** The row (counted from 0) that holds the headings: the first with a column naming the person and another Rahat knows. */
export function findHeadings(rows: readonly (readonly string[])[]): number | null {
  for (let r = 0; r < Math.min(rows.length, HEADING_ROWS); r++) {
    const roles = rows[r]!.slice(0, STAFF_LIST_MAX_COLUMNS).map(guessColumn);
    const names = roles.includes("name") || roles.some((x) => NAME_PARTS.includes(x));
    if (names && roles.filter((x) => x !== "skip").length >= 2) return r;
  }
  return null;
}

/** Each column of the headings row with what it holds: the Rahat team's choice where it made one (one role per column, in order), else Rahat's guess. */
export function readColumns(headings: readonly string[], chosen: readonly ColumnRole[] | null = null): Column[] {
  const columns: Column[] = [];
  headings.slice(0, STAFF_LIST_MAX_COLUMNS).forEach((raw, index) => {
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

/** A teaching grade, whose bracket only names a subject: "PGT (Physics)" is a PGT. */
const GRADE = /^(pgt|tgt|prt|ntt|pet|pti|post graduate teacher|trained graduate teacher|primary teacher|nursery teacher)$/;

/** A post's words without case, dots or its bracketed part: "P.G.T. (Physics)" is "pgt". */
function baseKey(post: string): string {
  return headingKey(post.replace(/\./g, ""));
}

/**
 * A post title's key: its words without case or dots. A bracket's words stay,
 * because they can name the work ("In-charge (Transport)" is not the school's
 * In-charge), except after a teaching grade, where they only name the subject.
 * It is the key the Rahat team's choice for a title is kept under.
 */
export function postKey(post: string): string {
  const base = baseKey(post);
  return GRADE.test(base) ? base : headingKey(post.replace(/\./g, "").replace(/[()]/g, " "));
}

const PRESETS = new Map(PRESET_POST_TITLES.flatMap((p) => [[baseKey(p.name), p] as const, [postKey(p.name), p] as const]));
const presetName = (key: string) => PRESET_POST_TITLES.find((p) => p.key === key)!.name;

/**
 * Words a bracket can hold that only qualify a post, never name other work:
 * "(Acting)", "(I/C)", "(In-charge)", "(Primary Wing)", "(Sr. Sec.)". A
 * bracket of these is read as no part of the post, so it can never move a
 * post to another kind.
 */
const QUALIFIER_WORDS = new Set([
  ...["acting", "officiating", "offg", "i", "c", "ic", "in", "charge", "incharge", "cum", "and"],
  ...["pre", "primary", "middle", "secondary", "senior", "junior", "sr", "jr", "sec", "higher", "hr", "wing", "section", "school", "block", "kg", "nursery"],
]);

/**
 * Words that, at the end of a title, only say how the post is held: "Vice
 * Principal Acting", "Principal IC". "I" and "C" count only as the pair of
 * "I/C": a lone "I" ends "Vice Principal I", which is no more the Vice
 * Principal than "Vice Principal II" is.
 */
const STATUS_WORDS = new Set(["acting", "officiating", "offg", "ic"]);

/** A post's key without its bracketed part, and without status words at its end ("principal i c" is "principal"), unless nothing is left. */
function bareKey(post: string): string {
  const words = baseKey(post).split(" ");
  let end = words.length;
  for (;;) {
    if (end > 2 && words[end - 2] === "i" && words[end - 1] === "c") end -= 2;
    else if (end > 1 && STATUS_WORDS.has(words[end - 1]!)) end -= 1;
    else break;
  }
  return words.slice(0, end).join(" ");
}

/** True when every bracket in a post only qualifies it (or it has none). */
function qualifiesOnly(post: string): boolean {
  return [...post.replace(/\./g, "").matchAll(/\(([^()]*)\)/g)].every((m) =>
    headingKey(m[1]!)
      .split(" ")
      .every((w) => w === "" || QUALIFIER_WORDS.has(w)),
  );
}

/**
 * Posts Rahat places by their words, in order: the first that matches wins,
 * so "Lab attendant" is a library and lab post before "attendant" is support,
 * and "Accounts clerk" is accounts before "clerk" is the office. A title is
 * Rahat's own where the post is one (a PGT written any way is "PGT").
 */
const RULES: { pattern: RegExp; kind: Placement; title?: string }[] = [
  { pattern: /^(school )?(administrator|admin)$/, kind: "admin" },
  // The principal's own posts only as a whole title: "Steno to Principal" or
  // "Principal's Driver" works for the principal, and is placed below.
  { pattern: /^(acting |officiating |offg )?vice principal$/, kind: "principal", title: presetName("vice_principal") },
  { pattern: /^(acting |officiating |offg )?principal( in charge)?$/, kind: "principal" },
  { pattern: /^head ?(mistress|master)$/, kind: "principal" },
  { pattern: /\b(pa|ps|personal assistant|personal secretary|secretary)\b/, kind: "office" },
  { pattern: /\bpgt\b|\bpost graduate teacher\b/, kind: "teacher", title: presetName("pgt") },
  { pattern: /\btgt\b|\btrained graduate teacher\b/, kind: "teacher", title: presetName("tgt") },
  // Before PRT, whose "primary teacher" is also inside "pre primary teacher".
  { pattern: /\bntt\b|\bnursery teacher\b|\bpre primary teacher\b|\bkindergarten teacher\b|\bkg teacher\b/, kind: "teacher", title: presetName("ntt") },
  { pattern: /\bprt\b|\bprimary teacher\b/, kind: "teacher", title: presetName("prt") },
  { pattern: /\bpet\b|\bpti\b|\bphysical education\b|\bsports teacher\b|\bgames teacher\b/, kind: "teacher", title: presetName("pet") },
  // The front desk that talks to new families, before "counsellor" (who sees
  // every child's health): "Admission Counsellor" is the office's.
  { pattern: /\badmission/, kind: "office" },
  { pattern: /\bspecial educator\b|\bcounsel+or\b/, kind: "counselor" },
  // "Faculty" with the teachers, before the accounts and office below: an
  // "Accounts Faculty" teaches commerce.
  { pattern: /\bteacher\b|\bhod\b|\bhead of department\b|\blecturer\b|\bfaculty\b/, kind: "teacher" },
  // "Library attendant" as a whole first, so the whole post is this rule's (readKey).
  { pattern: /\blibrary (assistant|asst|attendant|attender|helper|clerk)\b|\blibrar|\blab(oratory)? (assistant|asst|attendant|attender|technician|technical assistant|instructor)\b|\bit technician\b/, kind: "library_lab" },
  // Two user types who open only their own bus (the owner, 22 December 2026;
  // docs/transport.md); the Transport kind keeps every child's bus, so it is
  // the in-charge's. Before "transport": a "Transport Driver" drives and a
  // "Transport Marshal" rides along.
  { pattern: /\bdriver\b/, kind: "driver" },
  { pattern: /\bconductor\b|\bmarshall?\b|\bbus (attendant|attender|helper)\b/, kind: "marshal" },
  { pattern: /\btransport\b/, kind: "transport" },
  { pattern: /\bnurse\b|\bmedical\b|\bdoctor\b|\bcompounder\b|\binfirmary\b/, kind: "medical" },
  // Support before accounts and the office: an "Office Boy" or an "Accounts
  // Peon" is on record only, and never sees families or pay.
  { pattern: /\bpeon\b|\boffice boy\b|\bmts\b|\bmulti tasking\b|\bguard\b|\bwatchman\b|\bchowkidar\b|\bsecurity\b|\bhousekeeping\b|\bsweeper\b|\bcleaner\b|\ba{1,2}yah?\b|\bmaid\b|\bgardener\b|\bmali\b|\bmaintenance\b|\belectrician\b|\bplumber\b|\bcarpenter\b|\battendant\b|\battender\b|\bhelper\b|\bchaprasi\b|\bsafai\b|\bcook\b/, kind: "support" },
  // Whole words: "Accountancy" is a subject, not the accounts office.
  { pattern: /\baccounts?\b|\baccountant\b|\baccounting\b|\bcashier\b|\bbursar\b|\bfinance\b/, kind: "accounts" },
  { pattern: /\bclerk\b|\bldc\b|\budc\b|\breceptionist\b|\boffice\b|\bsuperintendent\b|\bdata entry\b|\bcomputer operator\b|\bsteno|\btypist\b|\badministrative\b/, kind: "office" },
  // Last, so "Transport Coordinator" and "Admission Coordinator" are placed by their work first.
  { pattern: /\bcoordinator\b|\beducator\b|\binstructor\b/, kind: "teacher" },
];

/**
 * Words for a post that opens nothing of the school ("Peon", "Sweeper",
 * "Driver", "Medical Attendant"'s "attendant"), under the kind each is. A title placed under another kind whose other words still
 * hold one ("Medical Room Sweeper", "Admission Office Peon", "Library
 * Driver") names two jobs, and is left to the Rahat team. A rule that names
 * the whole post accounts for its words: "Lab Attendant" is one job. "Security" is not among them: a "Cyber Security
 * Teacher" teaches.
 */
const SUPPORT_WORDS: { pattern: RegExp; kind: StaffKind }[] = [
  { pattern: /\bdriver\b/, kind: "driver" },
  { pattern: /\bconductor\b|\bmarshall?\b/, kind: "marshal" },
  { pattern: /\bpeon\b|\boffice boy\b|\bmts\b|\bmulti tasking\b|\bguard\b|\bwatchman\b|\bchowkidar\b|\bhousekeeping\b|\bsweeper\b|\bcleaner\b|\ba{1,2}yah?\b|\bmaid\b|\bgardener\b|\bmali\b|\bmaintenance\b|\belectrician\b|\bplumber\b|\bcarpenter\b|\battendant\b|\battender\b|\bhelper\b|\bchaprasi\b|\bsafai\b|\bcook\b/, kind: "support" },
];

/** A department's words that say where its people belong, for a post Rahat cannot place by itself. */
const DEPARTMENTS: { pattern: RegExp; kind: StaffKind }[] = [
  { pattern: /\baccounts?\b|\baccounting\b|\bfinance\b/, kind: "accounts" },
  // Not "health": "Health & Physical Education" is the sports department.
  { pattern: /\bmedical\b|\binfirmary\b/, kind: "medical" },
  { pattern: /\blibrary\b|\blab(oratory)?\b/, kind: "library_lab" },
  { pattern: /\btransport\b/, kind: "transport" },
  { pattern: /\boffice\b|\badmission|\breception\b/, kind: "office" },
];

/** Where one key of a post places it, the title Rahat writes, and the rule that placed it (null for a preset); null when nothing does. */
function placeKey(key: string, post: string): { kind: Placement; title: string; pattern: RegExp | null } | null {
  if (!key) return null;
  const preset = PRESETS.get(key);
  if (preset) return { kind: preset.kind as Placement, title: preset.name, pattern: null };
  const rule = RULES.find((r) => r.pattern.test(key));
  return rule ? { kind: rule.kind, title: rule.title ?? tidy(post), pattern: rule.pattern } : null;
}

/** How Rahat reads a post title: where it places it, or null, and the kinds its readings give when they disagree. */
export type PostRead = { placed: { kind: Placement; title: string } | null; couldBe: Placement[] };

/**
 * How Rahat reads one post title. A title of two posts joined by "cum" or a
 * slash is placed only when both are placed the same way (postsIn). One
 * post's title is read with its bracket's words ("In-charge (Transport)"),
 * once more for each place a bracket names when it names several
 * (placesApart), and without them ("In-charge"), and places the post only
 * when every reading agrees and none names a second job (see SUPPORT_WORDS). When they differ, one of them placing it
 * and the other not included ("Attender (Accounts)", "In-charge
 * (Examination)"), no order of the rules is right for every title ("Faculty
 * (Accounts)" teaches, "Peon (Admission Cell)" is a peon), so Rahat leaves
 * the post unplaced and names the kinds the readings give (couldBe), for the
 * Rahat team to place. A bracket that only qualifies the post ("(Acting)",
 * "(Primary Wing)") or follows a teaching grade is no part of it.
 */
export function readPost(post: string): PostRead {
  // A cell too long to be a post title is not read: its length is named (longPost), and reading it could take long.
  if (Array.from(post).length > READ_CHARS) return { placed: null, couldBe: [] };
  // "Driver cum Electrician", "Clerk/Peon" or "Accountant & Peon" is two posts
  // in one title: each is read, and the title is placed only when they agree
  // ("Electrician cum Plumber").
  const parts = PRESETS.has(postKey(post)) || PRESETS.has(baseKey(post)) ? [post] : postsIn(post).flatMap(postsJoinedBy);
  if (parts.length > 1) {
    const reads = parts.map((part, i) => {
      const before = i < parts.length - 1 ? sharedPost(part, parts.at(-1)!) : part;
      return readOnePost(before === part && i > 0 ? sharedAfter(part, parts[0]!) : before);
    });
    const kinds = new Set(reads.map((r) => r.placed?.kind ?? null));
    const kind = reads[0]!.placed?.kind;
    // The school's own wording is kept: no one title of Rahat's names both posts ("TGT/PGT").
    if (kinds.size === 1 && reads.every((r) => r.couldBe.length === 0)) return { placed: kind ? { kind, title: tidy(post) } : null, couldBe: [] };
    const all = reads.flatMap((r) => [r.placed?.kind, ...r.couldBe]).filter((k): k is Placement => k !== undefined);
    return { placed: null, couldBe: [...new Set(all)] };
  }
  return readOnePost(post);
}

/**
 * Where a short form beside a slash starts and ends as a word of its own: not
 * inside a word, and not one letter of a dotted short form ("P.A./C.O.",
 * "P.G.T./T.G.T."), though a dot may end the word before ("Sr.A/c").
 */
const OWN_START = "(?<![a-z0-9])(?<!(?<![a-z0-9])[a-z]\\.)";
const OWN_END = "(?![a-z0-9])(?!\\.[a-z](?![a-z0-9]))";

/**
 * "I/C", "A/c", "A/cs", "1/2" or "V/VI": a slash between single letters, between
 * digits or between the Roman numerals of Classes joins no two posts or
 * places. A letter of a dotted short form is not single: "P.G.T./T.G.T." is
 * two posts.
 */
const ROMAN = "(?:xii|xi|x|ix|viii|vii|vi|v|iv|iii|ii|i)";
const NOT_A_JOIN = new RegExp(
  [
    `${OWN_START}(?:[a-z]|${ROMAN})\\.?\\s*\\/\\s*(?:[a-z]|${ROMAN})\\.?${OWN_END}`,
    `${OWN_START}a\\.?\\s*\\/\\s*cs\\.?${OWN_END}`,
    "\\d\\s*\\/\\s*\\d",
  ].join("|"),
  "gi",
);

/** Words split where a join falls, keeping each bracket and each slash of NOT_A_JOIN whole. */
function splitJoins(words: string, joins: RegExp): string[] {
  const held: string[] = [];
  const hold = (whole: string) => `\u0000${held.push(whole) - 1}\u0000`;
  return words
    .replace(/\([^()]*\)/g, hold)
    .replace(NOT_A_JOIN, hold)
    .split(joins)
    .map((part) => part.replace(/\u0000(\d+)\u0000/g, (_, i: string) => held[Number(i)]!).trim())
    .filter((part) => part !== "");
}

/**
 * The posts a title joins with "cum" ("Clerk cum Peon", "Clerk-cum-Peon") or
 * a slash ("Clerk/Peon"), outside its brackets: "Teacher (Hindi cum
 * Sanskrit)" is one post, and so is "Principal I/C".
 */
function postsIn(post: string): string[] {
  return splitJoins(post, /[\s-]+cum[\s-]+|\s*\/\s*/i);
}

const readsAsPost = (read: PostRead) => read.placed !== null || read.couldBe.length > 0;

/**
 * "Accountant & Peon" or "Nurse and Receptionist": two posts joined by "&" or
 * "and" outside a bracket, but only when each side reads as a post on its
 * own, since "&" and "and" also join subjects before one post ("Health &
 * Physical Education Teacher", "Hindi and Sanskrit Teacher").
 */
function postsJoinedBy(part: string): string[] {
  const sides = splitJoins(part, /\s*&\s*|\s+and\s+/i);
  return sides.length > 1 && sides.every((side) => readsAsPost(readOnePost(side))) ? sides : [part];
}

/**
 * Words that only say which post of a kind, written before or after it: a
 * subject ("Hindi/Sanskrit Teacher", "TGT Maths/Science"), a level or
 * seniority ("Sr./Jr. Clerk", "LKG/UKG Teacher"), whom it serves
 * ("Male/Female Guard") or the room it works in ("Lab/Library Assistant").
 * Never a post on its own.
 */
const SHARED_WORDS = new Set([
  ...["pre", "primary", "middle", "secondary", "senior", "junior", "sr", "jr", "sec", "higher", "hr", "kg", "nursery"],
  ...["upper", "lower", "head", "assistant", "asst", "deputy", "dy", "chief"],
  ...["male", "female", "gents", "ladies", "lady", "boys", "girls"],
  ...["hindi", "english", "sanskrit", "urdu", "punjabi", "bengali", "bangla", "marathi", "tamil", "telugu", "kannada", "malayalam"],
  ...["gujarati", "odia", "oriya", "assamese", "nepali", "sindhi", "kashmiri", "dogri", "maithili", "konkani", "manipuri", "arabic"],
  ...["persian", "french", "german", "spanish", "japanese", "maths", "math", "mathematics", "science", "physics", "chemistry"],
  ...["biology", "botany", "zoology", "history", "geography", "civics", "economics", "commerce", "business", "accountancy"],
  ...["computer", "computers", "it", "music", "art", "arts", "craft", "dance", "drama", "social", "studies", "sst", "evs"],
  ...["environmental", "psychology", "sociology", "political", "home", "yoga", "physical", "health", "education"],
  ...["eng", "engl", "hin", "skt", "phy", "chem", "bio", "geo", "hist", "eco", "comp", "sci", "pol"],
  ...["lkg", "ukg", "games", "sports", "lab", "laboratory", "library"],
]);

const onlyShared = (words: string) => headingKey(words.replace(/\./g, "")).split(" ").every((w) => SHARED_WORDS.has(w));

/**
 * "Hindi/Sanskrit Teacher" and "Sr./Jr. Clerk" join words before one post,
 * not two posts. So a part that reads as no post and holds only SHARED_WORDS,
 * beside a last part whose first words (as many as the part has) hold only
 * them too, is read with the post those words lead to: "Hindi Teacher". Any
 * other part stays as it is, so an unknown post beside a known one
 * ("Warden/Senior Accountant") stays with the Rahat team.
 */
function sharedPost(part: string, last: string): string {
  if (readsAsPost(readOnePost(part)) || !onlyShared(part)) return part;
  const width = part.split(/\s+/).length;
  const words = last.split(/\s+/);
  if (words.length <= width || !onlyShared(words.slice(0, width).join(" "))) return part;
  return `${part} ${words.slice(width).join(" ")}`;
}

/**
 * "TGT Maths/Science" and "PGT Physics/Chemistry" join subjects after one
 * post, not two posts. So a part after the first that reads as no post and
 * holds only SHARED_WORDS, after a first part whose last words (as many as
 * the part has) hold only them too, is read with the post those words follow:
 * "TGT Science".
 */
function sharedAfter(part: string, first: string): string {
  if (readsAsPost(readOnePost(part)) || !onlyShared(part)) return part;
  const width = part.split(/\s+/).length;
  const words = first.split(/\s+/);
  if (words.length <= width || !onlyShared(words.slice(-width).join(" "))) return part;
  return [...words.slice(0, -width), part].join(" ");
}

/**
 * A title once for each place a bracket of it names: "Clerk (Accounts cum
 * Admission)" is also read as "Clerk (Accounts)" and as "Clerk (Admission)",
 * so a second place in the bracket never settles a post the first leaves
 * open. One bracket is taken apart at a time, so a long title gives a few
 * readings, not every combination of them. "(I/C)" and "(A/c)" are not two
 * places (NOT_A_JOIN).
 */
function placesApart(post: string): string[] {
  const readings = [post];
  for (const bracket of post.matchAll(/\(([^()]*)\)/g)) {
    const places = splitJoins(bracket[1]!, /[\s-]+cum[\s-]+|\s*[/,&]\s*|\s+and\s+/i);
    if (places.length < 2) continue;
    const at = bracket.index!;
    for (const place of places) readings.push(`${post.slice(0, at)}(${place})${post.slice(at + bracket[0].length)}`);
  }
  return readings;
}

/** How Rahat reads a title that names one post (readPost). */
function readOnePost(post: string): PostRead {
  const bare = readKey(bareKey(post), post);
  const wholes = placesApart(post).map((one) => (postKey(one) === baseKey(one) || qualifiesOnly(one) ? bare : readKey(postKey(one), post)));
  const reads = [...wholes, bare];
  if (reads.every((r) => r.couldBe.length === 0 && r.placed?.kind === bare.placed?.kind)) return wholes[0]!;
  const kinds = reads.flatMap((r) => [r.placed?.kind, ...r.couldBe]).filter((k): k is Placement => k !== undefined);
  return { placed: null, couldBe: [...new Set(kinds)] };
}

/** "A/c" is accounts in "Clerk (A/c)" but air conditioning in "A/C Mechanic". It is looked for in the title as written, slash and all. */
const ACCOUNTS_OR_NOT = new RegExp(`${OWN_START}a\\.?\\s*\\/\\s*cs?\\.?${OWN_END}`, "i");

/**
 * One reading of a title: where its key places it, unless the key names a
 * post that opens nothing beside another job (SUPPORT_WORDS), or holds "A/c" and is
 * not placed in accounts by other words, which only the Rahat team can tell.
 */
function readKey(key: string, post: string): PostRead {
  const found = placeKey(key, post);
  if (ACCOUNTS_OR_NOT.test(post) && found?.kind !== "accounts") return { placed: null, couldBe: [...(found ? [found.kind] : []), "accounts"] };
  if (!found) return { placed: null, couldBe: [] };
  const placed = { kind: found.kind, title: found.title };
  if (found.pattern === null || found.kind === "support") return { placed, couldBe: [] };
  // The words the placing rule leaves: "Medical Room Sweeper" leaves "room sweeper".
  const rest = key.replace(new RegExp(found.pattern.source, "g"), " ");
  const second = SUPPORT_WORDS.find((s) => s.pattern.test(rest));
  return second ? { placed: null, couldBe: [found.kind, second.kind] } : { placed, couldBe: [] };
}

/**
 * Every spelling of one title shares its key, and so the Rahat team's one
 * choice for it and one line in the list of posts ("Teacher Counsellor" and
 * "Teacher (Counsellor)"). So Rahat places a title only when every spelling
 * the list holds is placed the same way; otherwise every spelling is left to
 * the Rahat team, with all the kinds its readings give.
 */
function readTitles(posts: Iterable<string>): (post: string) => PostRead {
  const spellings = new Map<string, Set<string>>();
  for (const post of posts) {
    const key = postKey(post);
    spellings.set(key, (spellings.get(key) ?? new Set()).add(post));
  }
  const unclear = new Map<string, Placement[]>();
  for (const [key, held] of spellings) {
    const reads = [...held].map(readPost);
    const kinds = new Set(reads.map((r) => r.placed?.kind ?? null));
    if (kinds.size > 1 || reads.some((r) => r.couldBe.length > 0)) {
      const all = reads.flatMap((r) => [r.placed?.kind, ...r.couldBe]).filter((k): k is Placement => k !== undefined);
      unclear.set(key, [...new Set(all)]);
    }
  }
  return (post) => {
    const couldBe = unclear.get(postKey(post));
    return couldBe ? { placed: null, couldBe } : readPost(post);
  };
}

/** The kind a post is placed under, and the title Rahat writes for it; null when Rahat does not place it from its words (readPost says why). */
export function placePost(post: string): { kind: Placement; title: string } | null {
  return readPost(post).placed;
}

/** "Teaching" or "Non-teaching" as a list's category column, or a group heading row, says it. */
function teachingFrom(words: string): boolean | null {
  const key = headingKey(words);
  if (/\bnon ?(teaching|academic|faculty)\b|\badministrative\b|\bsupport\b|\bministerial\b/.test(key)) return false;
  if (/\bteaching\b|\bfaculty\b|\bacademic\b/.test(key)) return true;
  return null;
}

/**
 * Words that make a lone cell naming a department a note on the sheet, not a
 * group's heading: "Office copy", "Accounts total", "Office signature".
 * Anything else beside the department's word ("FRONT OFFICE", "ADMISSION
 * CELL", "Medical room") still heads a group.
 */
const NOTE_WORDS = new Set(["copy", "copies", "total", "totals", "subtotal", "signature", "signatures", "sign", "signed", "seal", "stamp", "page", "date", "dated", "remark", "remarks", "note", "notes", "continued", "contd", "printed", "draft", "file", "use", "only"]);

/**
 * A row that names a group of the list ("TEACHING STAFF", "Primary wing",
 * "ACCOUNTS"), not a person: it holds a word for a group of staff, or names
 * a department and nothing else. A stray cell that only holds a department's
 * word ("Office copy") is not a heading.
 */
function isGroupLabel(words: string): boolean {
  const key = headingKey(words);
  return (
    /\bstaff\b|\bteaching\b|\bfaculty\b|\bdepartment\b|\bwing\b|\bsection\b|\badministration\b|\bemployees\b|\bministerial\b/.test(key) ||
    (DEPARTMENTS.some((d) => d.pattern.test(key)) && !key.split(" ").some((w) => NOTE_WORDS.has(w)))
  );
}

/**
 * Words for a stage of the school, which a wing's head leads: "Primary
 * Wing", "Sr. Sec.", "KG Section", "Pre-Primary".
 */
const STAGE_WORDS = new Set(["primary", "secondary", "sec", "kg", "nursery", "kindergarten", "balvatika", "foundational", "preparatory"]);
/**
 * Words that name a stage only sometimes: "Senior Wing" is one, "Senior
 * Management" or a "Senior" teacher is not. Outside a post's own bracket
 * they count only beside a word for a part of the school.
 */
const LEVEL_WORDS = new Set(["senior", "junior", "middle", "higher", "sr", "jr", "hr"]);
const PART_WORDS = new Set(["wing", "block", "school", "section", "stage"]);
/** A wing column cell that names the whole school or its office, not one part. */
const WHOLE_SCHOOL = /^(all|all wings|all classes|all sections|whole|whole school|entire school|school|both|common|general|administration|admin|office|management)$/;

/**
 * True when the words name a part of the school. In a post's own bracket
 * ("Vice Principal (Senior)", "In-charge (Wing)") any stage or level word,
 * or "wing" or "block", is enough (loose); elsewhere a level word needs a
 * word for a part beside it. Dots are read both as nothing ("K.G." is "KG")
 * and as a break ("Sr.Sec." is "Sr Sec").
 */
function namesPart(words: string, loose: boolean): boolean {
  return [words.replace(/\./g, ""), words.replace(/\./g, " ")].some((w) => {
    const keys = headingKey(w).split(" ");
    if (keys.some((k) => STAGE_WORDS.has(k))) return true;
    if (loose && keys.some((k) => k === "wing" || k === "block")) return true;
    return keys.some((k) => LEVEL_WORDS.has(k)) && (loose || keys.some((k) => PART_WORDS.has(k)));
  });
}

/**
 * The part of the school a head's row ties them to, if any: a bracket of the
 * post ("In-charge (Primary Wing)"), the post's own words ("Junior Wing
 * Head", once the Rahat team has placed it), the row's department or wing
 * column, or the group heading it sits under ("PRIMARY WING"). A filled
 * wing column cell names a part whatever its words ("LKG-UKG", "Montessori",
 * "Classes I-V"), since a missed note costs more than an extra one, unless
 * it names the whole school ("All", "Whole School", "Administration").
 */
function partOfSchool(post: string | null, department: string, wingColumn: boolean, group: string): { words: string; from: "post" | "department" | "group" } | null {
  for (const m of (post ?? "").matchAll(/\(([^()]*)\)/g)) if (namesPart(m[1]!, true)) return { words: tidy(m[1]!), from: "post" };
  if (post !== null && namesPart(post.replace(/\([^()]*\)/g, " "), false)) return { words: post, from: "post" };
  if (!isBlank(department) && (wingColumn ? !WHOLE_SCHOOL.test(headingKey(department)) : namesPart(department, false))) return { words: department, from: "department" };
  if (group !== "" && namesPart(group, false)) return { words: group, from: "group" };
  return null;
}

/** A post the list keeps open with nobody in it. */
function isVacant(words: string): boolean {
  return /^(vacant|vacancy|post vacant|to be appointed|tba|nil|na|n a)$/.test(headingKey(words.replace(/\./g, "")));
}

/** A cell that says it holds nothing: "-" (or an en or em dash), "NA", "N/A", "Nil", "Not available". */
export function isBlank(words: string): boolean {
  return words === "" || /^[-\u2013\u2014]+$/.test(words) || /^(na|n a|nil|none|not available)$/.test(headingKey(words));
}

/** A phone that is nobody's: one digit repeated, or the digits in order, as an office types where it has no number. */
export function isPlaceholderPhone(phone: string): boolean {
  return /^(\d)\1+$/.test(phone) || phone === "1234567890" || phone === "0123456789" || phone === "9876543210";
}

/**
 * A phone as the import format takes it: its digits, a mobile's +91 or
 * leading 0 dropped; "bad" for anything not 10 to 15 digits. A leading 0 is
 * a mobile's only when no separator follows it within five digits, so a
 * landline written with its city code ("080-2345 6789", "0612 234 5678")
 * keeps its 0. A number a spreadsheet wrote as a decimal ("9810000001.0")
 * is the number, never its digits with the 0 added.
 */
export function readPhone(words: string): string | null | "bad" {
  const t = words.trim().replace(/^(\d+)\.0+$/, "$1");
  if (isBlank(t)) return null;
  if (/[^0-9+\s().-]/.test(t)) return "bad";
  const digits = t.replace(/\D/g, "");
  const international = /^91([6-9]\d{9})$/.exec(digits);
  const trunk = /^0\d{5}/.test(t) ? /^0([6-9]\d{9})$/.exec(digits) : null;
  const kept = (international ?? trunk)?.[1] ?? digits;
  return /^\d{10,15}$/.test(kept) ? kept : "bad";
}

/** The title Rahat writes for a post: its own title where it placed the post and the Rahat team did not place it elsewhere, else the school's. */
function titleFor(post: string | null, placed: { kind: Placement; title: string } | null, chosen: Placement | undefined): string | null {
  return placed && (chosen === undefined || chosen === placed.kind) ? placed.title : post;
}

/** One person's row as the list gives it, read. */
export type StaffRow = {
  /** The row's number in the sheet as Excel shows it, counted from 1. */
  row: number;
  /** The import record's id: the employee code, or the row when the list has none. */
  id: string;
  name: string | null;
  code: string | null;
  /** The post as the list writes it. */
  post: string | null;
  /** Where the post is placed (the Rahat team's choice for its title, else Rahat's), or null when Rahat cannot place it. */
  kind: Placement | null;
  /** The post title Rahat writes. */
  title: string | null;
  /**
   * What placed the post: its title, the Rahat team's choice for the title,
   * or, for a post its title does not settle, the row's department, the
   * group heading it sits under, or its "Teaching" category. The last three
   * are guesses, each named in the notes for the Rahat team to confirm.
   */
  placedBy: "title" | "chosen" | "department" | "group" | "category" | null;
  department: string | null;
  email: string | null;
  phone: string | null;
  joinedOn: string | null;
  leftOn: string | null;
};

/** Why a row cannot become a record. */
export type RowProblem =
  | { row: number; kind: "noName" }
  | { row: number; kind: "longName"; words: string }
  /** A post Rahat does not place; couldBe names the kinds its two readings give when they differ (readPost). */
  | { row: number; kind: "post"; words: string; couldBe?: Placement[] }
  | { row: number; kind: "longPost"; words: string }
  | { row: number; kind: "admin" }
  | { row: number; kind: "day"; heading: string; words: string }
  | { row: number; kind: "leftBeforeJoined" }
  | { row: number; kind: "phone"; words: string }
  | { row: number; kind: "email"; words: string }
  | { row: number; kind: "longCode"; words: string }
  | { row: number; kind: "sameCode"; code: string };

/** What Rahat noticed that does not stop a row: the Rahat team reads it once. */
export type RowNote =
  | { kind: "sameName"; name: string; rows: number[] }
  | { kind: "vacant"; row: number }
  | { kind: "group"; row: number; words: string }
  | { kind: "guessed"; row: number; placedBy: "department" | "group" | "category" }
  /**
   * A head on the principal's side whom the list ties to one part of the
   * school (words, found in the post, the department or wing column, or the
   * group heading): "In-charge (Primary Wing)". Placed as the principal's
   * side, they would see the whole school, so the Rahat team gives them "In
   * charge of a part of the school" with its Classes, which the words do
   * not settle (Class I to V, or Nursery to Class V).
   */
  | { kind: "partOfSchool"; row: number; words: string; from: "post" | "department" | "group" }
  /** A phone that is nobody's (one digit repeated, or the digits in order), typed where the office had no number: left off the person. */
  | { kind: "placeholderPhone"; rows: number[] };

/** One post title of the list, for the Rahat team to place once for every row that holds it. */
export type PostReading = {
  post: string;
  key: string;
  /**
   * Where the title itself places the post (the Rahat team's choice, else
   * Rahat's reading), or null when it does not: its rows may still be placed
   * by a guess, each named in the notes.
   */
  kind: Placement | null;
  title: string | null;
  /** Placed by the Rahat team's choice, not by Rahat's own reading. */
  chosen: boolean;
  /** For a title Rahat reads two ways and the Rahat team has not placed, the kinds each reading gives (readPost). */
  couldBe?: Placement[];
  rows: number[];
};

/** A staff record in the import format (docs/school-import-format.md, "staff"); a field not known is left out. */
export type StaffRecord = {
  id: string;
  full_name: string;
  kind: StaffKind;
  designation?: string;
  joined_on?: string;
  left_on?: string;
  email?: string;
  phone?: string;
};

export type StaffListReading = {
  people: StaffRow[];
  /** The rows that fit, as import records, in the list's order. */
  records: StaffRecord[];
  problems: RowProblem[];
  notes: RowNote[];
  posts: PostReading[];
  /** The name of the person the list gives as the admin, for package.json's school.admin_name. */
  adminName: string | null;
  /** True when the list has more people's rows than are read. */
  cutShort: boolean;
};

export type ReadOptions = {
  /** The Rahat team's kind for a post title, by postKey(); it wins over Rahat's own placing. */
  kinds?: ReadonlyMap<string, Placement>;
};

/**
 * Every person's row under the headings (row `headings`, counted from 0).
 * Empty rows, a repeat of the headings (a list printed page by page), a post
 * kept vacant and a row naming a group ("NON-TEACHING STAFF") are not people;
 * a group's words say whether the rows under it teach, for a post Rahat
 * cannot otherwise place.
 */
export function readStaffList(rows: readonly (readonly string[])[], headings: number, columns: readonly Column[], options: ReadOptions = {}): StaffListReading {
  const at = (role: ColumnRole) => columns.find((c) => c.role === role)?.index ?? null;
  const index = Object.fromEntries(COLUMN_ROLES.map((r) => [r, at(r)])) as Record<ColumnRole, number | null>;
  const headingOf = (role: ColumnRole) => columns.find((c) => c.role === role)?.heading ?? role;
  const headingKeys = (rows[headings] ?? []).map((w) => headingKey(w));
  // A column headed "Wing" names a part of the school in every cell ("Primary", "Senior"), unless the cell names the whole school ("All").
  const wingColumn = index.department !== null && headingKey(headingOf("department")).split(" ").includes("wing");

  const people: StaffRow[] = [];
  const problems: RowProblem[] = [];
  const notes: RowNote[] = [];
  const placeholders: number[] = [];
  let adminName: string | null = null;
  // The group heading the rows below sit under ("NON-TEACHING STAFF", "Accounts department"), if any.
  let group = "";

  const body = rows.slice(headings + 1);
  const cutShort = body.slice(STAFF_LIST_MAX_ROWS).some((cells) => cells.some((w) => tidy(w) !== ""));
  const read = body.slice(0, STAFF_LIST_MAX_ROWS);
  const cellOf = (cells: readonly string[], role: ColumnRole) => {
    const c = index[role];
    return c === null ? "" : tidy(cells[c] ?? "");
  };
  const nameOf = (cells: readonly string[]) => (index.name !== null ? cellOf(cells, "name") : NAME_PARTS.map((r) => cellOf(cells, r)).filter(Boolean).join(" "));
  /** What a row is: nothing to read (empty, or the headings again), a group's heading, a vacant post, or a person's row. */
  const shapeOf = (cells: readonly string[]): "none" | "vacant" | "person" | { group: string } => {
    const filled = cells.slice(0, STAFF_LIST_MAX_COLUMNS).map(tidy).filter((w) => w !== "");
    if (filled.length === 0) return "none";
    if (cells.every((w, c) => headingKey(w) === (headingKeys[c] ?? ""))) return "none";
    // A lone cell in the first column or the name column that names a group
    // is the group's heading; any other lone cell is a person's, read below.
    const lone = cells.findIndex((w) => tidy(w) !== "");
    if (filled.length === 1 && (lone === 0 || lone === index.name) && isGroupLabel(filled[0]!)) return { group: filled[0]! };
    const name = nameOf(cells);
    return name !== "" && isVacant(name) ? "vacant" : "person";
  };
  // Every title held by a person, read together: a vacant post or the
  // headings repeated never change how a person's title is read.
  const readTitle = readTitles(read.filter((cells) => shapeOf(cells) === "person").map((cells) => cellOf(cells, "post")).filter((w) => !isBlank(w)));
  read.forEach((cells, i) => {
    const row = headings + 2 + i;
    const cell = (role: ColumnRole) => cellOf(cells, role);
    const shape = shapeOf(cells);
    if (shape === "none") return;
    if (shape === "vacant") {
      notes.push({ kind: "vacant", row });
      return;
    }
    if (shape !== "person") {
      notes.push({ kind: "group", row, words: shape.group });
      group = shape.group;
      return;
    }
    const name = nameOf(cells);

    // A "name" with no letter in it (a serial number, a phone) names nobody.
    if (!/\p{L}/u.test(name)) problems.push({ row, kind: "noName" });
    else if (Array.from(name).length > NAME_CHARS) problems.push({ row, kind: "longName", words: cut(name, NAME_CHARS) });

    // "-" or "NA" in the code or the post column means there is none.
    const code = isBlank(cell("code")) ? null : cell("code");
    // Counted as the loader counts an id (UTF-16 units, as JavaScript's length).
    if (code !== null && code.length > ID_CHARS) problems.push({ row, kind: "longCode", words: cut(code, 60) });

    const post = isBlank(cell("post")) ? null : cell("post");
    const chosen = post !== null ? options.kinds?.get(postKey(post)) : undefined;
    const reading = post !== null ? readTitle(post) : null;
    const placed = reading?.placed ?? null;
    const hint = (words: string) => DEPARTMENTS.find((d) => d.pattern.test(headingKey(words)))?.kind ?? null;
    // A title Rahat reads two ways is left to the Rahat team, with no guess,
    // unless every reading that places it gives the row's own department
    // ("Supervisor (Transport)" in Transport): then the department places it.
    const ownDepartment = hint(cell("department"));
    const settledByDepartment = chosen === undefined && ownDepartment !== null && (reading?.couldBe.length ?? 0) > 0 && reading!.couldBe.every((k) => k === ownDepartment);
    const unclear = chosen === undefined && (reading?.couldBe.length ?? 0) > 0 && !settledByDepartment;
    let kind: Placement | null = chosen ?? placed?.kind ?? null;
    let placedBy: StaffRow["placedBy"] = chosen !== undefined ? "chosen" : placed ? "title" : null;
    if (kind === null && !unclear) {
      // A post Rahat cannot place by itself: the row's department, then its
      // group's heading, then whether it teaches. Each is a guess, and noted.
      const teaches = teachingFrom(cell("category"));
      const guesses: [Placement | null, "department" | "group" | "category"][] = [
        [ownDepartment, "department"],
        [hint(group), "group"],
        [teaches === true ? "teacher" : null, "category"],
        [teaches === null && teachingFrom(group) === true ? "teacher" : null, "group"],
      ];
      // A row with no post that only its group's heading could place (a
      // footer, a heading Rahat did not know) is named, not made a person.
      const guess = guesses.find(([k], i) => k !== null && (post !== null || guesses[i]![1] !== "group"));
      if (guess) {
        [kind, placedBy] = guess;
        notes.push({ kind: "guessed", row, placedBy: guess[1] });
      }
    }
    let title = titleFor(post, placed, chosen);
    if (kind === "principal") {
      const part = partOfSchool(post, cell("department"), wingColumn, group);
      if (part) notes.push({ kind: "partOfSchool", row, ...part });
    }
    if (kind === "admin") {
      problems.push({ row, kind: "admin" });
      if (adminName === null && name !== "") adminName = name;
    } else if (kind === null) {
      problems.push({ row, kind: "post", words: post ?? "", ...(unclear ? { couldBe: reading!.couldBe } : {}) });
    }
    if (title !== null && Array.from(title).length > POST_TITLE_CHARS) {
      problems.push({ row, kind: "longPost", words: title });
      title = null;
    }

    const day = (role: "joinedOn" | "leftOn") => {
      const words = cell(role);
      if (isBlank(words)) return null;
      const read = readDay(words);
      if (read === "bad") {
        problems.push({ row, kind: "day", heading: headingOf(role), words });
        return null;
      }
      return read;
    };
    const joinedOn = day("joinedOn");
    const leftOn = day("leftOn");
    if (joinedOn && leftOn && leftOn < joinedOn) problems.push({ row, kind: "leftBeforeJoined" });

    const phoneWords = cell("phone");
    const found = readPhone(phoneWords);
    if (found === "bad") problems.push({ row, kind: "phone", words: phoneWords });
    // A number that is nobody's is not this person's phone: left off and named for the Rahat team.
    const placeholder = found !== null && found !== "bad" && isPlaceholderPhone(found);
    if (placeholder) placeholders.push(row);
    const phone = found === "bad" || placeholder ? null : found;

    const emailWords = isBlank(cell("email")) ? "" : cell("email");
    const emailOk = emailWords === "" || EMAIL_REGEX.test(emailWords);
    if (!emailOk) problems.push({ row, kind: "email", words: emailWords });

    people.push({
      row,
      id: code ?? `row-${row}`,
      name: name || null,
      code,
      post,
      kind,
      title,
      placedBy,
      department: cell("department") || null,
      email: emailWords && emailOk ? emailWords.toLowerCase() : null,
      phone,
      joinedOn,
      leftOn,
    });
  });

  // The same employee code twice, or a code that is another row's own id: every row holding it is named.
  const byId = new Map<string, number[]>();
  for (const p of people) byId.set(p.id, [...(byId.get(p.id) ?? []), p.row]);
  for (const [id, holders] of byId) {
    if (holders.length > 1) for (const row of holders) problems.push({ row, kind: "sameCode", code: id });
  }

  // Two people with the same name are noted, never merged: identical names are real.
  const byName = new Map<string, { name: string; rows: number[] }>();
  for (const p of people) {
    if (!p.name) continue;
    const key = headingKey(p.name);
    const entry = byName.get(key);
    if (entry) entry.rows.push(p.row);
    else byName.set(key, { name: p.name, rows: [p.row] });
  }
  for (const { name, rows: held } of byName.values()) if (held.length > 1) notes.push({ kind: "sameName", name, rows: held });
  if (placeholders.length > 0) notes.push({ kind: "placeholderPhone", rows: placeholders });

  const posts = new Map<string, PostReading>();
  for (const p of people) {
    if (p.post === null) continue;
    const key = postKey(p.post);
    const entry = posts.get(key);
    if (entry) entry.rows.push(p.row);
    else {
      const chosen = options.kinds?.get(key);
      const { placed, couldBe } = readTitle(p.post);
      posts.set(key, {
        post: p.post,
        key,
        kind: chosen ?? placed?.kind ?? null,
        title: titleFor(p.post, placed, chosen),
        chosen: chosen !== undefined,
        ...(chosen === undefined && couldBe.length > 0 ? { couldBe } : {}),
        rows: [p.row],
      });
    }
  }

  const blocked = new Set(problems.map((p) => p.row));
  const records: StaffRecord[] = people
    .filter((p) => !blocked.has(p.row) && p.name !== null && p.kind !== null && p.kind !== "admin")
    .map((p) => ({
      id: p.id,
      full_name: p.name!,
      kind: p.kind as StaffKind,
      ...(p.title ? { designation: p.title } : {}),
      ...(p.joinedOn ? { joined_on: p.joinedOn } : {}),
      ...(p.leftOn ? { left_on: p.leftOn } : {}),
      ...(p.email ? { email: p.email } : {}),
      ...(p.phone ? { phone: p.phone } : {}),
    }));

  problems.sort((a, b) => a.row - b.row);
  return { people, records, problems, notes, posts: [...posts.values()], adminName, cutShort };
}
