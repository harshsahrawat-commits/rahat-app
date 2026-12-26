/**
 * The server's half of the admin's School set-up cards, part 1 (./setup.ts
 * holds the pure half): each carried out by the School set-up page's own
 * action, under the admin's own sign-in in the school of the address, so the
 * database decides exactly as for the page.
 *
 * - Something added is undone by removing it, through the page's own remove,
 *   only while it stands as the card made it: one renamed, given other dates
 *   or seats since, or with something put on it since (a term in a new
 *   session; a Section on a new Class, which the remove refuses), is left as
 *   it is, so Undo never takes a colleague's change with it (#640).
 * - Something changed is undone by changing it back, unless it was changed
 *   again since; the current session by making the one before current, unless
 *   another was made current since; a Class moved by putting the order back,
 *   unless the order changed since.
 * - A removal cannot be undone from the card (./setup.ts says why).
 * - A card is carried out only on what it showed: a change, the current
 *   session or the Classes' order that someone changed since the card was
 *   made (or the one unnamed Section, named since) is refused, so Approve
 *   never overwrites a newer change or records a wrong way back.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { addSession, addTerm, makeSessionCurrent, removeSession, removeTerm, updateSession, updateTerm } from "@/app/actions/setup-sessions";
import type { addClass, addSection, removeClass, removeSection, saveClassOrder, updateClass, updateSection } from "@/app/actions/setup-classes";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeContext, ChangeRuntime, JsonObject } from "./carry-out";
import {
  ClassAdd,
  ClassEdit,
  ClassMove,
  ClassRemoval,
  REMOVAL_NO_UNDO,
  SectionAdd,
  SectionEdit,
  SectionRemoval,
  SessionAdd,
  SessionCurrent,
  SessionEdit,
  SessionRemoval,
  SETUP_SUMMARIES,
  TermAdd,
  TermEdit,
  TermRemoval,
} from "./setup";

export type SetupActions = {
  addSession: typeof addSession;
  updateSession: typeof updateSession;
  makeSessionCurrent: typeof makeSessionCurrent;
  removeSession: typeof removeSession;
  addTerm: typeof addTerm;
  updateTerm: typeof updateTerm;
  removeTerm: typeof removeTerm;
  addClass: typeof addClass;
  updateClass: typeof updateClass;
  saveClassOrder: typeof saveClassOrder;
  removeClass: typeof removeClass;
  addSection: typeof addSection;
  updateSection: typeof updateSection;
  removeSection: typeof removeSection;
};

/** How things stand now, for Undo to see whether they changed since; null when gone. */
export type SetupNow = {
  session(db: ServerSupabase, id: string): Promise<{ name: string; startsOn: string; endsOn: string } | null>;
  /** Whether the session has a term; the page's remove would take its terms with it. */
  sessionHasTerm(db: ServerSupabase, id: string): Promise<boolean>;
  currentSession(db: ServerSupabase, schoolId: string | null): Promise<string | null>;
  term(db: ServerSupabase, id: string): Promise<{ name: string; startsOn: string; endsOn: string } | null>;
  klass(db: ServerSupabase, id: string): Promise<{ name: string; shortName: string; level: number | null } | null>;
  classOrder(db: ServerSupabase, anyClassId: string): Promise<string[]>;
  section(db: ServerSupabase, id: string): Promise<{ name: string | null; capacity: number | null } | null>;
  /** Whether a child's move to the Section waits for a later day. */
  moveWaiting(db: ServerSupabase, sectionId: string): Promise<boolean>;
};

/** A move planned for a later day into any of these Sections: removing one would call it off (#1644). */
export async function plannedMoveInto(db: ServerSupabase, sectionIds: readonly string[]): Promise<boolean> {
  return (readData(await db.from("section_move_plans").select("id").in("to_section_id", [...sectionIds]).eq("status", "waiting").limit(1)) ?? []).length > 0;
}

