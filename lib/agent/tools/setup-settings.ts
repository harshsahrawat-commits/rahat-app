/**
 * The admin's School set-up for the school's settings and welcome guide (the
 * Rahat bar, pull request 14, School set-up part 2; docs/school-architecture.md,
 * part 10, and docs/admissions.md, step 10): a read of the school's words for
 * Class and Section, its pass mark, its name, board and UDISE code, and its
 * welcome guide; and cards for the Settings and Welcome guide pages' own
 * steps: a word changed (renaming the Classes named with the old word, as the
 * page's box does by default), the pass mark set or removed, the details
 * changed, and the guide's four parts written.
 *
 * "Set the pass mark to 33" proposes the card "Set the pass mark to 33%",
 * which changes nothing until the admin presses Approve
 * (lib/agent/changes/setup-settings.ts and ./setup-settings-run.ts there).
 * Each Class's book list is an upload, made on the Welcome guide page.
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { renameProblem, classRenames } from "@/app/[school]/admin/settings/rename";
import { readGuide } from "@/lib/school/welcome-guide";
import { GUIDE_PARTS, PART_LIMIT } from "@/lib/school/welcome-guide-rules";
import { readSchoolSettings } from "@/lib/settings/read";
import { CLASS_WORDS, PASS_MARK_RANGE, SECTION_WORDS, type ClassWord, type SchoolSettings, type SectionWord } from "@/lib/settings/registry";
import { readData } from "@/lib/supabase/read-guard";
import { FIELD_LIMITS } from "@/lib/text-input";
import {
  ClassWordSet,
  cleanDetails,
  DetailsSet,
  GuideSave,
  partLabel,
  PassMarkSet,
  SAVE_WELCOME_GUIDE_TOOL,
  sameDetails,
  sameGuide,
  SectionWordSet,
  SET_CLASS_WORD_TOOL,
  SET_PASS_MARK_TOOL,
  SET_SCHOOL_DETAILS_TOOL,
  SET_SECTION_WORD_TOOL,
  SETUP_SETTINGS_TITLES,
  type Details,
  type Guide,
} from "../changes/setup-settings";
import type { ServerSupabase, StaffToolContext } from "./context";
import { card, not, notTheAdmin } from "./setup";
import type { AnyRahatTool, RahatTool } from "./shape";

export type SetupSettingsReads = {
  settings(ctx: StaffToolContext): Promise<SchoolSettings>;
  classes(ctx: StaffToolContext): Promise<{ id: string; name: string }[]>;
  details(ctx: StaffToolContext): Promise<Details | null>;
  guide(ctx: StaffToolContext): Promise<Guide>;
};

/**
 * The reads as the Settings and Welcome guide pages make them, by school: the
 * tools read with them, and the cards' server half checks against them
 * (lib/agent/changes/setup-settings-run.ts), so both see the same.
 */
export const SETTINGS_NOW = {
  settings: (db: ServerSupabase, schoolId: string): Promise<SchoolSettings> => readSchoolSettings(db, schoolId),
  async classes(db: ServerSupabase, schoolId: string): Promise<{ id: string; name: string }[]> {
    return readData(await db.from("class_levels").select("id, name").eq("school_id", schoolId).order("sort_order")) ?? [];
  },
  async details(db: ServerSupabase, schoolId: string): Promise<Details | null> {
    const r = readData(await db.from("schools").select("name, board, udise_code").eq("id", schoolId).maybeSingle());
    return r ? { name: r.name, board: r.board, udise: r.udise_code } : null;
  },
  async guide(db: ServerSupabase, schoolId: string): Promise<Guide> {
    const g = await readGuide(db, schoolId);
    return { timings: g.timings, first_day: g.first_day, uniform: g.uniform, contacts: g.contacts };
  },
};

export const REAL_SETUP_SETTINGS_READS: SetupSettingsReads = {
  settings: (ctx) => SETTINGS_NOW.settings(ctx.db, ctx.schoolId),
  classes: (ctx) => SETTINGS_NOW.classes(ctx.db, ctx.schoolId),
  details: (ctx) => SETTINGS_NOW.details(ctx.db, ctx.schoolId),
  guide: (ctx) => SETTINGS_NOW.guide(ctx.db, ctx.schoolId),
};

