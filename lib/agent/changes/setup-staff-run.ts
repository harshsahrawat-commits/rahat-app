/**
 * The server's half of the admin's cards for the school's staff and post
 * titles (./setup-staff.ts holds the pure half): each carried out by the
 * Staff page's own action, under the admin's own sign-in in the school of
 * the address, so the database decides exactly as for the page (the last
 * admin is never removed or made something else; a person with teaching or
 * responsibilities on record stays).
 *
 * - A person on record with no sign-in, or a post title, added is removed
 *   again by the page's own remove, unless changed since, given work since
 *   (the remove is refused then, and it is left as it is) or, a driver or a
 *   marshal, given their sign-in since.
 * - A person's details, or a post title's name, are changed back unless
 *   changed again since; a post title no longer used is used again, and
 *   back.
 * - A card is carried out only on what it showed: a person or a post title
 *   someone changed since the card was made is refused.
 * - Names are kept as the page saves them (cleanName: trimmed, inner spaces
 *   folded to one), so an Undo compares like with like.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type {
  addDesignation,
  addStaffMember,
  archiveDesignation,
  removeDesignation,
  removeStaffMember,
  renameDesignation,
  restoreDesignation,
  signOutEverywhere,
  updateStaffMember,
} from "@/app/actions/setup-staff";
import { isBusKind } from "@/lib/school/bus-kinds";
import { leavingEnds } from "@/lib/school/still-running";
import { cleanName } from "@/lib/school/validate";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { noUndo, removeBack, REAL_TROUBLE, runtime, same, SETUP_WORDS, str } from "./setup-run";
import { SETUP_STAFF_SUMMARIES, StaffAdd, StaffEdit, StaffRef, TitleAdd, TitleRef, TitleRename } from "./setup-staff";

export type SetupStaffActions = {
  addStaffMember: typeof addStaffMember;
  updateStaffMember: typeof updateStaffMember;
  signOutEverywhere: typeof signOutEverywhere;
  removeStaffMember: typeof removeStaffMember;
  addDesignation: typeof addDesignation;
  renameDesignation: typeof renameDesignation;
  archiveDesignation: typeof archiveDesignation;
  restoreDesignation: typeof restoreDesignation;
  removeDesignation: typeof removeDesignation;
};

/** A person's details as the Staff page saves them; null when they are gone. */
export type StaffNow = { name: string; kindId: string | null; designationId: string | null; joinedOn: string | null; leftOn: string | null };

/** How things stand now, read under the admin's sign-in, for the checks before a card and before an Undo. */
export type SetupStaffNow = {
  person(db: ServerSupabase, staffId: string): Promise<StaffNow | null>;
  /** Whether a driver or marshal signs in to their bus now and would no longer as this kind (null: removed). */
  losesBusSignIn(db: ServerSupabase, staffId: string, kindId: string | null): Promise<boolean>;
  title(db: ServerSupabase, designationId: string): Promise<{ name: string; archived: boolean } | null>;
};

// Loaded when a card is carried out, as every page action is.
const staff = () => import("@/app/actions/setup-staff");
const REAL: SetupStaffActions = {
  addStaffMember: async (...a) => (await staff()).addStaffMember(...a),
  updateStaffMember: async (...a) => (await staff()).updateStaffMember(...a),
  signOutEverywhere: async (...a) => (await staff()).signOutEverywhere(...a),
  removeStaffMember: async (...a) => (await staff()).removeStaffMember(...a),
  addDesignation: async (...a) => (await staff()).addDesignation(...a),
  renameDesignation: async (...a) => (await staff()).renameDesignation(...a),
  archiveDesignation: async (...a) => (await staff()).archiveDesignation(...a),
  restoreDesignation: async (...a) => (await staff()).restoreDesignation(...a),
  removeDesignation: async (...a) => (await staff()).removeDesignation(...a),
};

export const REAL_STAFF_NOW: SetupStaffNow = {
  async person(db, staffId) {
    const r = readData(await db.from("staff").select("full_name, kind_id, designation_id, joined_on, left_on").eq("id", staffId).maybeSingle());
    return r ? { name: r.full_name ?? "", kindId: r.kind_id, designationId: r.designation_id, joinedOn: r.joined_on, leftOn: r.left_on } : null;
  },
  async losesBusSignIn(db, staffId, kindId) {
    const r = readData(await db.from("staff").select("bus_user_id").eq("id", staffId).maybeSingle());
    if (!r?.bus_user_id) return false;
    if (!kindId) return true;
    const kind = readData(await db.from("staff_kinds").select("built_in_key, no_sign_in").eq("id", kindId).maybeSingle());
    return !kind || (kind.no_sign_in && !isBusKind(kind.built_in_key));
  },
  async title(db, designationId) {
    const r = readData(await db.from("staff_designations").select("name, archived_at").eq("id", designationId).maybeSingle());
    return r ? { name: r.name, archived: r.archived_at !== null } : null;
  },
};