// Loaded when a card is carried out, as every page action is.
const sessions = () => import("@/app/actions/setup-sessions");
const classes = () => import("@/app/actions/setup-classes");
const REAL: SetupActions = {
  addSession: async (...a) => (await sessions()).addSession(...a),
  updateSession: async (...a) => (await sessions()).updateSession(...a),
  makeSessionCurrent: async (...a) => (await sessions()).makeSessionCurrent(...a),
  removeSession: async (...a) => (await sessions()).removeSession(...a),
  addTerm: async (...a) => (await sessions()).addTerm(...a),
  updateTerm: async (...a) => (await sessions()).updateTerm(...a),
  removeTerm: async (...a) => (await sessions()).removeTerm(...a),
  addClass: async (...a) => (await classes()).addClass(...a),
  updateClass: async (...a) => (await classes()).updateClass(...a),
  saveClassOrder: async (...a) => (await classes()).saveClassOrder(...a),
  removeClass: async (...a) => (await classes()).removeClass(...a),
  addSection: async (...a) => (await classes()).addSection(...a),
  updateSection: async (...a) => (await classes()).updateSection(...a),
  removeSection: async (...a) => (await classes()).removeSection(...a),
};

const REAL_NOW: SetupNow = {
  async session(db, id) {
    const r = readData(await db.from("academic_sessions").select("name, starts_on, ends_on").eq("id", id).maybeSingle());
    return r ? { name: r.name, startsOn: r.starts_on, endsOn: r.ends_on } : null;
  },
  async sessionHasTerm(db, id) {
    return (readData(await db.from("session_terms").select("id").eq("session_id", id).limit(1)) ?? []).length > 0;
  },
  async currentSession(db, schoolId) {
    // The session row's school, when the card did not keep one.
    if (!schoolId) return null;
    return readData(await db.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle())?.current_session_id ?? null;
  },
  async term(db, id) {
    const r = readData(await db.from("session_terms").select("name, starts_on, ends_on").eq("id", id).maybeSingle());
    return r ? { name: r.name, startsOn: r.starts_on, endsOn: r.ends_on } : null;
  },
  async klass(db, id) {
    const r = readData(await db.from("class_levels").select("name, short_name, standard_level").eq("id", id).maybeSingle());
    return r ? { name: r.name, shortName: r.short_name, level: r.standard_level } : null;
  },
  async classOrder(db, anyClassId) {
    const one = readData(await db.from("class_levels").select("school_id").eq("id", anyClassId).maybeSingle());
    if (!one) return [];
    return (readData(await db.from("class_levels").select("id").eq("school_id", one.school_id).order("sort_order").order("name")) ?? []).map((c) => c.id);
  },
  async section(db, id) {
    const r = readData(await db.from("sections").select("name, capacity").eq("id", id).maybeSingle());
    return r ? { name: r.name, capacity: r.capacity } : null;
  },
  moveWaiting: (db, sectionId) => plannedMoveInto(db, [sectionId]),
};

export const SETUP_WORDS = {
  refused: (why: string) => `Rahat couldn't do it: ${why}`,
  lost: "Rahat can't find what it changed.",
  noRemovalUndo: REMOVAL_NO_UNDO,
  noFirstCurrent: "There was no current session before, so there is none to go back to.",
  changedSince: "This has changed since the card was made, so Rahat hasn't changed anything. Ask Rahat again to see how it stands now.",
} as const;

/** Refusals that are not "changed since": the admin's sign-in, or the database out of reach. */
export const REAL_TROUBLE: readonly string[] = [ADMIN_COPY.refusals.signIn, ADMIN_COPY.refusals.notAdmin, ADMIN_COPY.refusals.tryAgain];

export const str = (v: unknown) => (typeof v === "string" ? v : null);
/** The same value, whatever order an object's keys come in. */
const sorted = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
export const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

// A done result may carry a note the admin should still read, such as a removal whose sign-out failed (#900).
export type Result = { ok: true; id?: string; note?: string } | { ok: false; error: string };

/** An undo by the page's own remove: refused because something was put on it since, it is left as it is. */
export async function removeBack(remove: () => Promise<Result>) {
  const back = await remove();
  if (back.ok) return { ok: true as const, outcome: "undone" as const };
  if (REAL_TROUBLE.includes(back.error)) return { ok: false as const, words: back.error };
  return { ok: true as const, outcome: "changed_since" as const };
}

/**
 * What a card added, as the database holds it once added, for Undo to compare
 * with later. If it can't be read, the card's own values: the change is made
 * either way, and the worst a difference can do is leave it where Undo would
 * have removed it.
 */
export async function asMade<T>(read: () => Promise<T | null>, asked: T): Promise<T> {
  try {
    return (await read()) ?? asked;
  } catch {
    return asked;
  }
}