const TEXT = z.string().trim().max(PART_LIMIT + 200);

export function setupSettingsTools(ctx: StaffToolContext, reads: SetupSettingsReads = REAL_SETUP_SETTINGS_READS): AnyRahatTool[] {
  const read: RahatTool<Record<string, never>> = {
    name: "school_settings",
    does: "read",
    description:
      "The school's settings and welcome guide, as the Settings and Welcome guide pages hold them: its word for Class (Class, Grade or Standard) and for Section (Section or Division), its pass mark (none until the admin sets one), its name, board and UDISE code, and the four written parts of the welcome guide a new family reads after their first sign-in (school timings, the first day, uniform, whom to contact). Only for the school's admin.",
    input: z.object({}),
    async run() {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const [s, d, g] = await Promise.all([reads.settings(ctx), reads.details(ctx), reads.guide(ctx)]);
      return {
        output: {
          wordForClass: s.termForClass,
          wordForSection: s.termForSection,
          passMark: s.passMarkPercent === null ? "None set: no pass line is shown" : `${s.passMarkPercent}%`,
          school: d ? { name: d.name, board: d.board ?? "None written", udise: d.udise ?? "None written" } : null,
          welcomeGuide: Object.fromEntries(GUIDE_PARTS.map((p) => [partLabel(p), g[p] || "Not written yet"])),
        },
        line: "The school's settings",
      };
    },
  };

  type SettingAsk = {
    do: "class_word" | "section_word" | "pass_mark" | "details";
    classWord: ClassWord | null;
    renameClasses: boolean | null;
    sectionWord: SectionWord | null;
    passMark: number | null;
    name: string | null;
    board: string | null;
    udise: string | null;
  };

  const change: RahatTool<SettingAsk> = {
    name: "change_school_settings",
    does: "draft",
    description: [
      "Proposes, as a card, one of the Settings page's steps: class_word changes the school's word for Class (renaming the Classes named with the old word, \"Class IV\" to \"Grade IV\", unless renameClasses is false); section_word changes its word for Section; pass_mark sets the pass mark (a whole percentage from 1 to 100; null removes it, so no pass line is shown); details changes the school's name, board or UDISE code (null keeps one; an empty board or UDISE code removes it).",
      "Every one can be undone from the card unless it changed since. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["class_word", "section_word", "pass_mark", "details"]),
      classWord: z.enum(CLASS_WORDS).nullable(),
      renameClasses: z.boolean().nullable().describe("For class_word: false keeps the Classes' names; null or true renames them"),
      sectionWord: z.enum(SECTION_WORDS).nullable(),
      passMark: z.number().int().min(PASS_MARK_RANGE.min).max(PASS_MARK_RANGE.max).nullable().describe("For pass_mark: the percentage, or null to remove it"),
      name: z.string().trim().min(1).max(FIELD_LIMITS.schoolName + 20).nullable(),
      board: z.string().trim().max(FIELD_LIMITS.board + 20).nullable(),
      udise: z.string().trim().max(30).nullable(),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;

      if (a.do === "class_word") {
        if (!a.classWord) return not("Ask the admin which word: Class, Grade or Standard.", "Which word?");
        const s = await reads.settings(ctx);
        if (s.termForClass === a.classWord) return not(`The school's word for Class is ${a.classWord} already.`, "Already so");
        const classes = await reads.classes(ctx);
        const renames = classRenames(classes, s.termForClass, a.classWord);
        const renameClasses = a.renameClasses !== false && renames.length > 0;
        if (renameClasses) {
          const problem = renameProblem(classes, renames, FIELD_LIMITS.classLevelName);
          if (problem) {
            const r = problem.rename;
            return not(
              problem.kind === "taken"
                ? `There is already a Class called ${r.to}, so ${r.from} cannot become ${r.to}. Rename one of them first, or change the word without renaming.`
                : `${r.to} would be too long for a Class's name. Shorten ${r.from} first, or change the word without renaming.`,
              "Can't rename",
            );
          }
        }
        const c = ClassWordSet.safeParse({ schoolId: ctx.schoolId, from: s.termForClass, to: a.classWord, renameClasses, renames: renames.map((r) => ({ id: r.id, from: r.from, to: r.to })) });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(SET_CLASS_WORD_TOOL, SETUP_SETTINGS_TITLES.classWord(a.classWord), c.data, false, `call each year of school "${a.classWord}"`);
      }

      if (a.do === "section_word") {
        if (!a.sectionWord) return not("Ask the admin which word: Section or Division.", "Which word?");
        const s = await reads.settings(ctx);
        if (s.termForSection === a.sectionWord) return not(`The school's word for Section is ${a.sectionWord} already.`, "Already so");
        const c = SectionWordSet.safeParse({ schoolId: ctx.schoolId, from: s.termForSection, to: a.sectionWord });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(SET_SECTION_WORD_TOOL, SETUP_SETTINGS_TITLES.sectionWord(a.sectionWord), c.data, false, `call each subdivision "${a.sectionWord}"`);
      }

      if (a.do === "pass_mark") {
        const s = await reads.settings(ctx);
        if (s.passMarkPercent === a.passMark) return not(a.passMark === null ? "The school has no pass mark already." : `The pass mark is ${a.passMark}% already.`, "Already so");
        const c = PassMarkSet.safeParse({ schoolId: ctx.schoolId, from: s.passMarkPercent, to: a.passMark });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(SET_PASS_MARK_TOOL, SETUP_SETTINGS_TITLES.passMark(a.passMark), c.data, false, a.passMark === null ? "remove the pass mark" : `set the pass mark to ${a.passMark}%`);
      }

      const before = await reads.details(ctx);
      if (!before) return not("The school's details could not be read.", "Nothing to propose");
      const asked: Details = {
        name: a.name ?? before.name,
        board: a.board === null ? before.board : a.board === "" ? null : a.board,
        udise: a.udise === null ? before.udise : a.udise === "" ? null : a.udise,
      };
      const clean = cleanDetails(asked);
      if (!clean) return not(`That is not one the Settings page would save: a name of up to ${FIELD_LIMITS.schoolName} letters, a board of up to ${FIELD_LIMITS.board}, and a UDISE code of 11 digits.`, "Not right");
      if (sameDetails(clean, before)) return not("Those are the school's details already.", "Already so");
      const c = DetailsSet.safeParse({ schoolId: ctx.schoolId, before, ...clean });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(SET_SCHOOL_DETAILS_TOOL, SETUP_SETTINGS_TITLES.details, c.data, false, "change the school's details");
    },
  };

  type GuideAsk = { timings: string | null; first_day: string | null; uniform: string | null; contacts: string | null };

  const writeGuide: RahatTool<GuideAsk> = {
    name: "write_welcome_guide",
    does: "draft",
    description: [
      "Proposes, as a card, the welcome guide's four written parts as the Welcome guide page saves them: timings (school timings), first_day (what to bring, where to come, whom to ask for), uniform (where to buy it, what a child needs) and contacts (the office's phone and email, and when someone answers).",
      `Each part is plain text of up to ${PART_LIMIT} characters, written as the admin gives it or drafted from what they say; null keeps a part as it is, and an empty part empties it. New families read it after their first sign-in. It can be undone from the card unless it changed since. It changes nothing until the admin presses Approve. Only for the school's admin.`,
    ].join(" "),
    input: z.object({ timings: TEXT.nullable(), first_day: TEXT.nullable(), uniform: TEXT.nullable(), contacts: TEXT.nullable() }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const before = await reads.guide(ctx);
      const next: Guide = { timings: a.timings ?? before.timings, first_day: a.first_day ?? before.first_day, uniform: a.uniform ?? before.uniform, contacts: a.contacts ?? before.contacts };
      const tooLong = GUIDE_PARTS.find((p) => next[p].trim().length > PART_LIMIT);
      if (tooLong) return not(`${partLabel(tooLong)} is longer than the ${PART_LIMIT} characters a part can hold: shorten it.`, "Too long");
      if (sameGuide(next, before)) return not("That is how the welcome guide reads already.", "Already so");
      const c = GuideSave.safeParse({ schoolId: ctx.schoolId, before, ...Object.fromEntries(GUIDE_PARTS.map((p) => [p, next[p].trim()])) });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(SAVE_WELCOME_GUIDE_TOOL, SETUP_SETTINGS_TITLES.guide, c.data, false, "write the welcome guide");
    },
  };

  return [change, read, writeGuide];
}
