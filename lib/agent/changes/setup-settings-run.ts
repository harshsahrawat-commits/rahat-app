/**
 * The server's half of the admin's cards for the school's settings and
 * welcome guide (./setup-settings.ts holds the pure half): each carried out
 * by the Settings or Welcome guide page's own action, under the admin's own
 * sign-in in the school of the address, so the database decides exactly as
 * for the page.
 *
 * - Every card is put back by Undo through the same action: the word for
 *   Class to the old word (and the Classes renamed with it to their old
 *   names, unless any Class's name changed since), the word for Section and
 *   the pass mark to their values before, the details and the guide to their
 *   words before; each only while it is still as the card left it.
 * - A card is carried out only on what it showed: one whose setting, Classes,
 *   details or guide changed since the card was made is refused, so a card
 *   never writes over an edit it did not show.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { removePassMark, saveClassWord, saveSchoolDetails, saveSectionWord, savePassMark } from "@/app/actions/setup-settings";
import type { saveWelcomeGuide } from "@/app/actions/setup-welcome-guide";
import { classRenames } from "@/app/[school]/admin/settings/rename";
import type { ClassWord, SchoolSettings } from "@/lib/settings/registry";
import type { ServerSupabase } from "../tools/context";
import { SETTINGS_NOW } from "../tools/setup-settings";
import type { ChangeRuntime } from "./carry-out";
import { runtime, same, SETUP_WORDS } from "./setup-run";
import {
  ClassWordSet,
  DetailsSet,
  Guide,
  GuideSave,
  PassMarkSet,
  sameDetails,
  sameGuide,
  SectionWordSet,
  SETUP_SETTINGS_SUMMARIES,
  type Details,
  type Rename,
} from "./setup-settings";

export type SetupSettingsActions = {
  saveClassWord: typeof saveClassWord;
  saveSectionWord: typeof saveSectionWord;
  savePassMark: typeof savePassMark;
  removePassMark: typeof removePassMark;
  saveSchoolDetails: typeof saveSchoolDetails;
  saveWelcomeGuide: typeof saveWelcomeGuide;
};

export type SetupSettingsNow = {
  settings(db: ServerSupabase, schoolId: string): Promise<SchoolSettings>;
  /** The school's Classes in their order, with their names now. */
  classes(db: ServerSupabase, schoolId: string): Promise<{ id: string; name: string }[]>;
  details(db: ServerSupabase, schoolId: string): Promise<Details | null>;
  guide(db: ServerSupabase, schoolId: string): Promise<Guide>;
};

// Loaded when a card is carried out, as every page action is.
const settings = () => import("@/app/actions/setup-settings");
const guide = () => import("@/app/actions/setup-welcome-guide");
const REAL: SetupSettingsActions = {
  saveClassWord: async (...a) => (await settings()).saveClassWord(...a),
  saveSectionWord: async (...a) => (await settings()).saveSectionWord(...a),
  savePassMark: async (...a) => (await settings()).savePassMark(...a),
  removePassMark: async (...a) => (await settings()).removePassMark(...a),
  saveSchoolDetails: async (...a) => (await settings()).saveSchoolDetails(...a),
  saveWelcomeGuide: async (...a) => (await guide()).saveWelcomeGuide(...a),
};

export const REAL_SETTINGS_NOW: SetupSettingsNow = SETTINGS_NOW;

/** The renames as id and names only, so two lists compare as one. */
const plain = (rs: readonly Rename[]) => rs.map((r) => ({ id: r.id, from: r.from, to: r.to }));
const asWord = (v: unknown) => (v === "Class" || v === "Grade" || v === "Standard" ? (v as ClassWord) : null);