/**
 * Undo of something added: left as it is when it no longer stands as the card
 * made it (renamed, other dates or seats, gone), otherwise the page's own
 * remove. A card kept before Rahat kept what it made goes straight to the remove.
 */
async function removeIfAsMade(made: unknown, current: () => Promise<unknown>, remove: () => Promise<Result>) {
  if (made !== undefined && !same(await current(), made)) return { ok: true as const, outcome: "changed_since" as const };
  return removeBack(remove);
}

/** A card the page's action refused, in words. */
const refusedBy = (r: Extract<Result, { ok: false }>) => ({ ok: false as const, reason: "refused", words: SETUP_WORDS.refused(r.error) });

/** One runtime: checks the approved version, and that what it showed still stands, carries it out, and undoes it. */
export function runtime<P>(
  schema: { safeParse(v: unknown): { success: true; data: P } | { success: false } },
  notValid: string,
  carry: (p: P, ctx: ChangeContext) => Promise<{ done: Result; before: JsonObject | null; after: (id: string | undefined) => JsonObject | Promise<JsonObject> }>,
  summary: (p: P) => string,
  undo: ChangeRuntime["undo"],
  /** Whether what the card showed still stands; words of its own when it does not and they can say what changed. */
  stands: (p: P, ctx: ChangeContext) => Promise<boolean | { words: string }> = async () => true,
): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = schema.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: notValid };
      const still = await stands(parsed.data, ctx);
      if (still !== true) return { ok: false, reason: "changed_since", words: still === false ? SETUP_WORDS.changedSince : still.words };
      const { done, before, after } = await carry(parsed.data, ctx);
      if (!done.ok) return refusedBy(done);
      const kept = await after(done.id);
      const said = summary(parsed.data);
      return { ok: true, summary: done.note ? `${said}. ${done.note}` : said, before, after: kept, undoWith: kept };
    },
    undo,
  };
}

export const noUndo: ChangeRuntime["undo"] = async () => ({ ok: false, words: SETUP_WORDS.noRemovalUndo });

/** A session's school, for reading which session is current. */
const sessionSchool = async (db: ServerSupabase, sessionId: string) =>
  readData(await db.from("academic_sessions").select("school_id").eq("id", sessionId).maybeSingle())?.school_id ?? null;

