/**
 * The server's half of the admin's cards for houses, clubs and teams
 * (./setup-clubs.ts holds the pure half): each carried out by School
 * set-up's own action (app/actions/setup-clubs.ts), under the admin's own
 * sign-in in the school of the address, so the database decides exactly as
 * for the page: two running ones of a kind never share a name, closing takes
 * today and ends every place in it, and points are for a day of this session
 * up to today.
 *
 * - A name, a colour or a note is changed back by Undo, unless it changed
 *   since. Adding, closing and opening again cannot be undone (the pure half
 *   says why).
 * - Points given are taken back by Undo, each entry the card wrote that
 *   still counts. The card's own id is the save's key, so a repeated Approve
 *   gives them once.
 * - A card is carried out only on what it showed: a change on a name, colour
 *   or note someone changed since, a close whose children or teachers in
 *   charge are no longer those the card named (the card then says how many
 *   children there are now), or points for a house renamed or closed since,
 *   is refused.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { addStudentGroup, changeStudentGroup, closeStudentGroup, giveHousePoints, reopenStudentGroup, takeBackHousePoints } from "@/app/actions/setup-clubs";
import { eachOnce } from "@/app/[school]/admin/clubs/copy";
import { readClubsPage, type StudentGroupView } from "@/app/[school]/admin/clubs/read";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import {
  ADD_STUDENT_GROUP_TOOL,
  childrenMovedOn,
  CLOSE_STUDENT_GROUP_TOOL,
  EDIT_STUDENT_GROUP_TOOL,
  GIVE_HOUSE_POINTS_TOOL,
  GroupAdd,
  GroupClose,
  GroupEdit,
  GroupReopen,
  HousePoints,
  housesGiven,
  REOPEN_STUDENT_GROUP_TOOL,
  SETUP_CLUB_SUMMARIES,
  type GroupDetails,
} from "./setup-clubs";
import { runtime, same, SETUP_WORDS, str } from "./setup-run";

export type SetupClubActions = {
  addStudentGroup: typeof addStudentGroup;
  changeStudentGroup: typeof changeStudentGroup;
  closeStudentGroup: typeof closeStudentGroup;
  reopenStudentGroup: typeof reopenStudentGroup;
  giveHousePoints: typeof giveHousePoints;
  takeBackHousePoints: typeof takeBackHousePoints;
};

/** How things stand now, for a card to see whether what it showed still stands, and for Undo. */
export type SetupClubNow = {
  /** Every house, club and team of the school, running or closed, as School set-up lists them. */
  groups(db: ServerSupabase, schoolId: string): Promise<Pick<StudentGroupView, "id" | "kind" | "name" | "colour" | "note" | "closedOn" | "children" | "inCharge">[]>;
  /** The entries one save of points wrote that still count. */
  counting(db: ServerSupabase, schoolId: string, key: string): Promise<string[]>;
};

// Loaded when a card is carried out, as every page action is.
const clubs = () => import("@/app/actions/setup-clubs");
const REAL: SetupClubActions = {
  addStudentGroup: async (...a) => (await clubs()).addStudentGroup(...a),
  changeStudentGroup: async (...a) => (await clubs()).changeStudentGroup(...a),
  closeStudentGroup: async (...a) => (await clubs()).closeStudentGroup(...a),
  reopenStudentGroup: async (...a) => (await clubs()).reopenStudentGroup(...a),
  giveHousePoints: async (...a) => (await clubs()).giveHousePoints(...a),
  takeBackHousePoints: async (...a) => (await clubs()).takeBackHousePoints(...a),
};

export const REAL_SETUP_CLUB_NOW: SetupClubNow = {
  groups: async (db, schoolId) => (await readClubsPage(db, schoolId, todayInIndia())).groups,
  async counting(db, schoolId, key) {
    const rows = readData(await db.from("house_points").select("id").eq("school_id", schoolId).eq("request_key", key).is("taken_back_at", null).order("id"));
    return (rows ?? []).map((r) => r.id);
  },
};

/** The cards with no Undo: refused before this is reached (the card says so), kept as a guard. */
const noUndo: ChangeRuntime["undo"] = async () => ({ ok: false, words: "This can't be undone from here." });

const details = (g: GroupDetails): GroupDetails => ({ name: g.name, colour: g.colour, note: g.note });

