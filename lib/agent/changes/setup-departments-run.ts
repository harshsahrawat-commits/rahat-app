/**
 * The server's half of the admin's cards for departments
 * (./setup-departments.ts holds the pure half): each carried out by the
 * Departments page's own action (app/actions/setup-departments.ts), under
 * the admin's own sign-in in the school of the address, so the database
 * decides exactly as for the page: a switched-on department never has a day
 * with nobody in it who can sign in, the Office is never switched off, a
 * department is switched off only into one that is on, one head at a time.
 *
 * - A person put in is taken out again by Undo through the page's own
 *   remove, only while their place stands as the card made it (the same
 *   days, no head, the access as it was, no named job given since), so Undo
 *   never takes a colleague's change with it. The page removes only a place
 *   that begins today or later, and refuses a removal that would empty a
 *   department; either refusal leaves it as it is.
 * - A rename is changed back, an access tick put back, a named job given is
 *   taken back, and a job renamed is renamed back, unless each changed since.
 * - Adding a department or a job, switching on or off, ending or removing a
 *   place, the head, stopping a job and taking one back cannot be undone
 *   (the pure half says why).
 * - A card is carried out only on what it showed: a rename, a switch off, an
 *   ended or removed place, a head or an access tick whose department or
 *   place changed since the card was made is refused, so Approve never
 *   overwrites a newer change or takes away what it didn't name.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type {
  addDepartment,
  addDepartmentJob,
  addDepartmentMember,
  changeDepartment,
  endDepartmentMember,
  giveDepartmentJob,
  removeDepartmentMember,
  renameDepartmentJob,
  retireDepartmentJob,
  setDepartmentAccess,
  setDepartmentHead,
  switchDepartmentOff,
  switchDepartmentOn,
  takeBackDepartmentJob,
} from "@/app/actions/setup-departments";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { headshipOn } from "@/lib/school/departments";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import {
  AccessSet,
  DepartmentAdd,
  DepartmentEdit,
  DepartmentSwitchOff,
  DepartmentSwitchOn,
  HeadSet,
  JobAdd,
  JobGive,
  JobRename,
  JobRetire,
  JobTakeBack,
  MemberAdd,
  MemberEnd,
  MemberRemove,
  SETUP_DEPARTMENT_SUMMARIES,
} from "./setup-departments";
import { removeBack, runtime, same, SETUP_WORDS, str } from "./setup-run";

export type SetupDepartmentActions = {
  addDepartment: typeof addDepartment;
  changeDepartment: typeof changeDepartment;
  switchDepartmentOn: typeof switchDepartmentOn;
  switchDepartmentOff: typeof switchDepartmentOff;
  addDepartmentMember: typeof addDepartmentMember;
  endDepartmentMember: typeof endDepartmentMember;
  removeDepartmentMember: typeof removeDepartmentMember;
  setDepartmentHead: typeof setDepartmentHead;
  setDepartmentAccess: typeof setDepartmentAccess;
  addDepartmentJob: typeof addDepartmentJob;
  renameDepartmentJob: typeof renameDepartmentJob;
  retireDepartmentJob: typeof retireDepartmentJob;
  giveDepartmentJob: typeof giveDepartmentJob;
  takeBackDepartmentJob: typeof takeBackDepartmentJob;
};

/** A place in a department as it is now: its days, its headship, its access tick, and how many named jobs it holds. */
export type PlaceNow = { from: string; to: string | null; isHead: boolean; headFrom: string | null; headTo: string | null; carriesAccess: boolean; jobs: number };

/** How things stand now, for a card to see whether what it showed still stands, and for Undo; null when gone. */
export type SetupDepartmentNow = {
  department(db: ServerSupabase, id: string): Promise<{ name: string; purpose: string | null; isOn: boolean } | null>;
  place(db: ServerSupabase, id: string): Promise<PlaceNow | null>;
  job(db: ServerSupabase, id: string): Promise<{ name: string; retired: boolean } | null>;
  /** Whether the place holds the job now. */
  holds(db: ServerSupabase, memberId: string, jobId: string): Promise<boolean>;
  /** Today in India, the day the page's own rules read. */
  today(): string;
};

