/**
 * The records a layout can name (the documents' core, pull request 7): each
 * field chip in a report card's layout carries one of these keys, and the
 * report cards (pull request 11) fill it from Rahat's own records for one
 * child. The school's other documents (certificates, letters: "Show Rahat
 * your document", after pull request 9) name the same records, and the six
 * added for them (today's date, the school's name, each parent's name, the
 * Class alone, the day the child joined) serve report cards too, as do the
 * two a transfer certificate needs (the day the child left and the reason,
 * #749) and the Class the child was first admitted into, beside the day of
 * that admission (#1873). The admin
 * puts them on the page with "Put a record here" while changing a layout;
 * the label is what the chip shows until it is filled.
 *
 * Three of the groups are lists (a child has several subjects, assessments
 * and learning areas). A table row whose chips all name one list is repeated
 * once for each of the child's items, so a layout needs one row, however many
 * subjects a Class has. A list's chip outside such a row is left as it is.
 *
 * Tiptap-free on purpose, like look.ts: the server, the editor and the tests
 * all read it.
 */

export const FIELD_LISTS = ["subjects", "assessments", "areas"] as const;
export type FieldList = (typeof FIELD_LISTS)[number];

export const FIELD_GROUPS = ["card", "child", "attendance", "subjects", "assessments", "areas", "words"] as const;
export type FieldGroup = (typeof FIELD_GROUPS)[number];

export type FieldDef = { key: string; label: string; group: FieldGroup };

/** Every record a layout may name, in the order "Put a record here" lists them. */
export const FIELDS: readonly FieldDef[] = [
  { key: "card.report", label: "Report", group: "card" },
  { key: "card.session", label: "Session", group: "card" },
  { key: "card.period", label: "Reporting period", group: "card" },
  { key: "card.number", label: "Number", group: "card" },
  { key: "card.date", label: "Date of issue", group: "card" },
  { key: "card.class_teacher", label: "Class teacher", group: "card" },
  { key: "card.principal", label: "Principal", group: "card" },
  { key: "card.today", label: "Today's date", group: "card" },
  { key: "card.school", label: "School's name", group: "card" },

  { key: "child.name", label: "Name", group: "child" },
  { key: "child.admission_no", label: "Admission no.", group: "child" },
  { key: "child.class_section", label: "Class and Section", group: "child" },
  { key: "child.roll_no", label: "Roll no.", group: "child" },
  { key: "child.date_of_birth", label: "Date of birth", group: "child" },
  { key: "child.guardians", label: "Parents or guardians", group: "child" },
  { key: "child.father", label: "Father's name", group: "child" },
  { key: "child.mother", label: "Mother's name", group: "child" },
  { key: "child.class", label: "Class", group: "child" },
  // The child's first real admission, and the Class it was into, as CBSE's "Date of first admission in the school with Class" asks (#1873).
  { key: "child.joined", label: "Joined the school", group: "child" },
  { key: "child.joined_class", label: "Class joined", group: "child" },
  // For a transfer certificate: the last day and the reason the office recorded when the child left (#749).
  { key: "child.left_on", label: "Left the school", group: "child" },
  { key: "child.leaving_reason", label: "Reason for leaving", group: "child" },

  { key: "attendance.school_days", label: "School days", group: "attendance" },
  { key: "attendance.present", label: "Present", group: "attendance" },
  { key: "attendance.leave", label: "On leave", group: "attendance" },
  { key: "attendance.absent", label: "Absent", group: "attendance" },
  { key: "attendance.percent", label: "Attendance", group: "attendance" },

  { key: "subjects.name", label: "Subject", group: "subjects" },
  { key: "subjects.marks", label: "Marks", group: "subjects" },
  { key: "subjects.grade", label: "Grade", group: "subjects" },
  { key: "subjects.remark", label: "Teacher's remark", group: "subjects" },

  { key: "assessments.subject", label: "Subject", group: "assessments" },
  { key: "assessments.name", label: "Assessment", group: "assessments" },
  { key: "assessments.date", label: "Date", group: "assessments" },
  { key: "assessments.marks", label: "Marks", group: "assessments" },

  { key: "areas.name", label: "Area", group: "areas" },
  { key: "areas.level", label: "Level", group: "areas" },

  { key: "words.class_teacher", label: "Class teacher's remarks", group: "words" },
  { key: "words.child", label: "In the child's words", group: "words" },
  { key: "words.parent", label: "Parent's feedback", group: "words" },
  { key: "words.result", label: "Result of the year", group: "words" },
];

const BY_KEY = new Map(FIELDS.map((f) => [f.key, f]));

/** The record a key names, or null for a key Rahat does not know. */
export function fieldFor(key: string): FieldDef | null {
  return BY_KEY.get(key) ?? null;
}

/** The list a key belongs to ("subjects" for subjects.marks), or null for a single record. */
export function fieldList(key: string): FieldList | null {
  const group = BY_KEY.get(key)?.group;
  return group && (FIELD_LISTS as readonly string[]).includes(group) ? (group as FieldList) : null;
}

/** A field chip as Rahat's JSON keeps it, labelled as the list above labels it. */
export function fieldChip(key: string): { type: "field"; attrs: { key: string; label: string } } {
  const field = BY_KEY.get(key);
  if (!field) throw new Error(`no record ${key}`);
  return { type: "field", attrs: { key: field.key, label: field.label } };
}