export function setupClubRuntimes(actions: SetupClubActions = REAL, now: SetupClubNow = REAL_SETUP_CLUB_NOW): Record<string, ChangeRuntime> {
  const group = async (db: ServerSupabase, schoolId: string, id: string) => (await now.groups(db, schoolId)).find((g) => g.id === id) ?? null;

  return {
    [ADD_STUDENT_GROUP_TOOL]: runtime(
      GroupAdd,
      "That name, colour or note is not right.",
      async (g, ctx) => ({
        done: await actions.addStudentGroup(ctx.slug, { kind: g.kind, ...details(g) }),
        before: null,
        after: (id) => ({ groupId: id ?? null, kind: g.kind, ...details(g) }),
      }),
      SETUP_CLUB_SUMMARIES.add,
      noUndo,
    ),

    [EDIT_STUDENT_GROUP_TOOL]: runtime(
      GroupEdit,
      "That name, colour or note is not right.",
      async (g, ctx) => ({
        done: await actions.changeStudentGroup(ctx.slug, g.groupId, details(g)),
        before: g.before,
        after: () => ({ schoolId: g.schoolId, groupId: g.groupId, now: details(g), before: g.before }),
      }),
      SETUP_CLUB_SUMMARIES.edit,
      async (c, ctx) => {
        const [schoolId, id] = [str(c.undoWith?.schoolId), str(c.undoWith?.groupId)];
        const was = c.undoWith?.now as GroupDetails | undefined;
        const before = c.undoWith?.before as GroupDetails | undefined;
        if (!schoolId || !id || !was || !before) return { ok: false, words: SETUP_WORDS.lost };
        const g = await group(ctx.db, schoolId, id);
        if (!g || g.closedOn !== null || !same(details(g), was)) return { ok: true, outcome: "changed_since" };
        const back = await actions.changeStudentGroup(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      // Still as the card found it, so Approve never overwrites a newer change.
      async (g, ctx) => {
        const found = await group(ctx.db, g.schoolId, g.groupId);
        return found !== null && found.closedOn === null && same(details(found), g.before);
      },
    ),

    [CLOSE_STUDENT_GROUP_TOOL]: runtime(
      GroupClose,
      "That is not one of the school's houses, clubs or teams.",
      async (g, ctx) => ({
        done: await actions.closeStudentGroup(ctx.slug, g.groupId),
        before: { children: g.children, inCharge: g.inCharge },
        after: () => ({ groupId: g.groupId, closed: true }),
      }),
      SETUP_CLUB_SUMMARIES.close,
      noUndo,
      // The same name, children and teachers in charge as the card said would leave it, so Approve never ends a place it didn't count.
      async (g, ctx) => {
        const found = await group(ctx.db, g.schoolId, g.groupId);
        if (found === null || found.closedOn !== null || found.name !== g.name) return false;
        if (found.children !== g.children) return { words: childrenMovedOn(g, found.children) };
        return same(eachOnce(found.inCharge).sort(), [...g.inCharge].sort());
      },
    ),

    [REOPEN_STUDENT_GROUP_TOOL]: runtime(
      GroupReopen,
      "That is not one of the school's houses, clubs or teams.",
      async (g, ctx) => ({ done: await actions.reopenStudentGroup(ctx.slug, g.groupId), before: { closedOn: g.closedOn }, after: () => ({ groupId: g.groupId, closed: false }) }),
      SETUP_CLUB_SUMMARIES.reopen,
      noUndo,
      async (g, ctx) => {
        const found = await group(ctx.db, g.schoolId, g.groupId);
        return found !== null && found.name === g.name && found.closedOn === g.closedOn;
      },
    ),

    [GIVE_HOUSE_POINTS_TOOL]: runtime(
      HousePoints,
      "Those points, or that day, are not right.",
      async (p, ctx) => ({
        done: await actions.giveHousePoints(ctx.slug, { points: housesGiven(p).map((h) => ({ house: h.houseId, points: h.points })), key: ctx.cardId, reason: p.reason ?? "", on: p.on }),
        before: null,
        after: () => ({ schoolId: p.schoolId, key: ctx.cardId, points: housesGiven(p) }),
      }),
      SETUP_CLUB_SUMMARIES.points,
      async (c, ctx) => {
        const [schoolId, key] = [str(c.undoWith?.schoolId), str(c.undoWith?.key)];
        if (!schoolId || !key) return { ok: false, words: SETUP_WORDS.lost };
        // One the admin took back on the page already stays so; the rest go now.
        const entries = await now.counting(ctx.db, schoolId, key);
        if (entries.length === 0) return { ok: true, outcome: "changed_since" };
        for (const id of entries) {
          const back = await actions.takeBackHousePoints(ctx.slug, id);
          if (!back.ok) return { ok: false, words: back.error };
        }
        return { ok: true, outcome: "undone" };
      },
      // Each house that gets points runs under the name the card gave it.
      async (p, ctx) => {
        const running = new Map((await now.groups(ctx.db, p.schoolId)).flatMap((g) => (g.kind === "house" && g.closedOn === null ? [[g.id, g.name] as const] : [])));
        return housesGiven(p).every((h) => running.get(h.houseId) === h.house);
      },
    ),
  };
}