export const SETUP_STAFF_WORDS = {
  welcomeSent: "Their welcome email has gone, so this can't be undone from here: remove them in School set-up if it was a mistake.",
  signedOut: "Signing out can't be undone: they sign in again with a new six-digit code.",
  // A card approved before a last day taken back gave back what it ended (#921): its change was never recorded, so Undo stays away.
  leavingEnded:
    "Their last day ended their teaching, their responsibilities and their places in departments, so this can't be undone from here. Change the day on their page in School set-up, and give back what continues.",
} as const;

/** A person's details as the page saves them, for comparing with how they are now. */
const saved = (d: { name: string; kindId: string; designationId: string | null; joinedOn: string | null; leftOn: string | null }): StaffNow => ({
  name: cleanName(d.name),
  kindId: d.kindId,
  designationId: d.designationId,
  joinedOn: d.joinedOn,
  leftOn: d.leftOn,
});

/** The post title as the card showed it: same name, used or not as it said. */
const sameTitle = (t: { name: string; archived: boolean } | null, name: string, archived: boolean) => t !== null && t.name === name && t.archived === archived;

/** An undo the page's own action refused: "changed since" unless it was the sign-in or the database. */
const undoRefused = (error: string) => (REAL_TROUBLE.includes(error) ? { ok: false as const, words: error } : { ok: true as const, outcome: "changed_since" as const });