// Loaded when a card is carried out, as every page action is.
const departments = () => import("@/app/actions/setup-departments");
const REAL: SetupDepartmentActions = {
  addDepartment: async (...a) => (await departments()).addDepartment(...a),
  changeDepartment: async (...a) => (await departments()).changeDepartment(...a),
  switchDepartmentOn: async (...a) => (await departments()).switchDepartmentOn(...a),
  switchDepartmentOff: async (...a) => (await departments()).switchDepartmentOff(...a),
  addDepartmentMember: async (...a) => (await departments()).addDepartmentMember(...a),
  endDepartmentMember: async (...a) => (await departments()).endDepartmentMember(...a),
  removeDepartmentMember: async (...a) => (await departments()).removeDepartmentMember(...a),
  setDepartmentHead: async (...a) => (await departments()).setDepartmentHead(...a),
  setDepartmentAccess: async (...a) => (await departments()).setDepartmentAccess(...a),
  addDepartmentJob: async (...a) => (await departments()).addDepartmentJob(...a),
  renameDepartmentJob: async (...a) => (await departments()).renameDepartmentJob(...a),
  retireDepartmentJob: async (...a) => (await departments()).retireDepartmentJob(...a),
  giveDepartmentJob: async (...a) => (await departments()).giveDepartmentJob(...a),
  takeBackDepartmentJob: async (...a) => (await departments()).takeBackDepartmentJob(...a),
};

export const REAL_DEPARTMENT_NOW: SetupDepartmentNow = {
  async department(db, id) {
    const r = readData(await db.from("departments").select("name, purpose, is_on").eq("id", id).maybeSingle());
    return r ? { name: r.name, purpose: r.purpose, isOn: r.is_on } : null;
  },
  async place(db, id) {
    const [row, jobs] = await Promise.all([
      db.from("department_members").select("valid_from, valid_to, is_head, head_from, head_to, carries_access").eq("id", id).maybeSingle(),
      db.from("department_member_jobs").select("job_id").eq("member_id", id),
    ]);
    const r = readData(row);
    if (!r) return null;
    return { from: r.valid_from, to: r.valid_to, isHead: r.is_head, headFrom: r.head_from, headTo: r.head_to, carriesAccess: r.carries_access, jobs: (readData(jobs) ?? []).length };
  },
  async job(db, id) {
    const r = readData(await db.from("department_jobs").select("name, retired_at").eq("id", id).maybeSingle());
    return r ? { name: r.name, retired: r.retired_at !== null } : null;
  },
  async holds(db, memberId, jobId) {
    return (readData(await db.from("department_member_jobs").select("job_id").eq("member_id", memberId).eq("job_id", jobId)) ?? []).length > 0;
  },
  today: () => todayInIndia(),
};

/** The cards with no Undo: refused before this is reached (the card says so), kept as a guard. */
const noUndo: ChangeRuntime["undo"] = async () => ({ ok: false, words: "This can't be undone from here." });

/** A place as the card made it: its days, no head, its access as it came, and no named job. */
const asMade = (p: PlaceNow) => ({ from: p.from, to: p.to, isHead: p.isHead, headFrom: p.headFrom, headTo: p.headTo, carriesAccess: p.carriesAccess, jobs: p.jobs });

