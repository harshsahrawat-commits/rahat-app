/**
 * The server's half of the admin's cards for who teaches what (./setup-teaching.ts
 * holds the pure half): each carried out by the "Who teaches what" page's own
 * action, under the admin's own sign-in in the school of the address, so the
 * database decides exactly as for the page.
 *
 * - A group made by a card is undone by the page's own Close, kept under
 *   Earlier as the page keeps every group; one given a teacher or another
 *   Section since is left as it is.
 * - The other cards cannot be undone (./setup-teaching.ts says why).
 * - A card is carried out only on what it showed: a group to close whose
 *   teachers changed since the card was made is refused, so its card never
 *   ends the teaching of someone it did not name. The page's own actions
 *   refuse the rest (a closed group, an assignment already ended, a teacher
 *   who already teaches the group).
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { addGroupSection, assignTeacher, closeGroup, createGroup, endAssignment } from "@/app/actions/setup-teaching";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { runtime, same, SETUP_WORDS, str } from "./setup-run";
import { GroupClose, GroupMake, GroupSectionAdd, SETUP_TEACHING_SUMMARIES, TeacherAssign, TeachingEnd } from "./setup-teaching";

export type SetupTeachingActions = {
  createGroup: typeof createGroup;
  addGroupSection: typeof addGroupSection;
  closeGroup: typeof closeGroup;
  assignTeacher: typeof assignTeacher;
  endAssignment: typeof endAssignment;
};

/** How a group stands now, read under the admin's sign-in; null when gone. */
export type GroupNow = {
  closedOn: string | null;
  sectionIds: string[];
  /** Every assignment on it, ended or not. */
  assignments: { staffId: string; validTo: string | null }[];
};

export type SetupTeachingNow = {
  group(db: ServerSupabase, id: string): Promise<GroupNow | null>;
  today(): string;
};

// Loaded when a card is carried out, as every page action is.
const teaching = () => import("@/app/actions/setup-teaching");
const REAL: SetupTeachingActions = {
  createGroup: async (...a) => (await teaching()).createGroup(...a),
  addGroupSection: async (...a) => (await teaching()).addGroupSection(...a),
  closeGroup: async (...a) => (await teaching()).closeGroup(...a),
  assignTeacher: async (...a) => (await teaching()).assignTeacher(...a),
  endAssignment: async (...a) => (await teaching()).endAssignment(...a),
};

export const REAL_TEACHING_NOW: SetupTeachingNow = {
  async group(db, id) {
    const [group, sections, assignments] = await Promise.all([
      db.from("teaching_groups").select("closed_on").eq("id", id).maybeSingle(),
      db.from("teaching_group_sections").select("section_id").eq("teaching_group_id", id),
      db.from("teaching_assignments").select("staff_id, valid_to").eq("teaching_group_id", id),
    ]);
    const g = readData(group);
    if (!g) return null;
    return {
      closedOn: g.closed_on,
      sectionIds: (readData(sections) ?? []).map((s) => s.section_id),
      assignments: (readData(assignments) ?? []).map((a) => ({ staffId: a.staff_id, validTo: a.valid_to })),
    };
  },
  today: () => todayInIndia(),
};

/** Who teaches a group now: a teacher holds it through their last day, as the page reads it (#400). */
export const teachingNow = (g: GroupNow, today: string) => [...new Set(g.assignments.filter((a) => a.validTo === null || a.validTo >= today).map((a) => a.staffId))];

/** The cards with no Undo: refused before this is reached (the card says so), kept as a guard. */
const noUndo: ChangeRuntime["undo"] = async () => ({ ok: false, words: "This can't be undone from here." });

export function setupTeachingRuntimes(actions: SetupTeachingActions = REAL, now: SetupTeachingNow = REAL_TEACHING_NOW): Record<string, ChangeRuntime> {
  return {
    make_teaching_group: runtime(
      GroupMake,
      "That group's name, subject or Sections are not right.",
      async (g, ctx) => ({
        done: await actions.createGroup(ctx.slug, { sessionId: g.sessionId, subjectId: g.subjectId, name: g.name, sectionIds: g.sections.map((s) => s.id) }),
        before: null,
        after: (id) => ({ groupId: id ?? null, sectionIds: g.sections.map((s) => s.id) }),
      }),
      SETUP_TEACHING_SUMMARIES.makeGroup,
      async (c, ctx) => {
        const id = str(c.undoWith?.groupId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        const g = await now.group(ctx.db, id);
        // Closed already, given a teacher or another Section since: left as it is.
        if (!g || g.closedOn !== null || g.assignments.length > 0 || !same([...g.sectionIds].sort(), [...((c.undoWith?.sectionIds as string[] | undefined) ?? [])].sort())) {
          return { ok: true, outcome: "changed_since" };
        }
        const back = await actions.closeGroup(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
    ),

    add_group_section: runtime(
      GroupSectionAdd,
      "That is not one of the session's Sections, or not one of the school's groups.",
      async (g, ctx) => ({ done: await actions.addGroupSection(ctx.slug, g.groupId, g.sectionId), before: null, after: () => ({ groupId: g.groupId, sectionId: g.sectionId }) }),
      SETUP_TEACHING_SUMMARIES.addSection,
      noUndo,
    ),

    close_teaching_group: runtime(
      GroupClose,
      "That is not one of the school's teaching groups.",
      async (g, ctx) => ({ done: await actions.closeGroup(ctx.slug, g.groupId), before: { teachers: g.teachers }, after: () => ({ groupId: g.groupId, closed: true }) }),
      SETUP_TEACHING_SUMMARIES.closeGroup,
      noUndo,
      // Still open, and taught by exactly the teachers the card named.
      async (g, ctx) => {
        const n = await now.group(ctx.db, g.groupId);
        return n !== null && n.closedOn === null && same(teachingNow(n, now.today()).sort(), [...g.teacherIds].sort());
      },
    ),

    assign_teacher: runtime(
      TeacherAssign,
      "That teacher, group or day is not right.",
      async (t, ctx) => ({ done: await actions.assignTeacher(ctx.slug, { groupId: t.groupId, staffId: t.staffId, from: t.from }), before: null, after: (id) => ({ assignmentId: id ?? null, groupId: t.groupId, staffId: t.staffId, from: t.from }) }),
      SETUP_TEACHING_SUMMARIES.assign,
      noUndo,
    ),

    end_teaching: runtime(
      TeachingEnd,
      "That assignment or day is not right.",
      async (t, ctx) => ({ done: await actions.endAssignment(ctx.slug, t.assignmentId, t.on), before: { validTo: t.until ?? null }, after: () => ({ assignmentId: t.assignmentId, validTo: t.on }) }),
      SETUP_TEACHING_SUMMARIES.end,
      noUndo,
    ),
  };
}
