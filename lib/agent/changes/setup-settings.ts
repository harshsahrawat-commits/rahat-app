/**
 * The admin's School set-up changes for the school's settings and welcome
 * guide (the Rahat bar, pull request 14, School set-up part 2;
 * docs/school-architecture.md, part 10, and docs/admissions.md, step 10): the
 * school's word for Class, with or without renaming the Classes named with
 * the old word; its word for Section; its pass mark, set or removed; its
 * name, board and UDISE code; and the four written parts of the welcome guide
 * a new family reads. Each is carried out by the Settings or Welcome guide
 * page's own action once the admin presses Approve (./setup-settings-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. Every one of these is put back by Undo, unless it changed
 * since: a setting to its value before, the Classes to their names before,
 * the details and the guide to their words before. The book lists and the
 * year planner are uploads, made on their pages, not from the bar.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { welcomeGuideCopy } from "@/app/[school]/admin/guide/copy";
import { checkSchoolDetails } from "@/app/[school]/admin/settings/details";
import { GUIDE_PARTS, PART_LIMIT, type GuidePart } from "@/lib/school/welcome-guide-rules";
import { CLASS_WORDS, PASS_MARK_RANGE, SECTION_WORDS } from "@/lib/settings/registry";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import type { ChangeSpec } from "./spec";

export const SET_CLASS_WORD_TOOL = "set_class_word";
export const SET_SECTION_WORD_TOOL = "set_section_word";
export const SET_PASS_MARK_TOOL = "set_pass_mark";
export const SET_SCHOOL_DETAILS_TOOL = "set_school_details";
export const SAVE_WELCOME_GUIDE_TOOL = "save_welcome_guide";

const Id = z.guid();
const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);
const GUIDE_WORDS = welcomeGuideCopy(DEFAULT_TERMS);
/** A guide part's name on its page: "School timings", "First day". */
export const partLabel = (part: GuidePart) => GUIDE_WORDS.parts[part].label;

// ── The school's words for Class and Section ────────────────────────────────

const ClassWord = z.enum(CLASS_WORDS);
const Rename = z.object({ id: Id, from: z.string().min(1).max(FIELD_LIMITS.classLevelName), to: z.string().min(1).max(FIELD_LIMITS.classLevelName) });
export type Rename = z.infer<typeof Rename>;

export const ClassWordSet = z
  .object({
    schoolId: Id,
    from: ClassWord,
    to: ClassWord,
    /** Rename the Classes named with the old word ("Class IV" to "Grade IV"), as the page's box does. */
    renameClasses: z.boolean(),
    /** The Classes that box renames, as the card found them. */
    renames: z.array(Rename).max(40),
  })
  .refine((c) => c.from !== c.to, { message: "the word does not change" })
  .refine((c) => !c.renameClasses || c.renames.length > 0, { message: "no Class is named with the old word" });
export type ClassWordSet = z.infer<typeof ClassWordSet>;

/** The renames in a line: "Class I to Grade I, …, Class XII to Grade XII". */
function renameWords(renames: readonly Rename[]): string {
  const one = (r: Rename) => `${r.from} to ${r.to}`;
  if (renames.length <= 2) return renames.map(one).join(" and ");
  return `${one(renames[0]!)}, …, ${one(renames[renames.length - 1]!)}`;
}

export const classWordChange: ChangeSpec<ClassWordSet> = {
  tool: SET_CLASS_WORD_TOOL,
  title: "Change the school's word for Class",
  schema: ClassWordSet,
  lines: (c) => [
    `The school's word for Class becomes ${c.to} (it is ${c.from} now)`,
    `School set-up and the staff screens say "${c.to}" where they said "${c.from}". "Class teacher" keeps its name.`,
    ...(c.renames.length === 0
      ? []
      : c.renameClasses
        ? [cap(`${c.renames.length === 1 ? "One Class is" : `${c.renames.length} Classes are`} renamed: ${renameWords(c.renames)}.`)]
        : [cap(`The Classes keep their names, such as ${c.renames[0]!.from}.`)]),
  ],
  fields: (c) => (c.renames.length === 0 ? [] : [{ key: "renameClasses", label: `Also rename the Classes named with "${c.from}"`, kind: "check" }]),
};

export const SectionWordSet = z
  .object({ schoolId: Id, from: z.enum(SECTION_WORDS), to: z.enum(SECTION_WORDS) })
  .refine((c) => c.from !== c.to, { message: "the word does not change" });
export type SectionWordSet = z.infer<typeof SectionWordSet>;

export const sectionWordChange: ChangeSpec<SectionWordSet> = {
  tool: SET_SECTION_WORD_TOOL,
  title: "Change the school's word for Section",
  schema: SectionWordSet,
  lines: (c) => [`The school's word for Section becomes ${c.to} (it is ${c.from} now)`, "Labels such as 4-A stay as they are."],
  fields: [],
};

// ── The pass mark ──────────────────────────────────────────────────────────

const Percent = z.number().int().min(PASS_MARK_RANGE.min).max(PASS_MARK_RANGE.max);

export const PassMarkSet = z
  .object({ schoolId: Id, from: Percent.nullable(), to: Percent.nullable() })
  .refine((c) => c.from !== c.to, { message: "the pass mark does not change" });
export type PassMarkSet = z.infer<typeof PassMarkSet>;

