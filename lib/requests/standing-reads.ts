/**
 * The reads and the counts behind Rahat looking first for a kept answer
 * (capability 3, R13; ./standing-find.ts says what is looked for and why).
 *
 * The child's address book is read under the parent's own sign-in
 * (request_people(), which checks they are the child's confirmed parent).
 * Kept answers and their two counts are read and changed with the secret
 * key, because only each author may read their own rows and only Rahat's
 * server changes the counts (request_standing_answers grants service_role
 * select, insert, and update of reuse_count and not_what_asked_count alone,
 * migration 20261110150000). Every read here is kept to one school and to
 * the Sections and groups the child's address book gave.
 *
 * A count is read and written back only if nobody changed it in between,
 * tried three times, so two parents given the same answer at once count
 * two. A count that still could not be written is the caller's to log: it
 * is a tally for the teacher, never part of the parent's answer.
 */

import type { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { childAudiences, type AddressedTeacher, type ChildAudiences, type KeptAnswer } from "./standing-find";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;
type AdminSupabase = ReturnType<typeof createAdminClient>;

/** At most this many kept answers are read for one question, the newest first. */
const KEPT_READ = 10;

/** The child's teachers in the address book, each with the Section or group the child reaches them through. */
export async function readAddressedTeachers(db: ServerSupabase, schoolId: string, childId: string): Promise<AddressedTeacher[]> {
  const rows = readData(await db.rpc("request_people", { s: schoolId, p_side: "parent", p_student: childId })) ?? [];
  return rows
    .filter((r) => r.kind === "staff")
    .map((r) => ({ via: r.via, label: r.label, viaSectionId: r.via_section_id, viaGroupId: r.via_teaching_group_id }));
}

/** The child's Section and groups, from their address book. */
export async function readChildAudiences(db: ServerSupabase, schoolId: string, childId: string, section: string | null): Promise<ChildAudiences> {
  return childAudiences(await readAddressedTeachers(db, schoolId, childId), section);
}

const KEPT_COLUMNS = "id, author_staff_id, author_name, audience, section_id, teaching_group_id, question, answer, answered_at, until_at, reuse_count";

/** The answers kept for these Sections and groups at the school, still inside their window, the newest first. */
export async function readKeptAnswers(admin: AdminSupabase, schoolId: string, sectionIds: string[], groupIds: string[], now: Date): Promise<KeptAnswer[]> {
  const ids = (xs: string[]) => xs.filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const sections = ids(sectionIds);
  const groups = ids(groupIds);
  const either = [sections.length ? `section_id.in.(${sections.join(",")})` : null, groups.length ? `teaching_group_id.in.(${groups.join(",")})` : null].filter(Boolean);
  if (either.length === 0) return [];
  const rows =
    readData(
      await admin
        .from("request_standing_answers")
        .select(KEPT_COLUMNS)
        .eq("school_id", schoolId)
        .gt("until_at", now.toISOString())
        .or(either.join(","))
        .order("answered_at", { ascending: false })
        .limit(KEPT_READ),
    ) ?? [];
  return rows.map((r) => ({
    id: r.id,
    authorStaffId: r.author_staff_id,
    authorName: r.author_name,
    audience: r.audience === "group" ? "group" : "section",
    sectionId: r.section_id,
    groupId: r.teaching_group_id,
    question: r.question,
    answer: r.answer,
    answeredAt: r.answered_at,
    untilAt: r.until_at,
    reuseCount: r.reuse_count,
  }));
}

/** Which tally: given again, or "Ask <author>" pressed and the author asked. */
export type KeptCount = "reuse_count" | "not_what_asked_count";

/** One more on a kept answer's tally; false when it could not be written. */
export async function addToKeptCount(admin: AdminSupabase, keptId: string, column: KeptCount): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = readData(await admin.from("request_standing_answers").select("reuse_count, not_what_asked_count").eq("id", keptId).maybeSingle());
    if (!row) return false;
    const was = row[column];
    const { data, error } = await admin
      .from("request_standing_answers")
      .update(column === "reuse_count" ? { reuse_count: was + 1 } : { not_what_asked_count: was + 1 })
      .eq("id", keptId)
      .eq(column, was)
      .select("id");
    if (error) throw new Error(`couldn't count the kept answer: ${error.message}`);
    if ((data ?? []).length === 1) return true;
  }
  return false;
}

/**
 * A parent sent their question to a kept answer's author after "Not what you
 * asked?": counted only when the kept answer is at the child's school, was
 * written by the person the question went to, and was kept for the child's
 * own Section or one of their groups, so a link copied elsewhere counts
 * nothing.
 */
export async function countNotWhatAsked(
  db: ServerSupabase,
  admin: AdminSupabase,
  at: { keptId: string; schoolId: string; childId: string; toStaffId: string | null },
): Promise<boolean> {
  if (!at.toStaffId) return false;
  const row = readData(
    await admin.from("request_standing_answers").select("school_id, author_staff_id, audience, section_id, teaching_group_id").eq("id", at.keptId).maybeSingle(),
  );
  if (!row || row.school_id !== at.schoolId || row.author_staff_id !== at.toStaffId) return false;
  const audiences = await readChildAudiences(db, at.schoolId, at.childId, null);
  const ours = row.audience === "group" ? audiences.groups.has(row.teaching_group_id ?? "") : audiences.sections.has(row.section_id ?? "");
  if (!ours) return false;
  return addToKeptCount(admin, at.keptId, "not_what_asked_count");
}