export function setupRuntimes(actions: SetupActions = REAL, now: SetupNow = REAL_NOW): Record<string, ChangeRuntime> {
  return {
    add_session: runtime(
      SessionAdd,
      "That session's name or dates are not right.",
      async (s, ctx) => ({
        done: await actions.addSession(ctx.slug, s),
        before: null,
        after: async (id) => ({ sessionId: id ?? null, ...s, made: id ? await asMade(() => now.session(ctx.db, id), s) : null }),
      }),
      SETUP_SUMMARIES.addSession,
      async (c, ctx) => {
        const id = str(c.undoWith?.sessionId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        // A term put on it since would go with it: left as it is.
        if (await now.sessionHasTerm(ctx.db, id)) return { ok: true, outcome: "changed_since" };
        return removeIfAsMade(c.undoWith?.made, () => now.session(ctx.db, id), () => actions.removeSession(ctx.slug, id));
      },
    ),

    edit_session: runtime(
      SessionEdit,
      "That session's name or dates are not right.",
      async (s, ctx) => ({
        done: await actions.updateSession(ctx.slug, s.sessionId, { name: s.name, startsOn: s.startsOn, endsOn: s.endsOn }),
        before: s.before,
        after: () => ({ sessionId: s.sessionId, now: { name: s.name, startsOn: s.startsOn, endsOn: s.endsOn }, before: s.before }),
      }),
      SETUP_SUMMARIES.editSession,
      async (c, ctx) => {
        const id = str(c.undoWith?.sessionId);
        const before = c.undoWith?.before as { name: string; startsOn: string; endsOn: string } | undefined;
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.session(ctx.db, id), c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateSession(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (s, ctx) => same(await now.session(ctx.db, s.sessionId), s.before),
    ),

    make_session_current: runtime(
      SessionCurrent,
      "That is not one of the school's sessions.",
      async (s, ctx) => ({ done: await actions.makeSessionCurrent(ctx.slug, s.sessionId), before: { current: s.fromId }, after: () => ({ sessionId: s.sessionId, fromId: s.fromId }) }),
      SETUP_SUMMARIES.currentSession,
      async (c, ctx) => {
        const id = str(c.undoWith?.sessionId);
        const fromId = str(c.undoWith?.fromId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (!fromId) return { ok: false, words: SETUP_WORDS.noFirstCurrent };
        if ((await now.currentSession(ctx.db, await sessionSchool(ctx.db, id))) !== id) return { ok: true, outcome: "changed_since" };
        const back = await actions.makeSessionCurrent(ctx.slug, fromId);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // The session current when the card was made is still current, so Undo goes back to it.
      async (s, ctx) => (await now.currentSession(ctx.db, await sessionSchool(ctx.db, s.sessionId))) === s.fromId,
    ),

    remove_session: runtime(
      SessionRemoval,
      "That is not one of the school's sessions.",
      async (s, ctx) => ({ done: await actions.removeSession(ctx.slug, s.sessionId), before: { name: s.name, startsOn: s.startsOn, endsOn: s.endsOn, terms: s.terms }, after: () => ({ sessionId: s.sessionId, removed: true }) }),
      SETUP_SUMMARIES.removeSession,
      noUndo,
    ),

    add_term: runtime(
      TermAdd,
      "That term's name or dates are not right.",
      async (t, ctx) => {
        const asked = { name: t.name, startsOn: t.startsOn, endsOn: t.endsOn };
        return {
          done: await actions.addTerm(ctx.slug, t.sessionId, asked),
          before: null,
          after: async (id) => ({ termId: id ?? null, sessionId: t.sessionId, made: id ? await asMade(() => now.term(ctx.db, id), asked) : null }),
        };
      },
      SETUP_SUMMARIES.addTerm,
      async (c, ctx) => {
        const id = str(c.undoWith?.termId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        return removeIfAsMade(c.undoWith?.made, () => now.term(ctx.db, id), () => actions.removeTerm(ctx.slug, id));
      },
    ),

    edit_term: runtime(
      TermEdit,
      "That term's name or dates are not right.",
      async (t, ctx) => ({
        done: await actions.updateTerm(ctx.slug, t.termId, { name: t.name, startsOn: t.startsOn, endsOn: t.endsOn }),
        before: t.before,
        after: () => ({ termId: t.termId, now: { name: t.name, startsOn: t.startsOn, endsOn: t.endsOn }, before: t.before }),
      }),
      SETUP_SUMMARIES.editTerm,
      async (c, ctx) => {
        const id = str(c.undoWith?.termId);
        const before = c.undoWith?.before as { name: string; startsOn: string; endsOn: string } | undefined;
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.term(ctx.db, id), c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateTerm(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (t, ctx) => same(await now.term(ctx.db, t.termId), t.before),
    ),

    remove_term: runtime(
      TermRemoval,
      "That is not one of the session's terms.",
      async (t, ctx) => ({ done: await actions.removeTerm(ctx.slug, t.termId), before: { name: t.name, startsOn: t.startsOn, endsOn: t.endsOn }, after: () => ({ termId: t.termId, removed: true }) }),
      SETUP_SUMMARIES.removeTerm,
      noUndo,
    ),

    add_class: runtime(
      ClassAdd,
      "That Class's name, short name or year of school is not right.",
      async (k, ctx) => ({
        done: await actions.addClass(ctx.slug, { name: k.name, shortName: k.shortName, level: k.level, after: k.after }),
        before: null,
        after: async (id) => ({ classId: id ?? null, made: id ? await asMade(() => now.klass(ctx.db, id), { name: k.name, shortName: k.shortName, level: k.level }) : null }),
      }),
      SETUP_SUMMARIES.addClass,
      async (c, ctx) => {
        const id = str(c.undoWith?.classId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        return removeIfAsMade(c.undoWith?.made, () => now.klass(ctx.db, id), () => actions.removeClass(ctx.slug, id));
      },
    ),

    edit_class: runtime(
      ClassEdit,
      "That Class's name, short name or year of school is not right.",
      async (k, ctx) => ({
        done: await actions.updateClass(ctx.slug, k.classId, { name: k.name, shortName: k.shortName, level: k.level }),
        before: k.before,
        after: () => ({ classId: k.classId, now: { name: k.name, shortName: k.shortName, level: k.level }, before: k.before }),
      }),
      SETUP_SUMMARIES.editClass,
      async (c, ctx) => {
        const id = str(c.undoWith?.classId);
        const before = c.undoWith?.before as { name: string; shortName: string; level: number | null } | undefined;
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.klass(ctx.db, id), c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateClass(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (k, ctx) => same(await now.klass(ctx.db, k.classId), k.before),
    ),

    move_class: runtime(
      ClassMove,
      "That is not a new order of the school's Classes.",
      async (m, ctx) => ({ done: await actions.saveClassOrder(ctx.slug, m.order), before: { order: m.before }, after: () => ({ classId: m.classId, order: m.order, before: m.before }) }),
      SETUP_SUMMARIES.moveClass,
      async (c, ctx) => {
        const id = str(c.undoWith?.classId);
        const before = c.undoWith?.before;
        if (!id || !Array.isArray(before)) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.classOrder(ctx.db, id), c.undoWith?.order)) return { ok: true, outcome: "changed_since" };
        const back = await actions.saveClassOrder(ctx.slug, before as string[]);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (m, ctx) => same(await now.classOrder(ctx.db, m.classId), m.before),
    ),

    remove_class: runtime(
      ClassRemoval,
      "That is not one of the school's Classes.",
      async (k, ctx) => ({ done: await actions.removeClass(ctx.slug, k.classId), before: { name: k.name }, after: () => ({ classId: k.classId, removed: true }) }),
      SETUP_SUMMARIES.removeClass,
      noUndo,
    ),

    add_section: runtime(
      SectionAdd,
      "That Section's name or seats are not right.",
      async (s, ctx) => ({
        done: await actions.addSection(ctx.slug, s.sessionId, s.classId, { name: s.name, capacity: s.capacity, nameForUnnamed: s.nameForUnnamed }),
        before: s.unnamed ? { unnamed: s.unnamed } : null,
        after: async (id) => ({
          sectionId: id ?? null,
          unnamed: s.unnamed,
          nameForUnnamed: s.nameForUnnamed,
          made: id ? await asMade(() => now.section(ctx.db, id), { name: s.name, capacity: s.capacity }) : null,
        }),
      }),
      SETUP_SUMMARIES.addSection,
      async (c, ctx) => {
        const id = str(c.undoWith?.sectionId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (await now.moveWaiting(ctx.db, id)) return { ok: true, outcome: "changed_since" };
        const removed = await removeIfAsMade(c.undoWith?.made, () => now.section(ctx.db, id), () => actions.removeSection(ctx.slug, id));
        if (!removed.ok || removed.outcome !== "undone") return removed;
        // The Class's one Section, named first, goes back to having no name, unless it was renamed since.
        const unnamed = c.undoWith?.unnamed as { id: string; capacity: number | null } | null | undefined;
        if (!unnamed) return removed;
        const was = await now.section(ctx.db, unnamed.id);
        if (!was || was.name !== str(c.undoWith?.nameForUnnamed)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateSection(ctx.slug, unnamed.id, { name: null, capacity: was.capacity });
        return back.ok ? removed : { ok: true, outcome: "changed_since" };
      },
      // The Class's one Section the card names first still has no name, so Undo knows Rahat named it.
      async (s, ctx) => !s.unnamed || (await now.section(ctx.db, s.unnamed.id))?.name === null,
    ),

    edit_section: runtime(
      SectionEdit,
      "That Section's name or seats are not right.",
      async (s, ctx) => ({
        done: await actions.updateSection(ctx.slug, s.sectionId, { name: s.name, capacity: s.capacity }),
        before: s.before,
        after: () => ({ sectionId: s.sectionId, now: { name: s.name, capacity: s.capacity }, before: s.before }),
      }),
      SETUP_SUMMARIES.editSection,
      async (c, ctx) => {
        const id = str(c.undoWith?.sectionId);
        const before = c.undoWith?.before as { name: string | null; capacity: number | null } | undefined;
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.section(ctx.db, id), c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateSection(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (s, ctx) => same(await now.section(ctx.db, s.sectionId), s.before),
    ),

    remove_section: runtime(
      SectionRemoval,
      "That is not one of the session's Sections.",
      async (s, ctx) => ({ done: await actions.removeSection(ctx.slug, s.sectionId), before: { label: s.label }, after: () => ({ sectionId: s.sectionId, removed: true }) }),
      SETUP_SUMMARIES.removeSection,
      noUndo,
    ),
  };
}
