/**
 * The admin's School set-up, part 1 (the Rahat bar, pull request 13, its
 * first half; docs/school-architecture.md, parts 3 to 5 and 10): a read of
 * the school's structure (its sessions with their terms, its Classes in
 * order, and each one's Sections in a session) and four cards, each one of
 * the School set-up page's own steps: a session added, changed, made current
 * or removed; a term added, changed or removed; a Class added, changed,
 * moved in the list or removed; a Section added, changed or removed.
 *
 * "Add Term III to 2026-27, 1 January to 31 March" proposes the card "Add
 * Term III to 2026-27", which changes nothing until the admin presses Approve
 * (lib/agent/changes/setup.ts and ./setup-run.ts there).
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 * Subjects, staff and post titles come with part 1's second half; teaching,
 * Class teachers, kinds, abilities and settings with part 2.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { CARD_WAITING } from "../cards";
import {
  ADD_CLASS_TOOL,
  ADD_SECTION_TOOL,
  ADD_SESSION_TOOL,
  ADD_TERM_TOOL,
  ClassAdd,
  ClassEdit,
  ClassMove,
  ClassRemoval,
  CURRENT_SESSION_TOOL,
  EDIT_CLASS_TOOL,
  EDIT_SECTION_TOOL,
  EDIT_SESSION_TOOL,
  EDIT_TERM_TOOL,
  labelFor,
  levelWords,
  MOVE_CLASS_TOOL,
  REMOVE_CLASS_TOOL,
  REMOVE_SECTION_TOOL,
  REMOVE_SESSION_TOOL,
  REMOVE_TERM_TOOL,
  SectionAdd,
  SectionEdit,
  SectionRemoval,
  SessionAdd,
  SessionCurrent,
  SessionEdit,
  SessionRemoval,
  SETUP_TITLES,
  TermAdd,
  TermEdit,
  TermRemoval,
} from "../changes/setup";
import { findSection, type StaffToolContext } from "./context";
import { classNamed } from "./office";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

export type SetupTerm = { id: string; name: string; startsOn: string; endsOn: string };
export type SetupSession = { id: string; name: string; startsOn: string; endsOn: string; current: boolean; terms: SetupTerm[]; hasSections: boolean; hasSubjects: boolean };
export type SetupClass = { id: string; name: string; shortName: string; standardLevel: number | null };
export type SetupSection = { id: string; classId: string; name: string | null; capacity: number | null };

export type SetupReads = {
  /** The school's sessions, newest first, with their terms and what holds them. */
  sessions(ctx: StaffToolContext): Promise<SetupSession[]>;
  /** The school's Classes, in the school's order. */
  classes(ctx: StaffToolContext): Promise<SetupClass[]>;
  /** A session's Sections. */
  sections(ctx: StaffToolContext, sessionId: string): Promise<SetupSection[]>;
  /** Whether a Class has Sections in any session (it cannot be removed then). */
  classHasSections(ctx: StaffToolContext, classId: string): Promise<boolean>;
};