export function setupDepartmentRuntimes(actions: SetupDepartmentActions = REAL, now: SetupDepartmentNow = REAL_DEPARTMENT_NOW): Record<string, ChangeRuntime> {
  return {
    add_department: runtime(
      DepartmentAdd,
      "That department's name is not right.",
      async (d, ctx) => ({
        done: await actions.addDepartment(ctx.slug, { name: d.name, purpose: d.purpose }),
        before: null,
        after: (id) => ({ departmentId: id ?? null, name: d.name, purpose: d.purpose }),
      }),
      SETUP_DEPARTMENT_SUMMARIES.add,
      noUndo,
    ),

    edit_department: runtime(
      DepartmentEdit,
      "That department's name is not right.",
      async (d, ctx) => ({
        done: await actions.changeDepartment(ctx.slug, d.departmentId, { name: d.name, purpose: d.purpose }),
        before: d.before,
        after: () => ({ departmentId: d.departmentId, now: { name: d.name, purpose: d.purpose }, before: d.before }),
      }),
      SETUP_DEPARTMENT_SUMMARIES.edit,
      async (c, ctx) => {
        const id = str(c.undoWith?.departmentId);
        const was = c.undoWith?.now as { name: string; purpose: string | null } | undefined;
        const before = c.undoWith?.before as { name: string; purpose: string | null } | undefined;
        if (!id || !was || !before) return { ok: false, words: SETUP_WORDS.lost };
        const d = await now.department(ctx.db, id);
        if (!d || !same({ name: d.name, purpose: d.purpose }, was)) return { ok: true, outcome: "changed_since" };
        const back = await actions.changeDepartment(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // Still named as the card found it, so Approve never overwrites a newer rename.
      async (d, ctx) => {
        const found = await now.department(ctx.db, d.departmentId);
        return found !== null && same({ name: found.name, purpose: found.purpose }, d.before);
      },
    ),

    switch_department_on: runtime(
      DepartmentSwitchOn,
      "That is not one of the school's departments.",
      async (d, ctx) => ({ done: await actions.switchDepartmentOn(ctx.slug, d.departmentId), before: { isOn: false }, after: () => ({ departmentId: d.departmentId, isOn: true }) }),
      SETUP_DEPARTMENT_SUMMARIES.switchOn,
      noUndo,
    ),

    switch_department_off: runtime(
      DepartmentSwitchOff,
      "That department, or the one to take its work, is not right.",
      async (d, ctx) => ({
        done: await actions.switchDepartmentOff(ctx.slug, d.departmentId, d.toId),
        before: { isOn: d.wasOn },
        after: () => ({ departmentId: d.departmentId, isOn: false, workGoesTo: d.toId }),
      }),
      SETUP_DEPARTMENT_SUMMARIES.switchOff,
      noUndo,
      // Still on, or still off, as the card found it: a card made to send an off department's work elsewhere never switches one off.
      async (d, ctx) => (await now.department(ctx.db, d.departmentId))?.isOn === d.wasOn,
    ),

    add_department_member: runtime(
      MemberAdd,
      "That person, department or day is not right.",
      async (m, ctx) => ({
        done: await actions.addDepartmentMember(ctx.slug, m.departmentId, { staffId: m.staffId, from: m.from }),
        before: null,
        after: async (id) => {
          const made = id ? await now.place(ctx.db, id).catch(() => null) : null;
          return { memberId: id ?? null, departmentId: m.departmentId, staffId: m.staffId, from: m.from, made: made ? asMade(made) : null };
        },
      }),
      SETUP_DEPARTMENT_SUMMARIES.addMember,
      async (c, ctx) => {
        const id = str(c.undoWith?.memberId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        const place = await now.place(ctx.db, id);
        if (!place) return { ok: true, outcome: "changed_since" };
        // Dates changed, a head named, the access unticked or a job given since: left as it is.
        const made = c.undoWith?.made;
        if ((made !== null && made !== undefined && !same(asMade(place), made)) || place.jobs > 0 || place.isHead) return { ok: true, outcome: "changed_since" };
        return removeBack(() => actions.removeDepartmentMember(ctx.slug, id));
      },
    ),

    end_department_member: runtime(
      MemberEnd,
      "That place or day is not right.",
      async (m, ctx) => ({ done: await actions.endDepartmentMember(ctx.slug, m.memberId, m.on), before: { validTo: m.until }, after: () => ({ memberId: m.memberId, validTo: m.on }) }),
      SETUP_DEPARTMENT_SUMMARIES.endMember,
      noUndo,
      // The place still ends where the card found it, so Approve never moves a last day someone else set since.
      async (m, ctx) => {
        const p = await now.place(ctx.db, m.memberId);
        return p !== null && p.from === m.from && p.to === m.until;
      },
    ),

    remove_department_member: runtime(
      MemberRemove,
      "That place is not right.",
      async (m, ctx) => ({ done: await actions.removeDepartmentMember(ctx.slug, m.memberId), before: { memberId: m.memberId, from: m.from }, after: () => ({ memberId: m.memberId, removed: true }) }),
      SETUP_DEPARTMENT_SUMMARIES.removeMember,
      noUndo,
      // The place as the card showed it: the same days, a head and named jobs only if it named them, so Approve never takes away what it didn't say.
      async (m, ctx) => {
        const p = await now.place(ctx.db, m.memberId);
        return p !== null && p.from === m.from && p.to === m.to && (p.headFrom !== null) === m.head && p.jobs === m.jobs.length;
      },
    ),

    set_department_head: runtime(
      HeadSet,
      "That place is not right.",
      async (h, ctx) => ({ done: await actions.setDepartmentHead(ctx.slug, h.memberId, h.make), before: { head: !h.make }, after: () => ({ memberId: h.memberId, head: h.make }) }),
      SETUP_DEPARTMENT_SUMMARIES.head,
      noUndo,
      // Making a head: they are not head now or about to be. Ending one: they are.
      async (h, ctx) => {
        const p = await now.place(ctx.db, h.memberId);
        if (!p) return false;
        const state = headshipOn({ to: p.to, isHead: p.isHead, headFrom: p.headFrom, headTo: p.headTo }, now.today());
        const heads = state === "now" || state === "later";
        return heads !== h.make;
      },
    ),

    set_department_access: runtime(
      AccessSet,
      "That place is not right.",
      async (a, ctx) => ({
        done: await actions.setDepartmentAccess(ctx.slug, a.memberId, a.carries),
        before: { carriesAccess: !a.carries },
        after: () => ({ memberId: a.memberId, carriesAccess: a.carries }),
      }),
      SETUP_DEPARTMENT_SUMMARIES.access,
      async (c, ctx) => {
        const id = str(c.undoWith?.memberId);
        const carries = c.undoWith?.carriesAccess;
        if (!id || typeof carries !== "boolean") return { ok: false, words: SETUP_WORDS.lost };
        const p = await now.place(ctx.db, id);
        if (!p || p.carriesAccess !== carries) return { ok: true, outcome: "changed_since" };
        const back = await actions.setDepartmentAccess(ctx.slug, id, !carries);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // Still the other way round, as the card found it.
      async (a, ctx) => (await now.place(ctx.db, a.memberId))?.carriesAccess === !a.carries,
    ),

    add_department_job: runtime(
      JobAdd,
      "That job's name is not right.",
      async (j, ctx) => ({ done: await actions.addDepartmentJob(ctx.slug, j.departmentId, { name: j.name }), before: null, after: (id) => ({ jobId: id ?? null, name: j.name }) }),
      SETUP_DEPARTMENT_SUMMARIES.addJob,
      noUndo,
    ),

    rename_department_job: runtime(
      JobRename,
      "That job's name is not right.",
      async (j, ctx) => ({ done: await actions.renameDepartmentJob(ctx.slug, j.jobId, { name: j.name }), before: { name: j.before }, after: () => ({ jobId: j.jobId, name: j.name, before: j.before }) }),
      SETUP_DEPARTMENT_SUMMARIES.renameJob,
      async (c, ctx) => {
        const id = str(c.undoWith?.jobId);
        const name = str(c.undoWith?.name);
        const before = str(c.undoWith?.before);
        if (!id || !name || !before) return { ok: false, words: SETUP_WORDS.lost };
        const j = await now.job(ctx.db, id);
        if (!j || j.retired || j.name !== name) return { ok: true, outcome: "changed_since" };
        const back = await actions.renameDepartmentJob(ctx.slug, id, { name: before });
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (j, ctx) => {
        const found = await now.job(ctx.db, j.jobId);
        return found !== null && !found.retired && found.name === j.before;
      },
    ),

    retire_department_job: runtime(
      JobRetire,
      "That job is not right.",
      async (j, ctx) => ({ done: await actions.retireDepartmentJob(ctx.slug, j.jobId), before: { name: j.name, holders: j.holders }, after: () => ({ jobId: j.jobId, retired: true }) }),
      SETUP_DEPARTMENT_SUMMARIES.retireJob,
      noUndo,
    ),

    give_department_job: runtime(
      JobGive,
      "That person or job is not right.",
      async (j, ctx) => ({ done: await actions.giveDepartmentJob(ctx.slug, j.memberId, j.jobId), before: null, after: () => ({ memberId: j.memberId, jobId: j.jobId }) }),
      SETUP_DEPARTMENT_SUMMARIES.giveJob,
      async (c, ctx) => {
        const memberId = str(c.undoWith?.memberId);
        const jobId = str(c.undoWith?.jobId);
        if (!memberId || !jobId) return { ok: false, words: SETUP_WORDS.lost };
        if (!(await now.holds(ctx.db, memberId, jobId))) return { ok: true, outcome: "changed_since" };
        return removeBack(() => actions.takeBackDepartmentJob(ctx.slug, memberId, jobId));
      },
    ),

    take_back_department_job: runtime(
      JobTakeBack,
      "That person or job is not right.",
      async (j, ctx) => ({ done: await actions.takeBackDepartmentJob(ctx.slug, j.memberId, j.jobId), before: { memberId: j.memberId, jobId: j.jobId }, after: () => ({ memberId: j.memberId, jobId: j.jobId, takenBack: true }) }),
      SETUP_DEPARTMENT_SUMMARIES.takeBackJob,
      noUndo,
    ),
  };
}
