/**
 * The server's half of the admin's cards for Class teachers and the school's
 * other responsibilities (./setup-responsibilities.ts holds the pure half):
 * each carried out by the Staff page's own action, under the admin's own
 * sign-in in the school of the address, so the database decides exactly as
 * for the page.
 *
 * - A responsibility added to the school's list is removed again by Undo
 *   through the page's own remove, which keeps one someone was given since.
 * - One stopped or used again is put back, unless it changed since.
 * - Giving, handing over, ending and removing cannot be undone (the pure
 *   half says why).
 * - A card is carried out only on what it showed: a hand-over whose Section
 *   changed Class teacher since the card was made is refused, so it never
 *   ends the time of someone it did not name; a stop or a use again whose
 *   responsibility changed since is refused. The page's own actions refuse
 *   the rest (a Section that has a Class teacher now, a responsibility
 *   ended already, one held already).
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type {
  addResponsibilityKind,
  assignResponsibility,
  endResponsibility,
  removeResponsibilityKind,
  replaceClassTeacher,
  setResponsibilityKindInUse,
} from "@/app/actions/setup-responsibilities";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import { codeFor } from "@/lib/school/validate";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { removeBack, runtime, SETUP_WORDS, str } from "./setup-run";
import {
  ClassTeacherGive,
  ClassTeacherHandOver,
  ResponsibilityEnd,
  ResponsibilityGive,
  ResponsibilityInUse,
  ResponsibilityKindAdd,
  ResponsibilityKindRef,
  SETUP_DUTY_SUMMARIES,
} from "./setup-responsibilities";

export type SetupDutyActions = {
  assignResponsibility: typeof assignResponsibility;
  replaceClassTeacher: typeof replaceClassTeacher;
  endResponsibility: typeof endResponsibility;
  addResponsibilityKind: typeof addResponsibilityKind;
  removeResponsibilityKind: typeof removeResponsibilityKind;
  setResponsibilityKindInUse: typeof setResponsibilityKindInUse;
};

export type SetupDutyNow = {
  /** A Section's Class teacher on a day or after it, as the page's hand-over reads it (#647); null when none. */
  classTeacher(db: ServerSupabase, sectionId: string, on: string): Promise<string | null>;
  /** One of the school's own responsibilities as it is now; null when gone. */
  kind(db: ServerSupabase, schoolId: string, code: string): Promise<{ archived: boolean } | null>;
};

// Loaded when a card is carried out, as every page action is.
const duties = () => import("@/app/actions/setup-responsibilities");
const REAL: SetupDutyActions = {
  assignResponsibility: async (...a) => (await duties()).assignResponsibility(...a),
  replaceClassTeacher: async (...a) => (await duties()).replaceClassTeacher(...a),
  endResponsibility: async (...a) => (await duties()).endResponsibility(...a),
  addResponsibilityKind: async (...a) => (await duties()).addResponsibilityKind(...a),
  removeResponsibilityKind: async (...a) => (await duties()).removeResponsibilityKind(...a),
  setResponsibilityKindInUse: async (...a) => (await duties()).setResponsibilityKindInUse(...a),
};

export const REAL_DUTY_NOW: SetupDutyNow = {
  async classTeacher(db, sectionId, on) {
    const rows =
      readData(
        await db
          .from("responsibility_assignments")
          .select("id")
          .eq("code", "class_teacher")
          .eq("section_id", sectionId)
          .or(runsOnOrAfterFilter(on))
          .order("valid_from", { ascending: true })
          .limit(1),
      ) ?? [];
    return rows[0]?.id ?? null;
  },
  async kind(db, schoolId, code) {
    const r = readData(await db.from("vocab").select("archived_at").eq("school_id", schoolId).eq("domain", "responsibility").eq("code", code).maybeSingle());
    return r ? { archived: r.archived_at !== null } : null;
  },
};

/** The cards with no Undo: refused before this is reached (the card says so), kept as a guard. */
const noUndo: ChangeRuntime["undo"] = async () => ({ ok: false, words: "This can't be undone from here." });

