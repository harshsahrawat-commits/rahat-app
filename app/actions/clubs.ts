"use server";

/**
 * What the teacher in charge of a house, a club or a team, or the admin,
 * changes on its own pages (app/[school]/clubs/[studentGroupId]/): its captains
 * and vice-captains, and the children of a club or a team.
 *
 * Every action re-reads who is asking (staffForAction, which asks Supabase
 * Auth again) and writes through the person's own session to
 * set_student_group_post() or change_student_group_children() (migration
 * 20261223080000), which check again that they are the admin or in charge of
 * that group today, and keep the ledger's line.
 */

import { revalidatePath } from "next/cache";
import { groupCopy } from "@/app/[school]/clubs/copy";
import type { GroupChange } from "@/lib/school/group-children";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { staffForAction } from "@/lib/school/staff-actor";
import { isStudentGroupPost, type StudentGroupPost } from "@/lib/school/student-groups";

const E = groupCopy().errors;

type Refusal = { ok: false; error: string };

/** The person asking, or why not. */
async function asking(slug: string) {
  const who = await staffForAction(slug);
  if (who.ok) return who;
  return { ok: false as const, error: who.refusal === "sign_in" ? E.signIn : who.refusal === "not_staff" ? E.notStaff : E.tryAgain };
}

/** Names a child captain or vice-captain by their place in the group, or takes the post away (null). A child holds one post in a group at a time. */
export async function setStudentGroupPost(slug: string, memberId: string, post: StudentGroupPost | null): Promise<SetupResult> {
  if (!isUuid(memberId ?? "") || !(post === null || isStudentGroupPost(post))) return { ok: false, error: E.childGone };
  const who = await asking(slug);
  if (!who.ok) return who;

  const { error } = await who.actor.supabase.rpc("set_student_group_post", { p_member: memberId, p_post: post });
  if (error) {
    switch (setupErrorKind(error)) {
      case "student_group_not_yours": {
        // The database words a place that is gone the same way: a child taken out on the day they joined leaves none behind.
        const place = await who.actor.supabase.from("student_group_members").select("id").eq("id", memberId).maybeSingle();
        return { ok: false, error: !place.error && !place.data ? E.childGone : E.notYours };
      }
      case "student_group_child_gone":
        return { ok: false, error: E.childGone };
      default:
        console.error("[clubs] set_student_group_post failed:", error);
        return { ok: false, error: E.tryAgain };
    }
  }
  revalidatePath("/[school]/clubs/[studentGroupId]", "page");
  return { ok: true, id: memberId };
}

/** What the database takes in one save. The line for the children in no Section today can be longer than a Section. */
const CHILDREN_MAX = 500;

/** Saves who joins a club or a team and who is taken out of it, from today: all of them or none. */
export async function saveGroupChildren(
  slug: string,
  groupId: string,
  changes: readonly GroupChange[],
): Promise<{ ok: true; changed: number } | Refusal> {
  const list = Array.isArray(changes) ? changes : [];
  const wellFormed =
    isUuid(groupId ?? "") &&
    list.length > 0 &&
    list.length <= CHILDREN_MAX &&
    new Set(list.map((c) => c?.student)).size === list.length &&
    list.every((c) => isUuid(c?.student ?? "") && typeof c.joins === "boolean");
  if (!wellFormed) return { ok: false, error: E.tryAgain };
  const who = await asking(slug);
  if (!who.ok) return who;
  const { supabase, schoolId } = who.actor;

  const { error } = await supabase.rpc("change_student_group_children", {
    p_school: schoolId,
    p_changes: list.map((c) => ({ group: groupId, student: c.student, joins: c.joins })),
  });
  if (error) {
    switch (setupErrorKind(error)) {
      case "student_group_not_yours":
        return { ok: false, error: E.childrenNotYours };
      case "student_group_closed":
        return { ok: false, error: E.closed };
      case "student_group_child_gone":
        return { ok: false, error: E.childLeft };
      default:
        console.error("[clubs] change_student_group_children failed:", error);
        return { ok: false, error: E.tryAgain };
    }
  }
  // Nothing is redrawn here: the page loads itself afresh once this answers (ChildrenManager.tsx).
  return { ok: true, changed: list.length };
}