export const REAL_SETUP_READS: SetupReads = {
  async sessions(ctx) {
    const [sessionRows, termRows, school] = await Promise.all([
      ctx.db.from("academic_sessions").select("id, name, starts_on, ends_on").eq("school_id", ctx.schoolId).order("starts_on", { ascending: false }),
      ctx.db.from("session_terms").select("id, session_id, name, starts_on, ends_on").eq("school_id", ctx.schoolId).order("starts_on"),
      ctx.db.from("schools").select("current_session_id").eq("id", ctx.schoolId).maybeSingle(),
    ]);
    const rows = readData(sessionRows) ?? [];
    const terms = readData(termRows) ?? [];
    const currentId = readData(school)?.current_session_id ?? null;
    // One count each, as the sessions page counts: a school has a handful.
    const held = await Promise.all(
      rows.map(async (s) => {
        const [sections, subjects] = await Promise.all([
          ctx.db.from("sections").select("id", { count: "exact", head: true }).eq("school_id", ctx.schoolId).eq("session_id", s.id),
          ctx.db.from("class_subjects").select("id", { count: "exact", head: true }).eq("school_id", ctx.schoolId).eq("session_id", s.id),
        ]);
        return { sections: readCount(sections) > 0, subjects: readCount(subjects) > 0 };
      }),
    );
    return rows.map((s, i) => ({
      id: s.id,
      name: s.name,
      startsOn: s.starts_on,
      endsOn: s.ends_on,
      current: s.id === currentId,
      terms: terms.filter((t) => t.session_id === s.id).map((t) => ({ id: t.id, name: t.name, startsOn: t.starts_on, endsOn: t.ends_on })),
      hasSections: held[i]!.sections,
      hasSubjects: held[i]!.subjects,
    }));
  },
  async classes(ctx) {
    const rows = readData(await ctx.db.from("class_levels").select("id, name, short_name, standard_level").eq("school_id", ctx.schoolId).order("sort_order").order("name")) ?? [];
    return rows.map((c) => ({ id: c.id, name: c.name, shortName: c.short_name, standardLevel: c.standard_level }));
  },
  async sections(ctx, sessionId) {
    const rows = readData(await ctx.db.from("sections").select("id, class_level_id, name, capacity").eq("school_id", ctx.schoolId).eq("session_id", sessionId)) ?? [];
    return rows.map((s) => ({ id: s.id, classId: s.class_level_id, name: s.name, capacity: s.capacity }));
  },
  async classHasSections(ctx, classId) {
    return readCount(await ctx.db.from("sections").select("id", { count: "exact", head: true }).eq("school_id", ctx.schoolId).eq("class_level_id", classId)) > 0;
  },
};

export const SETUP_REFUSAL = { notAdmin: { notForThisPerson: "School set-up is the school's admin's work. This person is not the admin, so ask the admin." } } as const;

export const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const dates = (a: string, b: string) => `${formatDate(a)} to ${formatDate(b)}`;
export const not = (words: string, line: string): ToolOutcome => ({ output: { notProposed: words }, line });

export const SESSION = z.string().trim().min(1).max(40);

/** The session the admin named, else the current one. */
export function sessionNamed(all: readonly SetupSession[], asked: string | null): SetupSession | ToolOutcome {
  const found = asked ? all.find((s) => squash(s.name) === squash(asked)) : all.find((s) => s.current);
  if (found) return found;
  return asked ? { output: { notFound: `No session called "${asked}".`, sessions: all.map((s) => s.name) }, line: "No such session" } : { output: { none: "The school has no current session yet." }, line: "No session" };
}
const DATE = z.iso.date().nullable();

/** School set-up is the admin's: anyone else is told so, with no card. */
export const notTheAdmin = (ctx: StaffToolContext): ToolOutcome | null => (ctx.who.admin ? null : { output: SETUP_REFUSAL.notAdmin, line: "Not this person's work" });