export function setupDutyRuntimes(actions: SetupDutyActions = REAL, now: SetupDutyNow = REAL_DUTY_NOW): Record<string, ChangeRuntime> {
  return {
    give_class_teacher: runtime(
      ClassTeacherGive,
      "That person, Section or day is not right.",
      async (c, ctx) => ({
        done: await actions.assignResponsibility(ctx.slug, { staffId: c.staffId, code: "class_teacher", sectionId: c.sectionId, from: c.from }),
        before: null,
        after: (id) => ({ assignmentId: id ?? null, sectionId: c.sectionId, staffId: c.staffId, from: c.from }),
      }),
      SETUP_DUTY_SUMMARIES.giveClassTeacher,
      noUndo,
    ),

    hand_over_class_teacher: runtime(
      ClassTeacherHandOver,
      "That person, Section or day is not right.",
      async (c, ctx) => ({
        done: await actions.replaceClassTeacher(ctx.slug, { sectionId: c.sectionId, staffId: c.staffId, from: c.from }),
        before: { assignmentId: c.fromAssignmentId },
        after: (id) => ({ assignmentId: id ?? null, sectionId: c.sectionId, staffId: c.staffId, from: c.from }),
      }),
      SETUP_DUTY_SUMMARIES.handOver,
      noUndo,
      // The Section's Class teacher on the card's day is still the one it names as stopping.
      async (c, ctx) => (await now.classTeacher(ctx.db, c.sectionId, c.from)) === c.fromAssignmentId,
    ),

    give_responsibility: runtime(
      ResponsibilityGive,
      "That person, responsibility or day is not right.",
      async (r, ctx) => ({
        done: await actions.assignResponsibility(ctx.slug, {
          staffId: r.staffId,
          code: r.code,
          sectionId: r.sectionId,
          classLevelId: r.classId,
          subjectId: r.subjectId,
          classLevelIds: r.forClasses ? r.classIds : null,
          // A Leave approver's departments (audit F-059); a card with none passes none, as before.
          ...((r.departmentIds ?? []).length > 0 ? { departmentIds: r.departmentIds } : {}),
          ...(r.studentGroupId ? { studentGroupId: r.studentGroupId } : {}),
          from: r.from,
        }),
        before: null,
        after: (id) => ({ assignmentId: id ?? null, staffId: r.staffId, code: r.code, from: r.from }),
      }),
      SETUP_DUTY_SUMMARIES.give,
      noUndo,
    ),

    end_responsibility: runtime(
      ResponsibilityEnd,
      "That responsibility or day is not right.",
      async (r, ctx) => ({ done: await actions.endResponsibility(ctx.slug, r.assignmentId, r.on), before: { validTo: r.until ?? null }, after: () => ({ assignmentId: r.assignmentId, validTo: r.on }) }),
      SETUP_DUTY_SUMMARIES.end,
      noUndo,
    ),

    add_responsibility_kind: runtime(
      ResponsibilityKindAdd,
      "That responsibility's name is not right.",
      async (k, ctx) => ({ done: await actions.addResponsibilityKind(ctx.slug, { label: k.label }), before: null, after: () => ({ code: codeFor(k.label), label: k.label }) }),
      SETUP_DUTY_SUMMARIES.addKind,
      async (c, ctx) => {
        const code = str(c.undoWith?.code);
        if (!code) return { ok: false, words: SETUP_WORDS.lost };
        // The page's own remove keeps one someone was given since.
        return removeBack(() => actions.removeResponsibilityKind(ctx.slug, code));
      },
    ),

    remove_responsibility_kind: runtime(
      ResponsibilityKindRef,
      "That is not one of the school's responsibilities.",
      async (k, ctx) => ({ done: await actions.removeResponsibilityKind(ctx.slug, k.code), before: { code: k.code, label: k.label }, after: () => ({ code: k.code, removed: true }) }),
      SETUP_DUTY_SUMMARIES.removeKind,
      noUndo,
    ),

    responsibility_in_use: runtime(
      ResponsibilityInUse,
      "That is not one of the school's responsibilities.",
      async (k, ctx) => ({
        done: await actions.setResponsibilityKindInUse(ctx.slug, k.code, k.inUse),
        before: { inUse: !k.inUse },
        after: () => ({ schoolId: k.schoolId, code: k.code, inUse: k.inUse }),
      }),
      SETUP_DUTY_SUMMARIES.inUse,
      async (c, ctx) => {
        const schoolId = str(c.undoWith?.schoolId);
        const code = str(c.undoWith?.code);
        const inUse = c.undoWith?.inUse;
        if (!schoolId || !code || typeof inUse !== "boolean") return { ok: false, words: SETUP_WORDS.lost };
        const k = await now.kind(ctx.db, schoolId, code);
        if (!k || k.archived === inUse) return { ok: true, outcome: "changed_since" };
        const back = await actions.setResponsibilityKindInUse(ctx.slug, code, !inUse);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // Still the other way round, as the card found it.
      async (k, ctx) => (await now.kind(ctx.db, k.schoolId, k.code))?.archived === k.inUse,
    ),
  };
}
