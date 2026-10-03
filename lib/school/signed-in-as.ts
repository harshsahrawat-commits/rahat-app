/**
 * Who is signed in, as an honest refusal names them (#228): a member of staff
 * by their name and kind of account, or a parent. Server-only: it reads with
 * the signed-in person's own session, so it sees only their own staff rows
 * (and their school's kinds) and their own children, never anyone else's.
 * A failed read says nothing rather than guess ("unknown" has no sentence).
 */

import type { SignedInAs } from "@/lib/school/refusal";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export async function signedInAs(
  supabase: ServerSupabase,
  userId: string,
  /** Prefer the person's row in this school, when they have one there. */
  schoolId?: string,
): Promise<SignedInAs> {
  const staff = await supabase.from("staff").select("full_name, email, kind_id, school_id").eq("user_id", userId);
  if (staff.error) return { as: "unknown" };
  const rows = staff.data ?? [];
  const row = rows.find((r) => r.school_id === schoolId) ?? rows[0];
  if (row) {
    const kind = row.kind_id
      ? await supabase.from("staff_kinds").select("name").eq("id", row.kind_id).maybeSingle()
      : null;
    return { as: "staff", name: row.full_name ?? row.email ?? "", kind: kind?.data?.name ?? null };
  }
  const children = await supabase.rpc("parent_children_display");
  if (!children.error && (children.data ?? []).length > 0) return { as: "parent" };
  return { as: "unknown" };
}
