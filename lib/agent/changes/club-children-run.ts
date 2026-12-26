/**
 * The server's half of the cards that change who is in a house, a club or a
 * team and who its captains are (./club-children.ts holds the pure half):
 * each carried out by the page's own action, under the person's own sign-in
 * in the school of the address, so the database decides exactly as for the
 * page: a club's or a team's children by the admin or whoever is in charge
 * of it, a house's by the admin alone, a captain by either.
 *
 * - A card is carried out only on what it showed: the house, club or team
 *   still runs under that name, each child who joins is still where the card
 *   found them, and each who leaves is still in it with the post it named.
 * - Undo puts the children back, or the post, unless someone changed any of
 *   them since. A captain taken out and put back the same day is captain
 *   again (change_student_group_children()), except one who joined only that
 *   day, whose place left nothing behind: Undo gives that post back itself.
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { saveGroupChildren, setStudentGroupPost } from "@/app/actions/clubs";
import type { saveHouses } from "@/app/actions/setup-clubs";
import { readHousesOf } from "@/app/[school]/admin/clubs/houses/read";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { readChildren } from "@/app/[school]/clubs/[studentGroupId]/read";
import { isStudentGroupPost, type StudentGroupKind, type StudentGroupPost } from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { CLUB_CHILDREN_SUMMARIES, GROUP_CAPTAIN_TOOL, GROUP_CHILDREN_TOOL, GroupCaptain, GroupChildrenChange } from "./club-children";
import { asMade, runtime, same, SETUP_WORDS } from "./setup-run";

export type ClubChildrenActions = {
  saveGroupChildren: typeof saveGroupChildren;
  saveHouses: typeof saveHouses;
  setStudentGroupPost: typeof setStudentGroupPost;
};

/** Where each child is, by child: in which group, and the post they hold in it; null for a child in none. */
export type ChildPlaces = Record<string, { groupId: string; post: StudentGroupPost | null } | null>;

/** How things stand now, for a card to see whether what it showed still stands, and for Undo. */
export type ClubChildrenNow = {
  group(db: ServerSupabase, schoolId: string, groupId: string): Promise<{ name: string; closedOn: string | null } | null>;
  /** For a club or a team, whether each child is in it; for a house, which house each child is in. */
  places(db: ServerSupabase, schoolId: string, group: { id: string; kind: StudentGroupKind }, childIds: readonly string[]): Promise<ChildPlaces>;
  /** A child's place in one group, which a post is given to; null when they have none. */
  place(db: ServerSupabase, groupId: string, childId: string): Promise<{ memberId: string; post: StudentGroupPost | null } | null>;
};

// Loaded when a card is carried out, as every page action is.
const REAL: ClubChildrenActions = {
  saveGroupChildren: async (...a) => (await import("@/app/actions/clubs")).saveGroupChildren(...a),
  saveHouses: async (...a) => (await import("@/app/actions/setup-clubs")).saveHouses(...a),
  setStudentGroupPost: async (...a) => (await import("@/app/actions/clubs")).setStudentGroupPost(...a),
};

export const REAL_CLUB_CHILDREN_NOW: ClubChildrenNow = {
  async group(db, schoolId, groupId) {
    const g = readData(await db.from("student_groups").select("name, closed_on").eq("school_id", schoolId).eq("id", groupId).maybeSingle());
    return g ? { name: g.name, closedOn: g.closed_on } : null;
  },
  async places(db, schoolId, group, childIds) {
    if (group.kind === "house") {
      const houses = await readHousesOf(db, schoolId, childIds, todayInIndia());
      return Object.fromEntries(
        childIds.map((id) => {
          const h = houses.get(id);
          return [id, h ? { groupId: h.id, post: h.post } : null];
        }),
      );
    }
    const inIt = new Map((await readChildren(db, group.id)).map((c) => [c.student_id, isStudentGroupPost(c.post) ? c.post : null] as const));
    return Object.fromEntries(childIds.map((id) => [id, inIt.has(id) ? { groupId: group.id, post: inIt.get(id) ?? null } : null]));
  },
  async place(db, groupId, childId) {
    const c = (await readChildren(db, groupId)).find((x) => x.student_id === childId);
    return c ? { memberId: c.member_id, post: isStudentGroupPost(c.post) ? c.post : null } : null;
  },
};