export const passMarkChange: ChangeSpec<PassMarkSet> = {
  tool: SET_PASS_MARK_TOOL,
  title: "Set the school's pass mark",
  schema: PassMarkSet,
  lines: (c) =>
    c.to === null
      ? [`Remove the pass mark${c.from === null ? "" : ` (it is ${c.from}% now)`}`, `No pass line is shown on a Section's "How it is doing" pages until one is set again.`]
      : [`The pass mark becomes ${c.to}%${c.from === null ? "" : ` (it is ${c.from}% now)`}`, `The principal and the admin see it as the pass line on each Section's "How it is doing" page in Classes.`],
  fields: [{ key: "to", label: "Pass mark (%)", kind: "number", optional: true, hint: "A whole number from 1 to 100. Empty removes the pass mark." }],
  deletes: (c) => (c.to === null ? { what: c.from === null ? "the pass mark" : `the pass mark (${c.from}%)` } : null),
};

// ── The school's details ─────────────────────────────────────────────────────

const Details = z.object({
  name: z.string().trim().min(1).max(FIELD_LIMITS.schoolName),
  board: z.string().trim().min(1).max(FIELD_LIMITS.board).nullable(),
  udise: z.string().trim().min(1).max(20).nullable(),
});
export type Details = z.infer<typeof Details>;

/** Details as the page stores them (name and board cleaned, UDISE digits only), or null when the page would refuse them. */
export function cleanDetails(d: Details): Details | null {
  const c = checkSchoolDetails({ name: d.name, board: d.board ?? "", udise: d.udise ?? "" });
  return c.ok ? { name: c.name, board: c.board, udise: c.udise } : null;
}
export const sameDetails = (a: Details, b: Details) => {
  const x = cleanDetails(a);
  const y = cleanDetails(b);
  return x !== null && y !== null && x.name === y.name && x.board === y.board && x.udise === y.udise;
};

export const DetailsSet = Details.extend({ schoolId: Id, before: Details })
  .refine((d) => cleanDetails(d) !== null, { message: "the page would refuse these details" })
  .refine((d) => !sameDetails(d, d.before), { message: "nothing changes" });
export type DetailsSet = z.infer<typeof DetailsSet>;

export const detailsChange: ChangeSpec<DetailsSet> = {
  tool: SET_SCHOOL_DETAILS_TOOL,
  title: "Change the school's details",
  schema: DetailsSet,
  lines: (d) => {
    const now = cleanDetails(d) ?? d;
    return [
      ...(now.name !== d.before.name ? [`The school's name becomes ${now.name}`, "Parents see the school's name."] : []),
      ...(now.board !== d.before.board ? [now.board ? `The board becomes ${now.board}` : "No board is written"] : []),
      ...(now.udise !== d.before.udise ? [now.udise ? `The UDISE code becomes ${now.udise}` : "No UDISE code is written"] : []),
    ];
  },
  fields: [
    { key: "name", label: "School's name", kind: "text" },
    { key: "board", label: "Board", kind: "text", optional: true, hint: "Such as CBSE." },
    { key: "udise", label: "UDISE code", kind: "text", optional: true, hint: "11 digits." },
  ],
};

// ── The welcome guide ────────────────────────────────────────────────────────

const Part = z.string().trim().max(PART_LIMIT);
/** The four written parts, as the page keeps them. */
export const Guide = z.object({ timings: Part, first_day: Part, uniform: Part, contacts: Part });
export type Guide = z.infer<typeof Guide>;
export const sameGuide = (a: Guide, b: Guide) => GUIDE_PARTS.every((p) => a[p].trim() === b[p].trim());

export const GuideSave = Guide.extend({ schoolId: Id, before: Guide }).refine((g) => !sameGuide(g, g.before), { message: "nothing changes" });
export type GuideSave = z.infer<typeof GuideSave>;

export const guideChange: ChangeSpec<GuideSave> = {
  tool: SAVE_WELCOME_GUIDE_TOOL,
  title: "Write the welcome guide",
  schema: GuideSave,
  lines: (g) => [
    ...GUIDE_PARTS.filter((p) => g[p].trim() !== g.before[p].trim()).map((p) => (g[p].trim() === "" ? `${partLabel(p)} is left empty` : cap(`${partLabel(p)}: ${g[p].trim()}`))),
    "New families read the guide after their first sign-in, as it is once saved.",
  ],
  fields: GUIDE_PARTS.map((p) => ({ key: p, label: partLabel(p), kind: "long" as const })),
};

// ── Titles and summaries ───────────────────────────────────────────────────

export const SETUP_SETTINGS_TITLES = {
  classWord: (to: string) => `Call each year of school "${to}"`,
  sectionWord: (to: string) => `Call each subdivision "${to}"`,
  passMark: (to: number | null) => (to === null ? "Remove the pass mark" : `Set the pass mark to ${to}%`),
  details: "Change the school's details",
  guide: "Write the welcome guide",
} as const;

export const SETUP_SETTINGS_SUMMARIES = {
  classWord: (c: ClassWordSet) => cap(`The school's word for Class is ${c.to}${c.renameClasses ? `, and ${c.renames.length === 1 ? "one Class was" : `${c.renames.length} Classes were`} renamed` : ""}`),
  sectionWord: (c: SectionWordSet) => cap(`The school's word for Section is ${c.to}`),
  passMark: (c: PassMarkSet) => (c.to === null ? "Removed the pass mark" : `The pass mark is ${c.to}%`),
  details: (d: DetailsSet) => cap(`Changed the school's details${(cleanDetails(d)?.name ?? d.name) !== d.before.name ? `: it is now ${cleanDetails(d)?.name ?? d.name}` : ""}`),
  guide: (g: GuideSave) => cap(`Saved the welcome guide: ${GUIDE_PARTS.filter((p) => g[p].trim() !== g.before[p].trim()).map(partLabel).join(", ")}`),
} as const;

export const SETUP_SETTINGS_CHANGES = [classWordChange, sectionWordChange, passMarkChange, detailsChange, guideChange] as const;
