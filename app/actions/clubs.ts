"use server";

/**
 * What the teacher in charge of a house, a club or a team, or the admin,
 * changes on its own page (app/[school]/clubs/[studentGroupId]/page.tsx): its
 * captains and vice-captains.
 *
 * Every action re-reads who is asking (staffForAction, which asks Supabase
 * Auth again) and writes through the person's own session to
 * set_student_group_post() (migration 20261223080000), which checks again
 * that they are the admin or in charge of that group today, that the child is
 * still in it, and keeps the ledger's line.
 */

import { revalidatePath } from "next/cache";
import { groupCopy } from "@/app/[school]/clubs/copy";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { staffForAction } from "@/lib/school/staff-actor";
import { isStudentGroupPost, type StudentGroupPost } from "@/lib/school/student-groups";

const E = groupCopy().errors;

/** Names a child captain or vice-captain by their place in the group, or takes the post away (null). A child holds one post in a group at a time. */
export async function setStudentGroupPost(slug: string, memberId: string, post: StudentGroupPost | null): Promise<SetupResult> {
  if (!isUuid(memberId ?? "") || !(post === null || isStudentGroupPost(post))) return { ok: false, error: E.childGone };
  const who = await staffForAction(slug);
  if (!who.ok) return { ok: false, error: who.refusal === "sign_in" ? E.signIn : who.refusal === "not_staff" ? E.notStaff : E.tryAgain };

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