type Json = { type?: unknown; attrs?: { key?: unknown }; content?: unknown };

function chipsIn(node: Json, keys: string[]) {
  if (node.type === "field" && typeof node.attrs?.key === "string") keys.push(node.attrs.key);
  if (Array.isArray(node.content)) for (const child of node.content) chipsIn(child as Json, keys);
  return keys;
}

/**
 * The list a table row repeats for: the one list all its chips name. A row
 * with no chip, with a single record's chip, or with chips of two lists
 * repeats for nothing and is printed once, as it stands.
 */
export function rowRepeats(row: unknown): FieldList | null {
  const keys = chipsIn((row ?? {}) as Json, []);
  if (keys.length === 0) return null;
  const lists = new Set(keys.map(fieldList));
  if (lists.size !== 1) return null;
  const [list] = [...lists];
  return list ?? null;
}

/** Every key a body names, once each, in page order. */
export function fieldsIn(body: unknown): string[] {
  return [...new Set(chipsIn((body ?? {}) as Json, []))];
}

/** Every piece of plain text a body holds, in page order, joined by spaces. */
function textIn(node: { type?: unknown; text?: unknown; content?: unknown }, out: string[]): string[] {
  if (node.type === "text" && typeof node.text === "string") out.push(node.text);
  if (Array.isArray(node.content)) for (const child of node.content) textIn(child as typeof node, out);
  return out;
}

/** The words asksAboutDues() looks for: "dues", "arrears", or "fee" near a word about paying or owing. */
const DUES = (() => {
  const fee = String.raw`\bfees?\b`;
  const money = String.raw`\b(?:paid|unpaid|pay|payable|payments?|due|owed|owing|pending|outstanding|balance|cleared|clear|remitted|remit)\b`;
  const gap = String.raw`(?:\s+(?!concessions?\b)\S+){0,3}?\s+`;
  return new RegExp(String.raw`\bdues\b|\barrears?\b|${fee}${gap}${money}|${money}${gap}${fee}`, "i");
})();

/**
 * A body's words as asksAboutDues() reads them, two ways: "fee(s)" and "fee/s"
 * become "fees" in both; then either every mark becomes a space ("School
 * fees: paid up to", "Fees/charges paid"), or only a mark at the edge of a
 * word does, so that "school's", "up-to-date" and "2026-27" stay one word and
 * do not use up the words allowed between "fees" and "paid".
 */
function duesWords(text: string): string[] {
  const words = text.replace(/\bfee\s*(?:\(\s*s\s*\)|\/\s*s\b)/gi, "fees");
  return [
    words.replace(/[^\p{L}\p{N}\s]+/gu, " "),
    words.replace(/(?<![\p{L}\p{N}])[^\p{L}\p{N}\s]+|[^\p{L}\p{N}\s]+(?![\p{L}\p{N}])/gu, " "),
  ];
}

/**
 * Whether a school's document asks about fees owed or paid, as the
 * CBSE-shaped transfer certificate's "Month up to which the pupil has paid
 * school dues" does; a fee concession alone is not asked about here. The
 * page then says beside Make certificate never to write what the family
 * still owes on it: the Madras High Court forbids fee arrears on a transfer
 * certificate (W.A. 3075 of 2021, 19 July 2024; audit F-021, item d55).
 * "Fee" and a word about paying or owing may stand up to three words apart,
 * in either order and whatever marks stand between them ("fees have been
 * paid", "paid tuition fees", "Fee(s) paid up to", "School fees: paid",
 * "Unpaid fees, if any"), a word with a mark inside it counting once ("paid
 * the school's tuition fees"), unless a word between them is "concession".
 */
export function asksAboutDues(body: unknown): boolean {
  return duesWords(textIn((body ?? {}) as Json & { text?: unknown }, []).join(" ")).some((words) => DUES.test(words));
}

/** Every key a body names that Rahat does not know, for a layout to be refused or marked. */
export function unknownFields(body: unknown): string[] {
  return [...new Set(chipsIn((body ?? {}) as Json, []).filter((k) => !BY_KEY.has(k)))];
}

/**
 * Records that need neither a child nor a term: the school's own details, the
 * current session, today's date, and the number and date given on issue. A
 * page naming only these (a circular) is filled without choosing a child.
 */
const SCHOOL_KEYS = new Set(["card.session", "card.number", "card.date", "card.principal", "card.today", "card.school"]);

/** Records about a term rather than the child alone: the term's name, its Class teacher, and its attendance, marks and words. */
const TERM_GROUPS = new Set<FieldGroup>(["attendance", "subjects", "assessments", "areas", "words"]);
const TERM_KEYS = new Set(["card.report", "card.period", "card.class_teacher"]);

/**
 * What a page needs to be filled in: a child, when it names any record about
 * one; and a term too, when it names any record about a term. A certificate
 * names a child but no term, so it fills without one being chosen.
 */
export function layoutNeeds(body: unknown): { child: boolean; term: boolean } {
  const keys = chipsIn((body ?? {}) as Json, []).filter((k) => BY_KEY.has(k));
  const term = keys.some((k) => TERM_KEYS.has(k) || TERM_GROUPS.has(BY_KEY.get(k)!.group));
  return { child: term || keys.some((k) => !SCHOOL_KEYS.has(k)), term };
}