export function setupStaffRuntimes(actions: SetupStaffActions = REAL, now: SetupStaffNow = REAL_STAFF_NOW): Record<string, ChangeRuntime> {
  return {
    add_staff_member: runtime(
      StaffAdd,
      "That person's name, email or kind of account is not right.",
      async (s, ctx) => ({
        done: await actions.addStaffMember(ctx.slug, { name: s.name, email: s.email ?? "", kindId: s.kindId, designationId: s.designationId, joinedOn: s.joinedOn }),
        before: null,
        after: (id) => ({ staffId: id ?? null, noSignIn: s.noSignIn, as: saved({ ...s, leftOn: null }) }),
      }),
      SETUP_STAFF_SUMMARIES.addStaff,
      async (c, ctx) => {
        if (c.undoWith?.noSignIn !== true) return { ok: false, words: SETUP_STAFF_WORDS.welcomeSent };
        const id = str(c.undoWith?.staffId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.person(ctx.db, id), c.undoWith?.as)) return { ok: true, outcome: "changed_since" };
        // Ramesh (driver), given his sign-in since, is no longer a person only on record.
        if (await now.losesBusSignIn(ctx.db, id, null)) return { ok: true, outcome: "changed_since" };
        // Refused when they were given teaching or a responsibility since: left as they are.
        return removeBack(() => actions.removeStaffMember(ctx.slug, id));
      },
    ),

    edit_staff_member: runtime(
      StaffEdit,
      "That person's details are not right.",
      async (s, ctx) => ({
        done: await actions.updateStaffMember(ctx.slug, s.staffId, { name: s.name, kindId: s.kindId, designationId: s.designationId, joinedOn: s.joinedOn, leftOn: s.leftOn }),
        before: saved(s.before),
        // A last day set or moved earlier ended their teaching in the database (#323), and records what it ended, so
        // putting the day back gives that back (staff_left_back(), migration 20261123120000; #921).
        after: () => ({ staffId: s.staffId, now: saved(s), before: saved(s.before), leavingEnded: leavingEnds(s.before.leftOn, s.leftOn), givesBack: true }),
      }),
      SETUP_STAFF_SUMMARIES.editStaff,
      async (c, ctx) => {
        if (c.undoWith?.leavingEnded === true && c.undoWith?.givesBack !== true) return { ok: false, words: SETUP_STAFF_WORDS.leavingEnded };
        const id = str(c.undoWith?.staffId);
        const before = c.undoWith?.before as (StaffNow & { kindId: string }) | undefined;
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(await now.person(ctx.db, id), c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        if (await now.losesBusSignIn(ctx.db, id, before.kindId)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateStaffMember(ctx.slug, id, before);
        if (!back.ok) return undoRefused(back.error);
        // Putting a last day back says what came back, and what stays ended, as the page's save does.
        return back.backWords ? { ok: true, outcome: "undone", words: back.backWords } : { ok: true, outcome: "undone" };
      },
      async (s, ctx) => same(await now.person(ctx.db, s.staffId), saved(s.before)) && !(await now.losesBusSignIn(ctx.db, s.staffId, s.kindId)),
    ),

    sign_out_everywhere: runtime(
      StaffRef,
      "That is not one of the school's staff.",
      async (s, ctx) => ({ done: await actions.signOutEverywhere(ctx.slug, s.staffId), before: null, after: () => ({ staffId: s.staffId, signedOut: true }) }),
      SETUP_STAFF_SUMMARIES.signOut,
      async () => ({ ok: false, words: SETUP_STAFF_WORDS.signedOut }),
    ),

    remove_staff_member: runtime(
      StaffRef,
      "That is not one of the school's staff.",
      async (s, ctx) => ({ done: await actions.removeStaffMember(ctx.slug, s.staffId), before: { name: s.name }, after: () => ({ staffId: s.staffId, removed: true }) }),
      SETUP_STAFF_SUMMARIES.removeStaff,
      noUndo,
    ),

    add_post_title: runtime(
      TitleAdd,
      "That post title is not right.",
      async (t, ctx) => ({ done: await actions.addDesignation(ctx.slug, t.name), before: null, after: (id) => ({ designationId: id ?? null, name: cleanName(t.name) }) }),
      SETUP_STAFF_SUMMARIES.addTitle,
      async (c, ctx) => {
        const id = str(c.undoWith?.designationId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        const t = await now.title(ctx.db, id);
        if (!t || t.name !== str(c.undoWith?.name) || t.archived) return { ok: true, outcome: "changed_since" };
        // Refused when someone holds it since: left as it is.
        return removeBack(() => actions.removeDesignation(ctx.slug, id));
      },
    ),

    rename_post_title: runtime(
      TitleRename,
      "That post title is not right.",
      async (t, ctx) => ({ done: await actions.renameDesignation(ctx.slug, t.designationId, t.name), before: { name: t.before }, after: () => ({ designationId: t.designationId, now: cleanName(t.name), before: t.before }) }),
      SETUP_STAFF_SUMMARIES.renameTitle,
      async (c, ctx) => {
        const id = str(c.undoWith?.designationId);
        const before = str(c.undoWith?.before);
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if ((await now.title(ctx.db, id))?.name !== str(c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        const back = await actions.renameDesignation(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : undoRefused(back.error);
      },
      async (t, ctx) => (await now.title(ctx.db, t.designationId))?.name === t.before,
    ),

    stop_post_title: runtime(
      TitleRef,
      "That is not one of the school's post titles.",
      async (t, ctx) => ({ done: await actions.archiveDesignation(ctx.slug, t.designationId), before: { used: true }, after: () => ({ designationId: t.designationId, name: t.name, used: false }) }),
      SETUP_STAFF_SUMMARIES.stopTitle,
      async (c, ctx) => {
        const id = str(c.undoWith?.designationId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (!sameTitle(await now.title(ctx.db, id), str(c.undoWith?.name) ?? "", true)) return { ok: true, outcome: "changed_since" };
        const back = await actions.restoreDesignation(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : undoRefused(back.error);
      },
      async (t, ctx) => sameTitle(await now.title(ctx.db, t.designationId), t.name, false),
    ),

    restore_post_title: runtime(
      TitleRef,
      "That is not one of the school's post titles.",
      async (t, ctx) => ({ done: await actions.restoreDesignation(ctx.slug, t.designationId), before: { used: false }, after: () => ({ designationId: t.designationId, name: t.name, used: true }) }),
      SETUP_STAFF_SUMMARIES.restoreTitle,
      async (c, ctx) => {
        const id = str(c.undoWith?.designationId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (!sameTitle(await now.title(ctx.db, id), str(c.undoWith?.name) ?? "", false)) return { ok: true, outcome: "changed_since" };
        const back = await actions.archiveDesignation(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : undoRefused(back.error);
      },
      async (t, ctx) => sameTitle(await now.title(ctx.db, t.designationId), t.name, true),
    ),

    remove_post_title: runtime(
      TitleRef,
      "That is not one of the school's post titles.",
      async (t, ctx) => ({ done: await actions.removeDesignation(ctx.slug, t.designationId), before: { name: t.name }, after: () => ({ designationId: t.designationId, removed: true }) }),
      SETUP_STAFF_SUMMARIES.removeTitle,
      noUndo,
      async (t, ctx) => (await now.title(ctx.db, t.designationId))?.name === t.name,
    ),
  };
}