export function setupTools(ctx: StaffToolContext, reads: SetupReads = REAL_SETUP_READS): AnyRahatTool[] {
  const refused = () => notTheAdmin(ctx);

  /** Sections of a session with their labels, as findSection matches them. */
  function labelled(classes: readonly SetupClass[], sections: readonly SetupSection[]) {
    return sections.flatMap((s) => {
      const k = classes.find((c) => c.id === s.classId);
      return k ? [{ ...s, klass: k, label: labelFor({ className: k.name, shortName: k.shortName }, s.name) }] : [];
    });
  }

  const structure: RahatTool<{ session: string | null }> = {
    name: "school_structure",
    does: "read",
    description:
      "The school's structure as School set-up holds it: every session with its dates, which one is current, and its terms; the Classes in the school's order, each with its short name and year of school; and each Class's Sections in the session asked (the current one by default), with their seats. Only for the school's admin.",
    input: z.object({ session: SESSION.nullable().describe('The session as the school names it ("2026-27"), or null for the current one') }),
    async run({ session: asked }) {
      const no = refused();
      if (no) return no;
      const [sessions, classes] = await Promise.all([reads.sessions(ctx), reads.classes(ctx)]);
      if (sessions.length === 0) return { output: { none: "The school has no sessions yet.", classes: classes.map((c) => c.name) }, line: "No sessions" };
      const s = sessionNamed(sessions, asked);
      if (!("id" in s)) return s;
      const sections = labelled(classes, await reads.sections(ctx, s.id));
      return {
        output: {
          sessions: sessions.map((x) => ({ name: x.name, dates: dates(x.startsOn, x.endsOn), ...(x.current ? { current: true } : {}), terms: x.terms.map((t) => `${t.name}: ${dates(t.startsOn, t.endsOn)}`) })),
          classes: classes.map((c) => ({
            name: c.name,
            shortName: c.shortName,
            yearOfSchool: levelWords(c.standardLevel),
            sections: sections.filter((x) => x.classId === c.id).map((x) => `${x.label}${x.capacity !== null ? ` (${x.capacity} seats)` : ""}`),
          })),
          sectionsAreFor: s.name,
        },
        line: `${sessions.length} sessions, ${classes.length} Classes`,
      };
    },
  };

  type SessionAsk = { do: "add" | "edit" | "make_current" | "remove"; session: string | null; name: string | null; startsOn: string | null; endsOn: string | null };

  const changeSession: RahatTool<SessionAsk> = {
    name: "change_session",
    does: "draft",
    description: [
      "Proposes, as a card, one of School set-up's steps on the school's academic sessions: add one (name and dates), edit one's name or dates, make one the current session (every page then shows it), or remove one. session is the existing session's name, for edit, make_current and remove. For edit, give only what changes.",
      "A session with Sections, or the current one, is not removed. It changes nothing until the admin presses Approve; a removal cannot be undone, the rest can. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "edit", "make_current", "remove"]),
      session: SESSION.nullable(),
      name: SESSION.nullable(),
      startsOn: DATE.describe("YYYY-MM-DD, or null"),
      endsOn: DATE.describe("YYYY-MM-DD, or null"),
    }),
    async run(a) {
      const no = refused();
      if (no) return no;
      const all = await reads.sessions(ctx);
      if (a.do === "add") {
        if (!a.name || !a.startsOn || !a.endsOn) return not("Ask the admin for the session's name, first day and last day.", "Name and dates?");
        if (all.some((s) => squash(s.name) === squash(a.name!))) return not(`The school already has a session called ${a.name}.`, "Already there");
        const p = SessionAdd.safeParse({ name: a.name, startsOn: a.startsOn, endsOn: a.endsOn });
        if (!p.success) return not("A session ends after it starts.", "Dates the wrong way round");
        return card(ADD_SESSION_TOOL, SETUP_TITLES.addSession(p.data.name), p.data, false, `add the session ${p.data.name}`);
      }
      if (!a.session) return not("Ask the admin which session.", "Which session?");
      const s = sessionNamed(all, a.session);
      if (!("id" in s)) return s;
      if (a.do === "edit") {
        const p = SessionEdit.safeParse({ sessionId: s.id, before: { name: s.name, startsOn: s.startsOn, endsOn: s.endsOn }, name: a.name ?? s.name, startsOn: a.startsOn ?? s.startsOn, endsOn: a.endsOn ?? s.endsOn });
        if (!p.success) return not(`That leaves ${s.name} as it is, or ending before it starts.`, "Nothing to change");
        return card(EDIT_SESSION_TOOL, SETUP_TITLES.editSession(s.name), p.data, false, `change ${s.name}`);
      }
      if (a.do === "make_current") {
        if (s.current) return not(`${s.name} is already the current session.`, "Already current");
        const from = all.find((x) => x.current) ?? null;
        const p = SessionCurrent.safeParse({ sessionId: s.id, name: s.name, fromId: from?.id ?? null, fromName: from?.name ?? null });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(CURRENT_SESSION_TOOL, SETUP_TITLES.currentSession(s.name), p.data, from === null, `make ${s.name} current`);
      }
      if (s.current) return not(`${s.name} is the current session: make another current first.`, "It is current");
      if (s.hasSections) return not(`${s.name} has Sections, which hold it: remove them first, or keep the session.`, "Sections hold it");
      const p = SessionRemoval.safeParse({ sessionId: s.id, name: s.name, startsOn: s.startsOn, endsOn: s.endsOn, terms: s.terms.map((t) => t.name), hasSubjects: s.hasSubjects });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(REMOVE_SESSION_TOOL, SETUP_TITLES.removeSession(s.name), p.data, true, `remove ${s.name}`);
    },
  };

  type TermAsk = { do: "add" | "edit" | "remove"; session: string | null; term: string | null; name: string | null; startsOn: string | null; endsOn: string | null };

  const changeTerm: RahatTool<TermAsk> = {
    name: "change_term",
    does: "draft",
    description:
      "Proposes, as a card, one of School set-up's steps on a session's terms: add a term (name and dates, inside the session's dates and not overlapping another term), edit one's name or dates, or remove one. session is the session's name, or null for the current one; term is the existing term's name, for edit and remove. For edit, give only what changes. It changes nothing until the admin presses Approve; a removal cannot be undone, the rest can. Only for the school's admin.",
    input: z.object({
      do: z.enum(["add", "edit", "remove"]),
      session: SESSION.nullable(),
      term: z.string().trim().min(1).max(40).nullable(),
      name: z.string().trim().min(1).max(40).nullable(),
      startsOn: DATE.describe("YYYY-MM-DD, or null"),
      endsOn: DATE.describe("YYYY-MM-DD, or null"),
    }),
    async run(a) {
      const no = refused();
      if (no) return no;
      const s = sessionNamed(await reads.sessions(ctx), a.session);
      if (!("id" in s)) return s;
      if (a.do === "add") {
        if (!a.name || !a.startsOn || !a.endsOn) return not("Ask the admin for the term's name, first day and last day.", "Name and dates?");
        if (s.terms.some((t) => squash(t.name) === squash(a.name!))) return not(`${s.name} already has a term called ${a.name}.`, "Already there");
        const p = TermAdd.safeParse({ sessionId: s.id, session: s.name, name: a.name, startsOn: a.startsOn, endsOn: a.endsOn });
        if (!p.success) return not("A term ends on or after the day it starts.", "Dates the wrong way round");
        return card(ADD_TERM_TOOL, SETUP_TITLES.addTerm(p.data.name, s.name), p.data, false, `add ${p.data.name} to ${s.name}`);
      }
      const t = a.term ? s.terms.find((x) => squash(x.name) === squash(a.term!)) : undefined;
      if (!t) return { output: { notFound: `Which of ${s.name}'s terms? Ask the admin.`, terms: s.terms.map((x) => x.name) }, line: "Which term?" };
      if (a.do === "edit") {
        const p = TermEdit.safeParse({ termId: t.id, session: s.name, before: { name: t.name, startsOn: t.startsOn, endsOn: t.endsOn }, name: a.name ?? t.name, startsOn: a.startsOn ?? t.startsOn, endsOn: a.endsOn ?? t.endsOn });
        if (!p.success) return not(`That leaves ${t.name} as it is, or ending before it starts.`, "Nothing to change");
        return card(EDIT_TERM_TOOL, SETUP_TITLES.editTerm(t.name, s.name), p.data, false, `change ${t.name}`);
      }
      const p = TermRemoval.safeParse({ termId: t.id, session: s.name, name: t.name, startsOn: t.startsOn, endsOn: t.endsOn });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(REMOVE_TERM_TOOL, SETUP_TITLES.removeTerm(t.name, s.name), p.data, true, `remove ${t.name}`);
    },
  };

  type ClassAsk = { do: "add" | "edit" | "move" | "remove"; className: string | null; name: string | null; shortName: string | null; yearOfSchool: number | "none" | null; after: string | null };

  const changeClass: RahatTool<ClassAsk> = {
    name: "change_class",
    does: "draft",
    description: [
      "Proposes, as a card, one of School set-up's steps on the school's Classes: add one (name, short name, and year of school), edit one's name, short name or year of school, move one in the school's order (after another Class, or to the start), or remove one that has no Sections in any session.",
      "className is the existing Class, for edit, move and remove. yearOfSchool counts from Class I: 1 to 12, 0 for the year before (UKG), -1, -2 and -3 for the years before that (LKG, Nursery, Playgroup), or \"none\"; null when the admin did not say (ask, when adding). after is \"start\", \"end\" or the name of the Class it goes after. For edit, give only what changes. It changes nothing until the admin presses Approve; a removal cannot be undone, the rest can. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "edit", "move", "remove"]),
      className: z.string().trim().min(1).max(40).nullable(),
      name: z.string().trim().min(1).max(40).nullable(),
      shortName: z.string().trim().min(1).max(10).nullable(),
      yearOfSchool: z.union([z.number().int().min(-3).max(12), z.literal("none")]).nullable(),
      after: z.string().trim().min(1).max(40).nullable(),
    }),
    async run(a) {
      const no = refused();
      if (no) return no;
      const classes = await reads.classes(ctx);
      const level = a.yearOfSchool === "none" ? null : a.yearOfSchool;
      const place = (asked: string | null): { after: string; name: string | null } | ToolOutcome => {
        if (!asked || squash(asked) === "end") return { after: "end", name: classes.at(-1)?.name ?? null };
        if (squash(asked) === "start") return { after: "start", name: null };
        const k = classNamed(classes, asked);
        return k ? { after: k.id, name: k.name } : { output: { notFound: `No Class called "${asked}".`, classes: classes.map((c) => c.name) }, line: "No such Class" };
      };
      if (a.do === "add") {
        if (!a.name || !a.shortName) return not("Ask the admin for the Class's name and its short name, which starts each Section's label (IV in IV-A).", "Name and short name?");
        if (a.yearOfSchool === null) return not("Ask the admin which year of school the Class is, counted from Class I, or none of the usual years.", "Which year?");
        const twin = classes.find((c) => squash(c.name) === squash(a.name!) || squash(c.shortName) === squash(a.shortName!));
        if (twin) return not(`${twin.name} already has that name or short name.`, "Already there");
        const at = place(a.after);
        if ("output" in at) return at;
        const p = ClassAdd.safeParse({ name: a.name, shortName: a.shortName, level, after: at.after, afterName: at.after === "end" || at.after === "start" ? null : at.name });
        if (!p.success) return not("This Class could not be put on a card.", "Nothing to propose");
        return card(ADD_CLASS_TOOL, SETUP_TITLES.addClass(p.data.name), p.data, false, `add ${p.data.name}`);
      }
      const k = a.className ? classNamed(classes, a.className) : null;
      if (!k) return { output: { notFound: a.className ? `No Class called "${a.className}".` : "Ask the admin which Class.", classes: classes.map((c) => c.name) }, line: "Which Class?" };
      if (a.do === "edit") {
        const p = ClassEdit.safeParse({
          classId: k.id,
          before: { name: k.name, shortName: k.shortName, level: k.standardLevel },
          name: a.name ?? k.name,
          shortName: a.shortName ?? k.shortName,
          level: a.yearOfSchool === null ? k.standardLevel : level,
        });
        if (!p.success) return not(`That leaves ${k.name} as it is.`, "Nothing to change");
        return card(EDIT_CLASS_TOOL, SETUP_TITLES.editClass(k.name), p.data, false, `change ${k.name}`);
      }
      if (a.do === "move") {
        if (!a.after) return not(`Ask the admin where ${k.name} goes: after which Class, or to the start.`, "Where to?");
        const at = place(a.after);
        if ("output" in at) return at;
        if (at.after === k.id) return not("A Class can't go after itself.", "Nothing to change");
        const rest = classes.filter((c) => c.id !== k.id).map((c) => c.id);
        const at2 = at.after === "start" ? 0 : at.after === "end" ? rest.length : rest.indexOf(at.after) + 1;
        const order = [...rest.slice(0, at2), k.id, ...rest.slice(at2)];
        const before = classes.map((c) => c.id);
        const afterName = at2 === 0 ? null : (classes.find((c) => c.id === rest[at2 - 1])?.name ?? null);
        const p = ClassMove.safeParse({ classId: k.id, name: k.name, before, order, afterName });
        if (!p.success) return not(`${k.name} is already there.`, "Nothing to change");
        return card(MOVE_CLASS_TOOL, SETUP_TITLES.moveClass(k.name), p.data, false, `move ${k.name}`);
      }
      if (await reads.classHasSections(ctx, k.id)) return not(`${k.name} has Sections, which hold it: remove them first, or keep the Class.`, "Sections hold it");
      const p = ClassRemoval.safeParse({ classId: k.id, name: k.name });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(REMOVE_CLASS_TOOL, SETUP_TITLES.removeClass(k.name), p.data, true, `remove ${k.name}`);
    },
  };

  type SectionAsk = { do: "add" | "edit" | "remove"; session: string | null; className: string | null; section: string | null; name: string | null; noName: boolean; seats: number | null; firstSectionName: string | null };

  const changeSection: RahatTool<SectionAsk> = {
    name: "change_section",
    does: "draft",
    description: [
      "Proposes, as a card, one of School set-up's steps on a session's Sections: add a Section to a Class (its name, such as A, and its seats if the admin gave them), rename one or change its seats, or remove one that holds no children, teachers or records.",
      "session is the session's name, or null for the current one. For add, className is the Class; noName true only when the admin wants the Class's one Section with no name. When the Class's only Section has no name, firstSectionName is what it is named first (such as A), so the two can be told apart: ask the admin. section is the existing Section's label (\"8-A\"), for edit and remove. It changes nothing until the admin presses Approve; a removal cannot be undone, the rest can. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "edit", "remove"]),
      session: SESSION.nullable(),
      className: z.string().trim().min(1).max(40).nullable(),
      section: z.string().trim().min(1).max(40).nullable(),
      name: z.string().trim().min(1).max(10).nullable(),
      noName: z.boolean(),
      seats: z.number().int().min(1).max(500).nullable(),
      firstSectionName: z.string().trim().min(1).max(10).nullable(),
    }),
    async run(a) {
      const no = refused();
      if (no) return no;
      const [all, classes] = await Promise.all([reads.sessions(ctx), reads.classes(ctx)]);
      const s = sessionNamed(all, a.session);
      if (!("id" in s)) return s;
      const sections = labelled(classes, await reads.sections(ctx, s.id));
      if (a.do === "add") {
        const k = a.className ? classNamed(classes, a.className) : null;
        if (!k) return { output: { notFound: a.className ? `No Class called "${a.className}".` : "Ask the admin which Class.", classes: classes.map((c) => c.name) }, line: "Which Class?" };
        const own = sections.filter((x) => x.classId === k.id);
        const name = a.noName ? null : a.name;
        if (name === null && !a.noName) return not("Ask the admin what the Section is called, such as A.", "Which name?");
        if (name === null && own.length > 0) return not(`${k.name} already has Sections in ${s.name}: a Section with no name is only for a Class with one.`, "Needs a name");
        if (name !== null && own.some((x) => x.name !== null && squash(x.name) === squash(name))) return not(`${labelFor({ className: k.name, shortName: k.shortName }, name)} is already there in ${s.name}.`, "Already there");
        const unnamed = own.find((x) => x.name === null) ?? null;
        if (unnamed && !a.firstSectionName) return not(`${k.name}'s one Section has no name. Ask the admin what to name it first (such as A), so the two can be told apart.`, "Name the first one?");
        const p = SectionAdd.safeParse({
          sessionId: s.id,
          session: s.name,
          classId: k.id,
          className: k.name,
          shortName: k.shortName,
          name,
          capacity: a.seats,
          unnamed: unnamed ? { id: unnamed.id, capacity: unnamed.capacity } : null,
          nameForUnnamed: unnamed ? a.firstSectionName : null,
        });
        if (!p.success) return not("The two Sections need different names.", "Nothing to propose");
        const label = labelFor(p.data, name);
        return card(ADD_SECTION_TOOL, SETUP_TITLES.addSection(label, s.name), p.data, false, `add ${label}`);
      }
      const x = a.section ? findSection(sections, a.section) : null;
      const found = x ? sections.find((y) => y.id === x.id)! : null;
      if (!found) return { output: { notFound: `Which Section of ${s.name}? Ask the admin.`, sections: sections.map((y) => y.label) }, line: "Which Section?" };
      if (a.do === "edit") {
        const p = SectionEdit.safeParse({
          sectionId: found.id,
          session: s.name,
          className: found.klass.name,
          shortName: found.klass.shortName,
          before: { name: found.name, capacity: found.capacity },
          name: a.noName ? null : (a.name ?? found.name),
          capacity: a.seats ?? found.capacity,
        });
        if (!p.success) return not(`That leaves ${found.label} as it is.`, "Nothing to change");
        return card(EDIT_SECTION_TOOL, SETUP_TITLES.editSection(found.label), p.data, false, `change ${found.label}`);
      }
      const p = SectionRemoval.safeParse({ sectionId: found.id, label: found.label, session: s.name });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(REMOVE_SECTION_TOOL, SETUP_TITLES.removeSection(found.label), p.data, true, `remove ${found.label}`);
    },
  };

  return [changeClass, changeSection, changeSession, changeTerm, structure];
}

/** A card waiting for the admin. */
export function card(tool: string, title: string, proposal: Record<string, unknown>, cannotUndo: boolean, what: string): ToolOutcome {
  return { output: { waiting: CARD_WAITING, card: title }, line: `Card waiting: ${what}`, card: { tool, title, proposal, cannotUndo } };
}