export function setupSettingsRuntimes(actions: SetupSettingsActions = REAL, now: SetupSettingsNow = REAL_SETTINGS_NOW): Record<string, ChangeRuntime> {
  const back = (done: { ok: true } | { ok: false; error: string }) => (done.ok ? { ok: true as const, outcome: "undone" as const } : { ok: false as const, words: done.error });

  return {
    set_class_word: runtime(
      ClassWordSet,
      "That word for Class is not one Rahat knows.",
      async (c, ctx) => {
        const done = await actions.saveClassWord(ctx.slug, c.to, { renameClasses: c.renameClasses });
        return {
          done,
          before: { word: c.from },
          after: () => ({ schoolId: c.schoolId, from: c.from, to: c.to, renameClasses: c.renameClasses, renames: c.renameClasses ? plain(c.renames) : [] }),
        };
      },
      SETUP_SETTINGS_SUMMARIES.classWord,
      async (c, ctx) => {
        const u = c.undoWith ?? {};
        const from = asWord(u.from);
        const to = asWord(u.to);
        const schoolId = typeof u.schoolId === "string" ? u.schoolId : null;
        if (!from || !to || !schoolId || typeof u.renameClasses !== "boolean" || !Array.isArray(u.renames)) return { ok: false, words: SETUP_WORDS.lost };
        if ((await now.settings(ctx.db, schoolId)).termForClass !== to) return { ok: true, outcome: "changed_since" };
        // The Classes renamed back are exactly those the card renamed, with the names it gave them.
        if (u.renameClasses) {
          const going = classRenames(await now.classes(ctx.db, schoolId), to, from).map((r) => ({ id: r.id, from: r.to, to: r.from }));
          if (!same(going, u.renames)) return { ok: true, outcome: "changed_since" };
        }
        return back(await actions.saveClassWord(ctx.slug, from, { renameClasses: u.renameClasses }));
      },
      // The word, and the Classes the box renames, are still as the card found them.
      async (c, ctx) => {
        if ((await now.settings(ctx.db, c.schoolId)).termForClass !== c.from) return false;
        return same(plain(classRenames(await now.classes(ctx.db, c.schoolId), c.from, c.to)), plain(c.renames));
      },
    ),

    set_section_word: runtime(
      SectionWordSet,
      "That word for Section is not one Rahat knows.",
      async (c, ctx) => ({ done: await actions.saveSectionWord(ctx.slug, c.to), before: { word: c.from }, after: () => ({ schoolId: c.schoolId, from: c.from, to: c.to }) }),
      SETUP_SETTINGS_SUMMARIES.sectionWord,
      async (c, ctx) => {
        const u = c.undoWith ?? {};
        if (typeof u.schoolId !== "string" || typeof u.from !== "string" || typeof u.to !== "string") return { ok: false, words: SETUP_WORDS.lost };
        if ((await now.settings(ctx.db, u.schoolId)).termForSection !== u.to) return { ok: true, outcome: "changed_since" };
        return back(await actions.saveSectionWord(ctx.slug, u.from));
      },
      async (c, ctx) => (await now.settings(ctx.db, c.schoolId)).termForSection === c.from,
    ),

    set_pass_mark: runtime(
      PassMarkSet,
      "The pass mark must be a whole number from 1 to 100.",
      async (c, ctx) => ({
        done: c.to === null ? await actions.removePassMark(ctx.slug) : await actions.savePassMark(ctx.slug, String(c.to)),
        before: { passMark: c.from },
        after: () => ({ schoolId: c.schoolId, from: c.from, to: c.to }),
      }),
      SETUP_SETTINGS_SUMMARIES.passMark,
      async (c, ctx) => {
        const u = c.undoWith ?? {};
        const mark = (v: unknown) => (v === null ? null : typeof v === "number" ? v : undefined);
        const from = mark(u.from);
        const to = mark(u.to);
        if (typeof u.schoolId !== "string" || from === undefined || to === undefined) return { ok: false, words: SETUP_WORDS.lost };
        if ((await now.settings(ctx.db, u.schoolId)).passMarkPercent !== to) return { ok: true, outcome: "changed_since" };
        return back(from === null ? await actions.removePassMark(ctx.slug) : await actions.savePassMark(ctx.slug, String(from)));
      },
      async (c, ctx) => (await now.settings(ctx.db, c.schoolId)).passMarkPercent === c.from,
    ),

    set_school_details: runtime(
      DetailsSet,
      "Those details are not ones the Settings page would save.",
      async (d, ctx) => {
        const to: Details = { name: d.name, board: d.board, udise: d.udise };
        return {
          done: await actions.saveSchoolDetails(ctx.slug, { name: to.name, board: to.board ?? "", udise: to.udise ?? "" }),
          before: d.before,
          after: () => ({ schoolId: d.schoolId, now: to, before: d.before }),
        };
      },
      SETUP_SETTINGS_SUMMARIES.details,
      async (c, ctx) => {
        const u = c.undoWith ?? {};
        const left = u.now as Details | undefined;
        const before = u.before as Details | undefined;
        if (typeof u.schoolId !== "string" || !left?.name || !before?.name) return { ok: false, words: SETUP_WORDS.lost };
        const found = await now.details(ctx.db, u.schoolId);
        if (!found || !sameDetails(found, left)) return { ok: true, outcome: "changed_since" };
        return back(await actions.saveSchoolDetails(ctx.slug, { name: before.name, board: before.board ?? "", udise: before.udise ?? "" }));
      },
      async (d, ctx) => {
        const found = await now.details(ctx.db, d.schoolId);
        return found !== null && sameDetails(found, d.before);
      },
    ),

    save_welcome_guide: runtime(
      GuideSave,
      "A part of the guide is too long.",
      async (g, ctx) => {
        const to: Guide = { timings: g.timings, first_day: g.first_day, uniform: g.uniform, contacts: g.contacts };
        return { done: await actions.saveWelcomeGuide(ctx.slug, to), before: g.before, after: () => ({ schoolId: g.schoolId, now: to, before: g.before }) };
      },
      SETUP_SETTINGS_SUMMARIES.guide,
      async (c, ctx) => {
        const u = c.undoWith ?? {};
        const left = Guide.safeParse(u.now);
        const before = Guide.safeParse(u.before);
        if (typeof u.schoolId !== "string" || !left.success || !before.success) return { ok: false, words: SETUP_WORDS.lost };
        if (!sameGuide(await now.guide(ctx.db, u.schoolId), left.data)) return { ok: true, outcome: "changed_since" };
        return back(await actions.saveWelcomeGuide(ctx.slug, before.data));
      },
      async (g, ctx) => sameGuide(await now.guide(ctx.db, g.schoolId), g.before),
    ),
  };
}