/** Where the card found its children, and where it puts them. */
const found = (c: GroupChildrenChange): ChildPlaces => ({
  ...Object.fromEntries(c.join.map((x) => [x.id, x.from ? { groupId: x.from.id, post: x.from.post } : null])),
  ...Object.fromEntries(c.leave.map((x) => [x.id, { groupId: c.groupId, post: x.post }])),
});
const placed = (c: GroupChildrenChange): ChildPlaces => ({
  ...Object.fromEntries(c.join.map((x) => [x.id, { groupId: c.groupId, post: null }])),
  ...Object.fromEntries(c.leave.map((x) => [x.id, null])),
});

export function clubChildrenRuntimes(actions: ClubChildrenActions = REAL, now: ClubChildrenNow = REAL_CLUB_CHILDREN_NOW): Record<string, ChangeRuntime> {
  const running = async (db: ServerSupabase, c: { schoolId: string; groupId: string; group: string }) => {
    const g = await now.group(db, c.schoolId, c.groupId);
    return g !== null && g.closedOn === null && g.name === c.group;
  };
  const places = (db: ServerSupabase, c: { schoolId: string; groupId: string; kind: StudentGroupKind }, childIds: readonly string[]) => now.places(db, c.schoolId, { id: c.groupId, kind: c.kind }, childIds);
  const childIds = (c: GroupChildrenChange) => [...c.join, ...c.leave].map((x) => x.id);

  /** Saves the card's children, or with `back` puts each where the card found them. */
  const save = (slug: string, c: GroupChildrenChange, back: boolean) =>
    c.kind === "house"
      ? actions.saveHouses(slug, [
          ...c.join.map((x) => ({ student: x.id, house: back ? (x.from?.id ?? null) : c.groupId })),
          ...c.leave.map((x) => ({ student: x.id, house: back ? c.groupId : null })),
        ])
      : actions.saveGroupChildren(slug, c.groupId, [...c.join.map((x) => ({ student: x.id, joins: !back })), ...c.leave.map((x) => ({ student: x.id, joins: back }))]);

  return {
    [GROUP_CHILDREN_TOOL]: runtime(
      GroupChildrenChange,
      "Those children, or that house, club or team, are not right.",
      async (c, ctx) => ({
        done: await save(ctx.slug, c, false),
        before: { places: found(c) },
        // As the database holds them once saved: a captain put back the same day holds the post again.
        after: async () => ({ change: c, places: await asMade(() => places(ctx.db, c, childIds(c)), placed(c)) }),
      }),
      CLUB_CHILDREN_SUMMARIES.children,
      async (card, ctx) => {
        const c = GroupChildrenChange.safeParse(card.undoWith?.change);
        if (!c.success) return { ok: false, words: SETUP_WORDS.lost };
        if (!(await running(ctx.db, c.data)) || !same(await places(ctx.db, c.data, childIds(c.data)), card.undoWith?.places)) return { ok: true, outcome: "changed_since" };
        const back = await save(ctx.slug, c.data, true);
        if (!back.ok) return { ok: false, words: back.error };
        for (const [childId, was] of Object.entries(found(c.data))) {
          if (!was?.post) continue;
          const place = await now.place(ctx.db, was.groupId, childId);
          if (!place || place.post === was.post) continue;
          const again = await actions.setStudentGroupPost(ctx.slug, place.memberId, was.post);
          if (!again.ok) return { ok: false, words: again.error };
        }
        return { ok: true, outcome: "undone" };
      },
      async (c, ctx) => (await running(ctx.db, c)) && same(await places(ctx.db, c, childIds(c)), found(c)),
    ),

    [GROUP_CAPTAIN_TOOL]: runtime(
      GroupCaptain,
      "That child, or that post, is not right.",
      async (c, ctx) => ({
        // Their place now: one taken out and put back since the card was made has another.
        done: await actions.setStudentGroupPost(ctx.slug, (await now.place(ctx.db, c.groupId, c.childId))?.memberId ?? "", c.post),
        before: { post: c.before },
        after: () => ({ change: c }),
      }),
      CLUB_CHILDREN_SUMMARIES.captain,
      async (card, ctx) => {
        const c = GroupCaptain.safeParse(card.undoWith?.change);
        if (!c.success) return { ok: false, words: SETUP_WORDS.lost };
        const place = await now.place(ctx.db, c.data.groupId, c.data.childId);
        if (!place || place.post !== c.data.post || !(await running(ctx.db, c.data))) return { ok: true, outcome: "changed_since" };
        const back = await actions.setStudentGroupPost(ctx.slug, place.memberId, c.data.before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (c, ctx) => {
        const place = await now.place(ctx.db, c.groupId, c.childId);
        return place !== null && place.post === c.before && (await running(ctx.db, c));
      },
    ),
  };
}
